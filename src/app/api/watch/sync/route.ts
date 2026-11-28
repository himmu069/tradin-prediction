import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getDb,
  getStoredAlertTxHashesForWallet,
  getWatchedWallet,
  getWatchedWallets,
  insertAlertEventIfNew,
  type WatchedWalletRow,
} from "@/lib/db";
import { fetchWithResilience, UpstreamError } from "@/lib/resilience";
import { resolveSolanaTokenSymbol } from "@/lib/wallet-analytics";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

const ETH_MAX_TRANSFERS = "0x0a"; // 10 inbound + 10 outbound
const SOL_SIGNATURES_LIMIT = 10;
const SOL_TX_CHUNK_SIZE = 5;
const LAMPORT_PER_SOL = 1_000_000_000;
const WETH_CONTRACT = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const WSOL_MINT = "So11111111111111111111111111111111111111112";

const ETH_STABLECOIN_CONTRACTS: Record<string, string> = {
  "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": "USDC",
  "0xdac17f958d2ee523a2206206994597c13d831ec7": "USDT",
  "0x6b175474e89094c44da98b954eedeac495271d0f": "DAI",
};

const SOL_STABLECOIN_MINTS: Record<string, string> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: "USDC",
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: "USDT",
  EjmyN6qEC1Tf1JxiG1ae7UTJhUxSwk1TCWNWqxWV4J6o: "DAI",
};

const SyncRequestBodySchema = z
  .object({
    address: z.string().trim().min(1).optional(),
  })
  .optional();

const AlchemyTransferSchema = z.object({
  blockNum: z.string(),
  uniqueId: z.string().optional(),
  hash: z.string(),
  from: z.string(),
  to: z.string().nullable().optional(),
  value: z.number().nullable().optional(),
  asset: z.string().nullable().optional(),
  category: z.string(),
  rawContract: z
    .object({
      value: z.string().nullable().optional(),
      address: z.string().nullable().optional(),
      decimal: z.string().nullable().optional(),
    })
    .optional(),
  metadata: z
    .object({
      blockTimestamp: z.string().optional(),
    })
    .optional(),
});

const AlchemyTransfersRpcSchema = z.object({
  jsonrpc: z.string().optional(),
  id: z.number().optional(),
  result: z
    .object({
      transfers: z.array(AlchemyTransferSchema),
    })
    .optional(),
  error: z
    .object({
      code: z.number().optional(),
      message: z.string().optional(),
    })
    .optional(),
});

const SignatureInfoSchema = z.object({
  signature: z.string(),
  slot: z.number().optional(),
  err: z.unknown().optional(),
  blockTime: z.number().nullable().optional(),
});

const SignaturesRpcSchema = z.object({
  jsonrpc: z.string().optional(),
  id: z.number().optional(),
  result: z.array(SignatureInfoSchema).optional(),
  error: z
    .object({
      code: z.number().optional(),
      message: z.string().optional(),
    })
    .optional(),
});

const TokenBalanceEntrySchema = z.object({
  accountIndex: z.number(),
  mint: z.string(),
  owner: z.string().optional(),
  uiTokenAmount: z.object({
    amount: z.string(),
    decimals: z.number(),
    uiAmount: z.number().nullable(),
    uiAmountString: z.string().optional(),
  }),
});

const SolanaTxResultSchema = z.object({
  slot: z.number().optional(),
  blockTime: z.number().nullable().optional(),
  transaction: z
    .object({
      signatures: z.array(z.string()).optional(),
      message: z
        .object({
          accountKeys: z
            .array(z.union([z.string(), z.object({ pubkey: z.string() })]))
            .optional(),
        })
        .optional(),
    })
    .optional(),
  meta: z
    .object({
      err: z.unknown().optional(),
      fee: z.number().optional(),
      preBalances: z.array(z.number()).optional(),
      postBalances: z.array(z.number()).optional(),
      preTokenBalances: z.array(TokenBalanceEntrySchema).optional(),
      postTokenBalances: z.array(TokenBalanceEntrySchema).optional(),
      loadedAddresses: z
        .object({
          writable: z
            .array(z.union([z.string(), z.object({ pubkey: z.string().optional() })]))
            .optional(),
          readonly: z
            .array(z.union([z.string(), z.object({ pubkey: z.string().optional() })]))
            .optional(),
        })
        .optional(),
    })
    .nullable()
    .optional(),
});

const SolBatchItemSchema = z.object({
  id: z.number(),
  jsonrpc: z.string().optional(),
  result: SolanaTxResultSchema.nullable().optional(),
  error: z
    .object({
      code: z.number().optional(),
      message: z.string().optional(),
    })
    .optional(),
});

const RpcErrorEnvelopeSchema = z.object({
  jsonrpc: z.string().optional(),
  id: z.union([z.number(), z.string(), z.null()]).optional(),
  error: z.object({
    code: z.number().optional(),
    message: z.string().optional(),
  }),
});

const SolBatchResponseSchema = z.union([z.array(SolBatchItemSchema), RpcErrorEnvelopeSchema]);
const BinanceTickerSchema = z.object({ lastPrice: z.string() });

type AlchemyTransfer = z.infer<typeof AlchemyTransferSchema>;
type TokenBalanceEntry = z.infer<typeof TokenBalanceEntrySchema>;

interface CandidateAlertLeg {
  txHash: string;
  eventType: "SWAP" | "TRANSFER";
  tokenSymbol: string;
  amountNative: number;
  amountUsd: number | null;
  timestamp: string;
}

interface WalletSyncError {
  address: string;
  chain: string;
  statusCode: number;
  error: string;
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

async function fetchOptionalBinanceSpotPrice(
  pair: "ETHUSDT" | "SOLUSDT"
): Promise<{ priceUsd: number | null; warning: string | null }> {
  try {
    const res = await fetchWithResilience({
      provider: "binance",
      url: `https://api.binance.com/api/v3/ticker/24hr?symbol=${pair}`,
      cacheKey: `price:binance:${pair}`,
      ttlMs: 15_000,
      maxRetries: 1,
      timeoutMs: 3500,
      schema: BinanceTickerSchema,
      fetchInit: { headers: { Accept: "application/json" } },
    });
    const parsed = parseFloat(res.data.lastPrice);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return { priceUsd: null, warning: `Binance ${pair} returned an invalid spot price.` };
    }
    return { priceUsd: parsed, warning: null };
  } catch {
    return {
      priceUsd: null,
      warning: `Binance ${pair} price unavailable; non-stablecoin native transfers stored with amount_usd = null.`,
    };
  }
}

function parseTokenFilterList(tokenFilter: string | null): string[] {
  if (!tokenFilter) return [];
  return Array.from(
    new Set(
      tokenFilter
        .split(/[\s,;]+/)
        .map((t) => t.trim().toUpperCase())
        .filter((t) => t.length > 0 && t !== "ALL")
    )
  );
}

function passesWalletAlertFilters(
  wallet: WatchedWalletRow,
  leg: CandidateAlertLeg
): boolean {
  const allowedTokens = parseTokenFilterList(wallet.token_filter);
  const symbolUpper = leg.tokenSymbol.toUpperCase();

  if (allowedTokens.length > 0 && !allowedTokens.includes(symbolUpper)) {
    return false;
  }

  if (wallet.min_usd > 0) {
    if (leg.amountUsd === null) {
      // Prevent unpriced spam airdrops from firing min_usd > 0 alerts unless explicitly whitelisted
      return allowedTokens.includes(symbolUpper);
    }
    if (leg.amountUsd < wallet.min_usd) {
      return false;
    }
  }

  return true;
}

function parseEthTransferAmount(transfer: AlchemyTransfer): number {
  if (typeof transfer.value === "number" && Number.isFinite(transfer.value)) {
    return Math.abs(transfer.value);
  }
  const rawHex = transfer.rawContract?.value;
  const decHex = transfer.rawContract?.decimal;
  if (rawHex && rawHex.startsWith("0x")) {
    try {
      const rawBig = BigInt(rawHex);
      const decimals = decHex ? parseInt(decHex, 16) : 18;
      if (Number.isFinite(decimals) && decimals >= 0 && decimals <= 36) {
        return Math.abs(Number(rawBig) / Math.pow(10, decimals));
      }
    } catch {
      return 0;
    }
  }
  return 0;
}

async function fetchEthDirectionTransfers(
  rpcUrl: string,
  address: string,
  direction: "toAddress" | "fromAddress"
): Promise<AlchemyTransfer[]> {
  const res = await fetchWithResilience({
    provider: "alchemy-eth",
    url: rpcUrl,
    cacheKey: `watch:eth:${direction}:${address.toLowerCase()}`,
    ttlMs: 10_000,
    timeoutMs: 8000,
    maxRetries: 2,
    schema: AlchemyTransfersRpcSchema,
    fetchInit: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: direction === "toAddress" ? 1 : 2,
        method: "alchemy_getAssetTransfers",
        params: [
          {
            fromBlock: "0x0",
            toBlock: "latest",
            [direction]: address,
            category: ["external", "internal", "erc20"],
            withMetadata: true,
            excludeZeroValue: true,
            order: "desc",
            maxCount: ETH_MAX_TRANSFERS,
          },
        ],
      }),
    },
  });

  if (res.data.error) {
    const code = res.data.error.code;
    throw new UpstreamError(
      code === -32429 || code === 429 ? 429 : 502,
      "alchemy_eth",
      res.data.error.message ?? "Alchemy Ethereum RPC error"
    );
  }

  return res.data.result?.transfers ?? [];
}

async function collectEthereumCandidates(
  rpcUrl: string,
  wallet: WatchedWalletRow,
  ethPriceUsd: number | null
): Promise<CandidateAlertLeg[]> {
  const [inbound, outbound] = await Promise.all([
    fetchEthDirectionTransfers(rpcUrl, wallet.address, "toAddress"),
    fetchEthDirectionTransfers(rpcUrl, wallet.address, "fromAddress"),
  ]);

  // Deduplicate exact transfer legs returned across both inbound & outbound queries
  const uniqueTransfers = new Map<string, AlchemyTransfer>();
  for (const t of [...inbound, ...outbound]) {
    const key = t.uniqueId || `${t.hash}:${t.category}:${t.from}:${t.to ?? ""}:${t.asset ?? ""}`;
    if (!uniqueTransfers.has(key)) {
      uniqueTransfers.set(key, t);
    }
  }

  // Group non-zero legs per tx_hash for swap detection + per-(tx_hash, token_symbol) aggregation
  const byTxHash = new Map<
    string,
    {
      timestamp: string;
      legs: Map<string, { amountNative: number; amountUsd: number | null }>;
    }
  >();

  for (const t of uniqueTransfers.values()) {
    const amountNative = parseEthTransferAmount(t);
    if (!Number.isFinite(amountNative) || amountNative <= 0) {
      // Ignore 0-value gas/wrapper legs so they never suppress ERC-20 legs in the same tx
      continue;
    }

    const contractAddr = t.rawContract?.address?.trim().toLowerCase() ?? "";
    const isNativeEth = t.category === "external" || t.category === "internal";

    let tokenSymbol: string;
    if (isNativeEth) {
      tokenSymbol = "ETH";
    } else if (ETH_STABLECOIN_CONTRACTS[contractAddr]) {
      tokenSymbol = ETH_STABLECOIN_CONTRACTS[contractAddr]!;
    } else if (contractAddr === WETH_CONTRACT) {
      tokenSymbol = "WETH";
    } else if (t.asset && t.asset.trim().length > 0) {
      tokenSymbol = t.asset.trim().toUpperCase().slice(0, 20);
    } else if (contractAddr.startsWith("0x") && contractAddr.length >= 10) {
      tokenSymbol = `${contractAddr.slice(0, 6)}...${contractAddr.slice(-4)}`;
    } else {
      tokenSymbol = "ERC20";
    }

    let amountUsd: number | null = null;
    if (isNativeEth || contractAddr === WETH_CONTRACT) {
      amountUsd = ethPriceUsd !== null ? Number((amountNative * ethPriceUsd).toFixed(2)) : null;
    } else if (ETH_STABLECOIN_CONTRACTS[contractAddr]) {
      amountUsd = Number(amountNative.toFixed(2));
    }

    const timestamp = t.metadata?.blockTimestamp ?? new Date().toISOString();
    const txBucket = byTxHash.get(t.hash) ?? { timestamp, legs: new Map() };
    const prev = txBucket.legs.get(tokenSymbol);
    const mergedNative = Number(((prev?.amountNative ?? 0) + amountNative).toFixed(8));
    const mergedUsd =
      amountUsd !== null
        ? Number(((prev?.amountUsd ?? 0) + amountUsd).toFixed(2))
        : prev?.amountUsd ?? null;
    txBucket.legs.set(tokenSymbol, { amountNative: mergedNative, amountUsd: mergedUsd });
    byTxHash.set(t.hash, txBucket);
  }

  const candidates: CandidateAlertLeg[] = [];
  for (const [txHash, bucket] of byTxHash.entries()) {
    const eventType: "SWAP" | "TRANSFER" = bucket.legs.size >= 2 ? "SWAP" : "TRANSFER";
    for (const [tokenSymbol, amounts] of bucket.legs.entries()) {
      candidates.push({
        txHash,
        eventType,
        tokenSymbol,
        amountNative: amounts.amountNative,
        amountUsd: amounts.amountUsd,
        timestamp: bucket.timestamp,
      });
    }
  }

  return candidates;
}

function parseSolTokenUiAmount(entry?: TokenBalanceEntry): number {
  if (!entry) return 0;
  if (typeof entry.uiTokenAmount.uiAmount === "number" && Number.isFinite(entry.uiTokenAmount.uiAmount)) {
    return entry.uiTokenAmount.uiAmount;
  }
  if (entry.uiTokenAmount.uiAmountString) {
    const parsed = Number(entry.uiTokenAmount.uiAmountString);
    if (Number.isFinite(parsed)) return parsed;
  }
  const raw = Number(entry.uiTokenAmount.amount);
  return Number.isFinite(raw) ? raw / Math.pow(10, entry.uiTokenAmount.decimals) : 0;
}

function extractSolanaAccountKeys(
  tx: z.infer<typeof SolanaTxResultSchema>
): string[] {
  const staticKeys = (tx.transaction?.message?.accountKeys ?? []).map((entry) =>
    typeof entry === "string" ? entry : entry.pubkey
  );
  const writableLoaded = (tx.meta?.loadedAddresses?.writable ?? [])
    .map((entry) => (typeof entry === "string" ? entry : entry.pubkey ?? ""))
    .filter(Boolean);
  const readonlyLoaded = (tx.meta?.loadedAddresses?.readonly ?? [])
    .map((entry) => (typeof entry === "string" ? entry : entry.pubkey ?? ""))
    .filter(Boolean);
  return [...staticKeys, ...writableLoaded, ...readonlyLoaded];
}

async function collectSolanaCandidates(
  rpcUrl: string,
  wallet: WatchedWalletRow,
  solPriceUsd: number | null
): Promise<CandidateAlertLeg[]> {
  const sigRes = await fetchWithResilience({
    provider: "alchemy-sol",
    url: rpcUrl,
    cacheKey: `watch:sol:sigs:${wallet.address}`,
    ttlMs: 10_000,
    timeoutMs: 8000,
    maxRetries: 2,
    schema: SignaturesRpcSchema,
    fetchInit: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getSignaturesForAddress",
        params: [wallet.address, { limit: SOL_SIGNATURES_LIMIT }],
      }),
    },
  });

  if (sigRes.data.error) {
    const code = sigRes.data.error.code;
    throw new UpstreamError(
      code === -32429 || code === 429 ? 429 : 502,
      "alchemy_sol",
      sigRes.data.error.message ?? "Solana getSignaturesForAddress RPC error"
    );
  }

  const validSignatures = (sigRes.data.result ?? [])
    .slice(0, SOL_SIGNATURES_LIMIT)
    .filter((s) => s.err === null || s.err === undefined);

  if (validSignatures.length === 0) return [];

  // Quota guard: check SQLite before invoking getTransaction for already-stored signatures
  const existingHashes = getStoredAlertTxHashesForWallet(wallet.address, "solana");
  const unseenSignatures = validSignatures.filter((s) => !existingHashes.has(s.signature));
  if (unseenSignatures.length === 0) {
    return [];
  }

  const txMap = new Map<string, z.infer<typeof SolanaTxResultSchema>>();
  const itemErrors: Array<{ code?: number; message?: string }> = [];

  for (let i = 0; i < unseenSignatures.length; i += SOL_TX_CHUNK_SIZE) {
    const chunk = unseenSignatures.slice(i, i + SOL_TX_CHUNK_SIZE);
    const batchPayload = chunk.map((sig, idx) => ({
      jsonrpc: "2.0",
      id: idx + 1,
      method: "getTransaction",
      params: [
        sig.signature,
        {
          encoding: "jsonParsed",
          commitment: "confirmed",
          maxSupportedTransactionVersion: 1,
        },
      ],
    }));

    const batchRes = await fetchWithResilience({
      provider: "alchemy-sol",
      url: rpcUrl,
      cacheKey: `watch:sol:txs:v1:${chunk.map((c) => c.signature).join(",")}`,
      ttlMs: 60_000,
      timeoutMs: 8000,
      maxRetries: 2,
      schema: SolBatchResponseSchema,
      fetchInit: {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(batchPayload),
      },
    });

    if (!Array.isArray(batchRes.data)) {
      const code = batchRes.data.error.code;
      throw new UpstreamError(
        code === -32429 || code === 429 ? 429 : 502,
        "alchemy_sol",
        batchRes.data.error.message ?? "Solana getTransaction RPC batch error"
      );
    }

    for (const item of batchRes.data) {
      if (item.error) {
        itemErrors.push(item.error);
        continue;
      }
      if (
        typeof item.id === "number" &&
        item.id >= 1 &&
        item.id <= chunk.length &&
        item.result
      ) {
        txMap.set(chunk[item.id - 1]!.signature, item.result);
      }
    }
  }

  if (txMap.size === 0 && itemErrors.length > 0) {
    const isRateLimited = itemErrors.some((e) => e.code === -32429 || e.code === 429);
    throw new UpstreamError(
      isRateLimited ? 429 : 502,
      "alchemy_sol",
      itemErrors[0]?.message ?? "Solana getTransaction RPC batch failed"
    );
  }

  const candidates: CandidateAlertLeg[] = [];

  for (const sigInfo of unseenSignatures) {
    const tx = txMap.get(sigInfo.signature);
    if (!tx || tx.meta?.err) continue;

    const timestampMs = ((tx.blockTime ?? sigInfo.blockTime) ?? Math.floor(Date.now() / 1000)) * 1000;
    const timestampIso = new Date(timestampMs).toISOString();

    const accountKeys = extractSolanaAccountKeys(tx);
    const walletIndex = accountKeys.indexOf(wallet.address);

    const legsForTx: Array<{ tokenSymbol: string; amountNative: number; amountUsd: number | null }> = [];

    // Extract SPL token deltas owned by watched wallet
    const preTokens = tx.meta?.preTokenBalances ?? [];
    const postTokens = tx.meta?.postTokenBalances ?? [];
    const mintDeltas = new Map<string, number>();

    for (const pre of preTokens) {
      const ownerMatches = pre.owner ? pre.owner === wallet.address : pre.accountIndex === walletIndex;
      if (!ownerMatches) continue;
      mintDeltas.set(pre.mint, (mintDeltas.get(pre.mint) ?? 0) - parseSolTokenUiAmount(pre));
    }
    for (const post of postTokens) {
      const ownerMatches = post.owner ? post.owner === wallet.address : post.accountIndex === walletIndex;
      if (!ownerMatches) continue;
      mintDeltas.set(post.mint, (mintDeltas.get(post.mint) ?? 0) + parseSolTokenUiAmount(post));
    }

    for (const [mint, delta] of mintDeltas.entries()) {
      const absDelta = Number(Math.abs(delta).toFixed(8));
      if (absDelta <= 0) continue;

      const tokenSymbol = resolveSolanaTokenSymbol(mint).toUpperCase();
      let amountUsd: number | null = null;
      if (mint === WSOL_MINT) {
        amountUsd = solPriceUsd !== null ? Number((absDelta * solPriceUsd).toFixed(2)) : null;
      } else if (SOL_STABLECOIN_MINTS[mint]) {
        amountUsd = Number(absDelta.toFixed(2));
      }

      legsForTx.push({ tokenSymbol, amountNative: absDelta, amountUsd });
    }

    // Extract native SOL delta
    if (
      walletIndex >= 0 &&
      tx.meta?.preBalances &&
      tx.meta?.postBalances &&
      tx.meta.preBalances[walletIndex] !== undefined &&
      tx.meta.postBalances[walletIndex] !== undefined
    ) {
      const solDeltaAbs = Math.abs(
        (tx.meta.postBalances[walletIndex]! - tx.meta.preBalances[walletIndex]!) / LAMPORT_PER_SOL
      );
      const feeSol = (tx.meta.fee ?? 0) / LAMPORT_PER_SOL;
      const significantNative =
        legsForTx.length > 0 ? solDeltaAbs > Math.max(0.001, feeSol * 1.5) : solDeltaAbs > feeSol + 1e-6;

      if (significantNative) {
        const amountNative = Number(solDeltaAbs.toFixed(8));
        const amountUsd =
          solPriceUsd !== null ? Number((amountNative * solPriceUsd).toFixed(2)) : null;
        legsForTx.push({ tokenSymbol: "SOL", amountNative, amountUsd });
      }
    }

    const eventType: "SWAP" | "TRANSFER" = legsForTx.length >= 2 ? "SWAP" : "TRANSFER";
    for (const leg of legsForTx) {
      candidates.push({
        txHash: sigInfo.signature,
        eventType,
        tokenSymbol: leg.tokenSymbol,
        amountNative: leg.amountNative,
        amountUsd: leg.amountUsd,
        timestamp: timestampIso,
      });
    }
  }

  return candidates;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  let targetAddress: string | undefined;
  try {
    const text = await req.text();
    if (text.trim().length > 0) {
      const json = JSON.parse(text) as unknown;
      const parsed = SyncRequestBodySchema.safeParse(json);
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
      targetAddress = parsed.data?.address;
    }
  } catch {
    return NextResponse.json(
      { ok: false, error: "INVALID_JSON", message: "Request body must be valid JSON" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  let db;
  try {
    db = getDb();
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: "DATABASE_ERROR",
        message: err instanceof Error ? err.message : "Failed to initialize SQLite database",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  let wallets: WatchedWalletRow[];
  if (targetAddress) {
    const wallet = getWatchedWallet(targetAddress, db);
    if (!wallet) {
      return NextResponse.json(
        {
          ok: false,
          error: "WALLET_NOT_FOUND",
          message: `Wallet ${targetAddress} is not in the watched_wallets list`,
        },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }
    wallets = [wallet];
  } else {
    wallets = getWatchedWallets(undefined, db);
  }

  const syncedAt = new Date().toISOString();
  if (wallets.length === 0) {
    return NextResponse.json(
      {
        ok: true,
        walletsSynced: 0,
        newAlertsCount: 0,
        newAlerts: [],
        errors: [],
        warnings: [],
        syncedAt,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  const hasEth = wallets.some((w) => w.chain === "ethereum");
  const hasSol = wallets.some((w) => w.chain === "solana");
  const ethRpcUrl = hasEth ? resolveEthRpcUrl() : null;
  const solRpcUrl = hasSol ? resolveSolRpcUrl() : null;

  const warnings: string[] = [];
  const [ethPriceRes, solPriceRes] = await Promise.all([
    hasEth && ethRpcUrl
      ? fetchOptionalBinanceSpotPrice("ETHUSDT")
      : Promise.resolve({ priceUsd: null, warning: null }),
    hasSol && solRpcUrl
      ? fetchOptionalBinanceSpotPrice("SOLUSDT")
      : Promise.resolve({ priceUsd: null, warning: null }),
  ]);

  if (ethPriceRes.warning) warnings.push(ethPriceRes.warning);
  if (solPriceRes.warning) warnings.push(solPriceRes.warning);

  const newAlerts: Array<{
    id: string;
    walletAddress: string;
    chain: string | null;
    txHash: string;
    eventType: string | null;
    tokenSymbol: string;
    amountNative: number | null;
    amountUsd: number | null;
    timestamp: string;
  }> = [];
  const errors: WalletSyncError[] = [];
  let walletsSynced = 0;

  for (const wallet of wallets) {
    try {
      let candidates: CandidateAlertLeg[] = [];
      if (wallet.chain === "ethereum") {
        if (!ethRpcUrl) {
          errors.push({
            address: wallet.address,
            chain: wallet.chain,
            statusCode: 503,
            error: "Ethereum RPC is not configured (missing ETH_RPC_URL or ALCHEMY_API_KEY).",
          });
          continue;
        }
        candidates = await collectEthereumCandidates(ethRpcUrl, wallet, ethPriceRes.priceUsd);
      } else if (wallet.chain === "solana") {
        if (!solRpcUrl) {
          errors.push({
            address: wallet.address,
            chain: wallet.chain,
            statusCode: 503,
            error: "Solana RPC is not configured (missing SOLANA_RPC_URL or ALCHEMY_API_KEY).",
          });
          continue;
        }
        candidates = await collectSolanaCandidates(solRpcUrl, wallet, solPriceRes.priceUsd);
      } else {
        errors.push({
          address: wallet.address,
          chain: wallet.chain,
          statusCode: 400,
          error: `Unsupported chain "${wallet.chain}"`,
        });
        continue;
      }

      walletsSynced += 1;

      for (const leg of candidates) {
        if (!passesWalletAlertFilters(wallet, leg)) continue;

        const walletKey =
          wallet.chain === "ethereum" ? wallet.address.toLowerCase() : wallet.address;
        const alertId = `${wallet.chain}-${walletKey}-${leg.txHash}-${leg.tokenSymbol}`;
        const result = insertAlertEventIfNew(
          {
            id: alertId,
            walletAddress: walletKey,
            chain: wallet.chain,
            txHash: leg.txHash,
            eventType: leg.eventType,
            tokenSymbol: leg.tokenSymbol,
            amountNative: leg.amountNative,
            amountUsd: leg.amountUsd,
            timestamp: leg.timestamp,
          },
          db
        );

        if (result.inserted) {
          newAlerts.push({
            id: result.row.id,
            walletAddress: result.row.wallet_address,
            chain: result.row.chain,
            txHash: result.row.tx_hash,
            eventType: result.row.event_type,
            tokenSymbol: result.row.token_symbol,
            amountNative: result.row.amount_native,
            amountUsd: result.row.amount_usd,
            timestamp: result.row.timestamp,
          });
        }
      }
    } catch (err) {
      if (err instanceof UpstreamError) {
        errors.push({
          address: wallet.address,
          chain: wallet.chain,
          statusCode: err.statusCode,
          error: err.message,
        });
      } else {
        errors.push({
          address: wallet.address,
          chain: wallet.chain,
          statusCode: 502,
          error: err instanceof Error ? err.message : "On-chain sync failed",
        });
      }
    }
  }

  if (walletsSynced === 0 && errors.length > 0) {
    const primaryStatus = errors.some((e) => e.statusCode === 429)
      ? 429
      : errors.some((e) => e.statusCode === 502)
      ? 502
      : 503;

    return NextResponse.json(
      {
        ok: false,
        error: errors.map((e) => `[${e.chain}] ${e.error}`).join("; "),
        statusCode: primaryStatus,
        walletsSynced: 0,
        newAlertsCount: 0,
        newAlerts: [],
        errors,
        warnings,
        syncedAt,
      },
      { status: primaryStatus, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      partialFailure: errors.length > 0,
      walletsSynced,
      newAlertsCount: newAlerts.length,
      newAlerts,
      errors,
      warnings,
      syncedAt,
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}
