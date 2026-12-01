import { NextRequest, NextResponse } from "next/server";
import * as crypto from "node:crypto";
import { z } from "zod";
import { insertContractScan } from "@/lib/db";
import { fetchWithResilience, UpstreamError } from "@/lib/resilience";
import {
  extractScreenerSecuritySignals,
  fetchGoPlusRawSecurity,
} from "@/lib/goplus";
import { evaluateContractRisk } from "@/lib/contract-risk";
import type {
  ContractAuditResult,
  DexMarketData,
  DexPoolSummary,
  OnChainVerificationData,
  ScreenerChain,
} from "@/types/contract-screener";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

const ETH_ADDRESS_REGEX = /^0x[a-fA-F0-9]{40}$/;
const EIP7702_DELEGATION_REGEX = /^0xef0100[0-9a-f]{40}$/i;
const SOL_BASE58_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SPL_TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

const AnalyzeRequestSchema = z.object({
  chain: z.enum(["ethereum", "solana"]),
  address: z.string().trim().min(1, "Contract or mint address is required"),
});

const EthCodeRpcSchema = z.object({
  jsonrpc: z.string().optional(),
  id: z.number().optional(),
  result: z.string().optional(),
  error: z
    .object({
      code: z.number().optional(),
      message: z.string().optional(),
    })
    .optional(),
});

const SolanaMintParsedInfoSchema = z.object({
  decimals: z.number(),
  supply: z.string(),
  mintAuthority: z.string().nullable().optional(),
  freezeAuthority: z.string().nullable().optional(),
  isInitialized: z.boolean().optional(),
});

const SolanaAccountInfoRpcSchema = z.object({
  jsonrpc: z.string().optional(),
  id: z.number().optional(),
  result: z
    .object({
      value: z
        .object({
          owner: z.string(),
          data: z.unknown(),
        })
        .nullable(),
    })
    .optional(),
  error: z
    .object({
      code: z.number().optional(),
      message: z.string().optional(),
    })
    .optional(),
});

const DexPairSchema = z.object({
  chainId: z.string().optional(),
  dexId: z.string(),
  url: z.string().optional(),
  pairAddress: z.string(),
  pairCreatedAt: z.number().optional(),
  baseToken: z
    .object({
      address: z.string().optional(),
      name: z.string().optional(),
      symbol: z.string().optional(),
    })
    .optional(),
  quoteToken: z
    .object({
      address: z.string().optional(),
      symbol: z.string().optional(),
    })
    .optional(),
  priceUsd: z.string().optional(),
  liquidity: z
    .object({
      usd: z.number().optional(),
    })
    .optional(),
  volume: z
    .object({
      h24: z.number().optional(),
    })
    .optional(),
  priceChange: z
    .object({
      h24: z.number().optional(),
    })
    .optional(),
});

// DexScreener v1 `/tokens/v1/{chain}/{address}` returns Pair[], while some fixtures/wrappers return { pairs: Pair[] | null }
const DexScreenerResponseSchema = z.union([
  z.array(DexPairSchema),
  z.object({ pairs: z.array(DexPairSchema).nullable() }),
]);

type DexPair = z.infer<typeof DexPairSchema>;

class ClientValidationError extends Error {
  readonly statusCode: 400 | 404;
  readonly code: string;
  constructor(statusCode: 400 | 404, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function resolveEthRpcUrl(): string | null {
  const explicit = process.env.ETH_RPC_URL?.trim();
  if (explicit && !explicit.includes("your_copied_key_here")) return explicit;
  const apiKey = process.env.ALCHEMY_API_KEY?.trim();
  if (apiKey && apiKey !== "your_copied_key_here") {
    return `https://eth-mainnet.g.alchemy.com/v2/${apiKey}`;
  }
  return null;
}

function resolveSolRpcUrl(): string | null {
  const explicit = process.env.SOLANA_RPC_URL?.trim();
  if (explicit && !explicit.includes("your_copied_key_here")) return explicit;
  const apiKey = process.env.ALCHEMY_API_KEY?.trim();
  if (apiKey && apiKey !== "your_copied_key_here") {
    return `https://solana-mainnet.g.alchemy.com/v2/${apiKey}`;
  }
  return null;
}

function formatSupplyUnits(rawSupply: string, decimals: number): string {
  try {
    const rawBig = BigInt(rawSupply);
    if (decimals <= 0) {
      return rawBig.toLocaleString("en-US");
    }
    const base = BigInt(10) ** BigInt(decimals);
    const whole = rawBig / base;
    const rem = rawBig % base;
    if (rem === BigInt(0)) {
      return Number(whole) <= Number.MAX_SAFE_INTEGER
        ? Number(whole).toLocaleString("en-US")
        : whole.toString();
    }
    const frac = rem.toString().padStart(decimals, "0").slice(0, 4).replace(/0+$/, "");
    const wholeFormatted =
      Number(whole) <= Number.MAX_SAFE_INTEGER
        ? Number(whole).toLocaleString("en-US")
        : whole.toString();
    return frac.length > 0 ? `${wholeFormatted}.${frac}` : wholeFormatted;
  } catch {
    return rawSupply;
  }
}

async function fetchAlchemyEthContract(
  rpcUrl: string,
  normalizedAddress: string
): Promise<OnChainVerificationData> {
  const res = await fetchWithResilience({
    provider: "alchemy-eth",
    url: rpcUrl,
    cacheKey: `screener:eth:code:${normalizedAddress}`,
    ttlMs: 30_000,
    timeoutMs: 6000,
    maxRetries: 2,
    schema: EthCodeRpcSchema,
    fetchInit: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "eth_getCode",
        params: [normalizedAddress, "latest"],
      }),
    },
  });

  if (res.data.error) {
    const code = res.data.error.code;
    throw new UpstreamError(
      code === -32429 || code === 429 ? 429 : 502,
      "alchemy_eth",
      res.data.error.message ?? "Ethereum eth_getCode RPC error"
    );
  }

  const bytecode = (res.data.result ?? "0x").trim();
  if (
    !bytecode ||
    bytecode === "0x" ||
    bytecode === "0x0" ||
    EIP7702_DELEGATION_REGEX.test(bytecode)
  ) {
    throw new ClientValidationError(
      400,
      "EOA_WALLET_ADDRESS",
      "Address is an EOA wallet (or EIP-7702 delegated EOA), not a deployed smart contract"
    );
  }

  const hexBody = bytecode.startsWith("0x") ? bytecode.slice(2) : bytecode;
  const bytecodeBytes = Math.floor(hexBody.length / 2);

  return {
    chain: "ethereum",
    verifiedContract: true,
    bytecodeBytes,
    bytecodeHashPreview: `0x${hexBody.slice(0, 16)}...`,
  };
}

async function fetchAlchemySolMint(
  rpcUrl: string,
  address: string
): Promise<OnChainVerificationData> {
  const res = await fetchWithResilience({
    provider: "alchemy-sol",
    url: rpcUrl,
    cacheKey: `screener:sol:mint:${address}`,
    ttlMs: 30_000,
    timeoutMs: 6000,
    maxRetries: 2,
    schema: SolanaAccountInfoRpcSchema,
    fetchInit: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getAccountInfo",
        params: [address, { encoding: "jsonParsed", commitment: "confirmed" }],
      }),
    },
  });

  if (res.data.error) {
    const code = res.data.error.code;
    throw new UpstreamError(
      code === -32429 || code === 429 ? 429 : 502,
      "alchemy_sol",
      res.data.error.message ?? "Solana getAccountInfo RPC error"
    );
  }

  const value = res.data.result?.value;
  if (!value) {
    throw new ClientValidationError(
      404,
      "ACCOUNT_NOT_FOUND",
      "Solana mint account was not found on Mainnet."
    );
  }

  const owner = value.owner;
  if (owner !== SPL_TOKEN_PROGRAM && owner !== TOKEN_2022_PROGRAM) {
    throw new ClientValidationError(
      400,
      "NOT_A_TOKEN_MINT",
      "Address is not an SPL Token or Token-2022 mint account."
    );
  }

  const dataObj = value.data as
    | { parsed?: { type?: string; info?: unknown } }
    | undefined;
  const parsedType = dataObj?.parsed?.type;
  const parsedInfo = SolanaMintParsedInfoSchema.safeParse(dataObj?.parsed?.info);

  if (parsedType !== "mint" || !parsedInfo.success) {
    throw new ClientValidationError(
      400,
      "NOT_A_MINT_ACCOUNT",
      "Address belongs to Token Program but is not a mint account."
    );
  }

  return {
    chain: "solana",
    verifiedContract: true,
    programId: owner,
    programName: owner === TOKEN_2022_PROGRAM ? "Token-2022" : "SPL Token",
    decimals: parsedInfo.data.decimals,
    supplyFormatted: formatSupplyUnits(parsedInfo.data.supply, parsedInfo.data.decimals),
    mintAuthority: parsedInfo.data.mintAuthority ?? null,
    freezeAuthority: parsedInfo.data.freezeAuthority ?? null,
  };
}

async function fetchDexScreenerMarketContext(
  chain: ScreenerChain,
  lookupAddress: string
): Promise<{
  marketData: DexMarketData | null;
  tokenName: string | null;
  tokenSymbol: string | null;
  status: "online" | "no_pairs";
}> {
  const url = `https://api.dexscreener.com/token-pairs/v1/${chain}/${encodeURIComponent(lookupAddress)}`;
  const res = await fetchWithResilience({
    provider: "dexscreener",
    url,
    cacheKey: `screener:dex-pairs:${chain}:${lookupAddress}`,
    ttlMs: 30_000,
    timeoutMs: 6000,
    maxRetries: 1,
    schema: DexScreenerResponseSchema,
    fetchInit: { headers: { Accept: "application/json" } },
  });

  const rawPairs: DexPair[] = Array.isArray(res.data)
    ? res.data
    : res.data.pairs ?? [];

  const chainPairs = rawPairs.filter(
    (p) => !p.chainId || p.chainId.toLowerCase() === chain
  );

  // Deduplicate pools by pairAddress
  const dedupedPairMap = new Map<string, DexPair>();
  for (const pair of chainPairs) {
    const pairKey =
      chain === "ethereum" ? pair.pairAddress.toLowerCase() : pair.pairAddress;
    if (!dedupedPairMap.has(pairKey)) {
      dedupedPairMap.set(pairKey, pair);
    }
  }
  const uniquePairs = Array.from(dedupedPairMap.values());

  if (uniquePairs.length === 0) {
    return {
      marketData: null,
      tokenName: null,
      tokenSymbol: null,
      status: "no_pairs",
    };
  }

  const isBaseTokenMatch = (baseAddr?: string): boolean => {
    if (!baseAddr) return false;
    return chain === "ethereum"
      ? baseAddr.toLowerCase() === lookupAddress.toLowerCase()
      : baseAddr === lookupAddress;
  };

  const mappedWithBaseMatch = uniquePairs
    .map((p) => {
      const baseMatched = isBaseTokenMatch(p.baseToken?.address);
      const parsedPrice = p.priceUsd ? Number(p.priceUsd) : NaN;
      const validPrice =
        baseMatched && Number.isFinite(parsedPrice) && parsedPrice > 0
          ? parsedPrice
          : null;

      return {
        raw: p,
        baseMatched,
        summary: {
          dexId: p.dexId,
          pairAddress: p.pairAddress,
          quoteSymbol: p.quoteToken?.symbol?.trim() || null,
          priceUsd: validPrice,
          liquidityUsd:
            typeof p.liquidity?.usd === "number" && Number.isFinite(p.liquidity.usd)
              ? p.liquidity.usd
              : 0,
          volume24hUsd:
            typeof p.volume?.h24 === "number" && Number.isFinite(p.volume.h24)
              ? p.volume.h24
              : 0,
          priceChange24h:
            typeof p.priceChange?.h24 === "number" && Number.isFinite(p.priceChange.h24)
              ? p.priceChange.h24
              : null,
          pairCreatedAt:
            typeof p.pairCreatedAt === "number" && Number.isFinite(p.pairCreatedAt)
              ? p.pairCreatedAt
              : null,
          url:
            p.url ??
            `https://dexscreener.com/${chain}/${encodeURIComponent(p.pairAddress)}`,
        } satisfies DexPoolSummary,
      };
    })
    .sort(
      (a, b) =>
        b.summary.liquidityUsd - a.summary.liquidityUsd ||
        b.summary.volume24hUsd - a.summary.volume24hUsd
    );

  const pools: DexPoolSummary[] = mappedWithBaseMatch.map((item) => item.summary);

  const totalLiquidityUsd = Number(
    pools.reduce((sum, p) => sum + p.liquidityUsd, 0).toFixed(2)
  );
  const totalVolume24hUsd = Number(
    pools.reduce((sum, p) => sum + p.volume24hUsd, 0).toFixed(2)
  );

  const createdTimes = pools
    .map((p) => p.pairCreatedAt)
    .filter((t): t is number => typeof t === "number" && t > 0);
  const earliestPairCreatedAt =
    createdTimes.length > 0 ? Math.min(...createdTimes) : null;
  const pairAgeHours =
    earliestPairCreatedAt !== null
      ? Number((Math.max(0, Date.now() - earliestPairCreatedAt) / 3_600_000).toFixed(2))
      : null;

  // Only take priceUsd from pools where baseToken matches the queried contract/mint
  const baseMatchedPriceUsd =
    mappedWithBaseMatch.find((item) => item.baseMatched && item.summary.priceUsd !== null)
      ?.summary.priceUsd ?? null;

  const topPool: DexPoolSummary | null = pools[0]
    ? {
        ...pools[0],
        priceUsd: baseMatchedPriceUsd,
      }
    : null;

  const firstBaseNamedPair = mappedWithBaseMatch.find(
    (item) => item.baseMatched && (item.raw.baseToken?.symbol || item.raw.baseToken?.name)
  )?.raw;

  return {
    marketData: {
      pairCount: pools.length,
      totalLiquidityUsd,
      totalVolume24hUsd,
      earliestPairCreatedAt,
      pairAgeHours,
      topPoolPriceUsd: baseMatchedPriceUsd,
      topPool,
      pools: pools.slice(0, 5),
    },
    tokenName: firstBaseNamedPair?.baseToken?.name?.trim() || null,
    tokenSymbol: firstBaseNamedPair?.baseToken?.symbol?.trim() || null,
    status: "online",
  };
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "INVALID_JSON", message: "Request body must be valid JSON" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = AnalyzeRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "VALIDATION_ERROR",
        message: parsed.error.issues.map((i) => i.message).join("; "),
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const { chain, address } = parsed.data;
  const trimmedAddress = address.trim();

  if (chain === "ethereum" && !ETH_ADDRESS_REGEX.test(trimmedAddress)) {
    return NextResponse.json(
      {
        ok: false,
        error: "INVALID_ADDRESS",
        message: "Invalid Ethereum contract address (expected 42-char 0x hex string).",
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (chain === "solana" && !SOL_BASE58_REGEX.test(trimmedAddress)) {
    return NextResponse.json(
      {
        ok: false,
        error: "INVALID_ADDRESS",
        message: "Invalid Solana token mint address (expected 32–44 char Base58 string).",
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const normalizedAddress =
    chain === "ethereum" ? trimmedAddress.toLowerCase() : trimmedAddress;

  const rpcUrl = chain === "ethereum" ? resolveEthRpcUrl() : resolveSolRpcUrl();
  if (!rpcUrl) {
    const provider = chain === "ethereum" ? "alchemy_eth" : "alchemy_sol";
    return NextResponse.json(
      {
        ok: false,
        error: `${chain === "ethereum" ? "Ethereum" : "Solana"} RPC is not configured (missing RPC URL or ALCHEMY_API_KEY).`,
        message: `${chain === "ethereum" ? "Ethereum" : "Solana"} RPC is not configured (missing RPC URL or ALCHEMY_API_KEY).`,
        provider,
        statusCode: 503,
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const [onChainRes, goPlusRes, dexRes] = await Promise.allSettled([
    chain === "ethereum"
      ? fetchAlchemyEthContract(rpcUrl, normalizedAddress)
      : fetchAlchemySolMint(rpcUrl, normalizedAddress),
    fetchGoPlusRawSecurity(chain, normalizedAddress),
    fetchDexScreenerMarketContext(chain, normalizedAddress),
  ]);

  // Client validation errors (e.g. ETH EOA or non-mint Solana account) fail fast with HTTP 400 / 404
  if (onChainRes.status === "rejected" && onChainRes.reason instanceof ClientValidationError) {
    const err = onChainRes.reason;
    return NextResponse.json(
      {
        ok: false,
        error: err.code,
        message: err.message,
        statusCode: err.statusCode,
      },
      { status: err.statusCode, headers: NO_STORE_HEADERS }
    );
  }

  // Fail loud if Alchemy RPC or GoPlus security provider errors out
  if (onChainRes.status === "rejected") {
    const err = onChainRes.reason;
    const statusCode =
      err instanceof UpstreamError ? err.statusCode : 502;
    const message =
      err instanceof Error ? err.message : "On-chain RPC verification failed";
    return NextResponse.json(
      {
        ok: false,
        error: message,
        message,
        provider: chain === "ethereum" ? "alchemy_eth" : "alchemy_sol",
        statusCode,
      },
      { status: statusCode, headers: NO_STORE_HEADERS }
    );
  }

  if (goPlusRes.status === "rejected") {
    const err = goPlusRes.reason;
    const statusCode =
      err instanceof UpstreamError ? err.statusCode : 502;
    const message =
      err instanceof Error ? err.message : "GoPlus security API failed";
    return NextResponse.json(
      {
        ok: false,
        error: message,
        message,
        provider: "goplus",
        statusCode,
      },
      { status: statusCode, headers: NO_STORE_HEADERS }
    );
  }

  const onChain = onChainRes.value;
  const goPlus = goPlusRes.value;
  const extractedGoPlus = extractScreenerSecuritySignals(chain, goPlus.rawReport);

  const warnings: string[] = [];
  let marketData: DexMarketData | null = null;
  let dexStatus: "online" | "no_pairs" | "unavailable" = "unavailable";
  let dexName: string | null = null;
  let dexSymbol: string | null = null;

  if (dexRes.status === "fulfilled") {
    marketData = dexRes.value.marketData;
    dexStatus = dexRes.value.status;
    dexName = dexRes.value.tokenName;
    dexSymbol = dexRes.value.tokenSymbol;
    if (dexStatus === "no_pairs") {
      warnings.push("DexScreener reported zero active DEX pairs for this address.");
    }
  } else {
    dexStatus = "unavailable";
    warnings.push(
      `DexScreener market context unavailable (${dexRes.reason instanceof Error ? dexRes.reason.message : "upstream error"}); scored using on-chain and GoPlus signals.`
    );
  }

  const risk = evaluateContractRisk({
    chain,
    goPlusIndexed: goPlus.indexed,
    security: extractedGoPlus.security,
    onChain,
    top10HolderConcentrationPct: extractedGoPlus.top10HolderConcentrationPct,
    marketData,
  });

  const scanId = `scan-${crypto.randomUUID()}`;
  const scannedAt = new Date().toISOString();
  const tokenName = extractedGoPlus.tokenName ?? dexName ?? null;
  const tokenSymbol = extractedGoPlus.tokenSymbol ?? dexSymbol ?? null;

  const auditResult: ContractAuditResult = {
    id: scanId,
    chain,
    address: normalizedAddress,
    tokenName,
    tokenSymbol,
    riskScore: risk.riskScore,
    verdict: risk.verdict,
    summary: risk.summary,
    goPlusIndexed: goPlus.indexed,
    unknownSignalsCount: risk.unknownSignalsCount,
    factors: risk.factors,
    onChain,
    security: risk.effectiveSecurity,
    holderCount: extractedGoPlus.holderCount,
    top10HolderConcentrationPct: extractedGoPlus.top10HolderConcentrationPct,
    topHolders: extractedGoPlus.topHolders,
    marketData,
    warnings: [...risk.warnings, ...warnings],
    sources: {
      alchemy: "online",
      goplus: goPlus.indexed ? "indexed" : "unindexed",
      dexscreener: dexStatus,
    },
    scannedAt,
  };

  try {
    insertContractScan({
      id: scanId,
      chain,
      address: normalizedAddress,
      tokenName,
      tokenSymbol,
      riskScore: risk.riskScore,
      verdict: risk.verdict,
      isHoneypot: risk.effectiveSecurity.isHoneypot === true,
      buyTax: risk.effectiveSecurity.buyTaxPct,
      sellTax: risk.effectiveSecurity.sellTaxPct,
      liquidityUsd: marketData?.totalLiquidityUsd ?? null,
      resultJson: JSON.stringify(auditResult),
      createdAt: scannedAt,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: "DATABASE_WRITE_FAILED",
        message:
          err instanceof Error
            ? `Audit completed but SQLite persistence failed: ${err.message}`
            : "Failed to persist contract scan to SQLite",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      audit: auditResult,
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}
