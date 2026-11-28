import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fetchWithResilience, UpstreamError } from "@/lib/resilience";
import { analyzeWalletTransactions } from "@/lib/wallet-analytics";
import type {
  AnalyzedTransaction,
  TokenChange,
  WalletProfileData,
} from "@/types/wallet-profiler";

const ETH_ADDRESS_REGEX = /^0x[a-fA-F0-9]{40}$/;
const MAX_TRANSFERS_PER_DIRECTION = "0x19"; // Hard cap: 25 inbound + 25 outbound
const MAX_RECEIPT_HASHES = 25;
const RECEIPT_BATCH_SIZE = 10;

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

const EthReceiptSchema = z.object({
  transactionHash: z.string(),
  status: z.string().optional(),
  from: z.string().optional(),
  gasUsed: z.string().optional(),
  effectiveGasPrice: z.string().optional(),
});

const EthReceiptBatchItemSchema = z.object({
  jsonrpc: z.string().optional(),
  id: z.number().optional(),
  result: EthReceiptSchema.nullable().optional(),
  error: z
    .object({
      code: z.number().optional(),
      message: z.string().optional(),
    })
    .optional(),
});

const EthBalanceRpcSchema = z.object({
  result: z.string().optional(),
  error: z
    .object({
      code: z.number().optional(),
      message: z.string().optional(),
    })
    .optional(),
});

const BinanceEthTickerSchema = z.object({
  lastPrice: z.string(),
});

type AlchemyTransfer = z.infer<typeof AlchemyTransferSchema>;
type EthReceipt = z.infer<typeof EthReceiptSchema>;

function resolveAlchemyEthRpcUrl(): string | null {
  const explicit = process.env.ETH_RPC_URL?.trim();
  if (explicit && !explicit.includes("your_copied_key_here")) {
    return explicit;
  }
  const apiKey = process.env.ALCHEMY_API_KEY?.trim();
  if (apiKey && apiKey !== "your_copied_key_here") {
    return `https://eth-mainnet.g.alchemy.com/v2/${apiKey}`;
  }
  return null;
}

function parseTransferValue(transfer: AlchemyTransfer): number {
  if (typeof transfer.value === "number" && Number.isFinite(transfer.value)) {
    return transfer.value;
  }
  const rawHex = transfer.rawContract?.value;
  const decHex = transfer.rawContract?.decimal;
  if (rawHex && rawHex.startsWith("0x")) {
    try {
      const rawBig = BigInt(rawHex);
      const decimals = decHex ? parseInt(decHex, 16) : 18;
      if (Number.isFinite(decimals) && decimals >= 0 && decimals <= 36) {
        return Number(rawBig) / Math.pow(10, decimals);
      }
    } catch {
      return 0;
    }
  }
  return 0;
}

function computeReceiptFeeEth(receipt?: EthReceipt | null): number | null {
  if (!receipt?.gasUsed || !receipt?.effectiveGasPrice) return null;
  try {
    const gasUsed = BigInt(receipt.gasUsed);
    const gasPrice = BigInt(receipt.effectiveGasPrice);
    const feeWei = gasUsed * gasPrice;
    return Number((Number(feeWei) / 1e18).toFixed(8));
  } catch {
    return null;
  }
}

function rpcFailResponse(
  statusCode: 429 | 502 | 503,
  message: string,
  retryAfterSeconds?: number
): NextResponse {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (statusCode === 429 && retryAfterSeconds) {
    headers["Retry-After"] = String(retryAfterSeconds);
  }
  return NextResponse.json(
    {
      ok: false,
      error: message,
      provider: "alchemy_eth",
      statusCode,
    },
    { status: statusCode, headers }
  );
}

async function fetchTransfersDirection(
  rpcUrl: string,
  directionKey: "toAddress" | "fromAddress",
  address: string
): Promise<AlchemyTransfer[]> {
  const res = await fetchWithResilience({
    provider: "alchemy-eth",
    url: rpcUrl,
    cacheKey: `eth:transfers:${directionKey}:${address.toLowerCase()}`,
    ttlMs: 15_000,
    timeoutMs: 8000,
    maxRetries: 2,
    schema: AlchemyTransfersRpcSchema,
    fetchInit: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: directionKey === "toAddress" ? 1 : 2,
        method: "alchemy_getAssetTransfers",
        params: [
          {
            fromBlock: "0x0",
            toBlock: "latest",
            [directionKey]: address,
            category: ["external", "internal", "erc20"],
            withMetadata: true,
            excludeZeroValue: false,
            order: "desc",
            maxCount: MAX_TRANSFERS_PER_DIRECTION,
          },
        ],
      }),
    },
  });

  if (res.data.error) {
    const code = res.data.error.code;
    const statusCode: 429 | 502 = code === -32429 || code === 429 ? 429 : 502;
    throw new UpstreamError(
      statusCode,
      "alchemy_eth",
      res.data.error.message ?? "Alchemy Ethereum RPC returned an error"
    );
  }

  return res.data.result?.transfers ?? [];
}

async function fetchReceiptsInChunks(
  rpcUrl: string,
  hashes: string[]
): Promise<Map<string, EthReceipt>> {
  const receiptMap = new Map<string, EthReceipt>();
  const capped = hashes.slice(0, MAX_RECEIPT_HASHES);

  for (let i = 0; i < capped.length; i += RECEIPT_BATCH_SIZE) {
    const chunk = capped.slice(i, i + RECEIPT_BATCH_SIZE);
    const payload = chunk.map((hash, idx) => ({
      jsonrpc: "2.0",
      id: i + idx + 1,
      method: "eth_getTransactionReceipt",
      params: [hash],
    }));

    const res = await fetchWithResilience({
      provider: "alchemy-eth",
      url: rpcUrl,
      cacheKey: `eth:receipts:${chunk.join(",")}`,
      ttlMs: 60_000,
      timeoutMs: 8000,
      maxRetries: 2,
      schema: z.array(EthReceiptBatchItemSchema),
      fetchInit: {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    });

    for (const item of res.data) {
      if (item.error) {
        const code = item.error.code;
        const statusCode: 429 | 502 = code === -32429 || code === 429 ? 429 : 502;
        throw new UpstreamError(
          statusCode,
          "alchemy_eth",
          item.error.message ?? "Alchemy receipt batch RPC error"
        );
      }
      if (item.result?.transactionHash) {
        receiptMap.set(item.result.transactionHash.toLowerCase(), item.result);
      }
    }
  }

  return receiptMap;
}

async function fetchOptionalEthUsdPrice(): Promise<{
  priceUsd: number | null;
  warning: string | null;
}> {
  try {
    const res = await fetchWithResilience({
      provider: "binance",
      url: "https://api.binance.com/api/v3/ticker/24hr?symbol=ETHUSDT",
      cacheKey: "price:binance:ETHUSDT",
      ttlMs: 15_000,
      maxRetries: 1,
      timeoutMs: 3500,
      schema: BinanceEthTickerSchema,
      fetchInit: { headers: { Accept: "application/json" } },
    });
    const parsed = parseFloat(res.data.lastPrice);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return {
        priceUsd: null,
        warning: "Live ETH/USD price returned invalid value; USD estimates omitted.",
      };
    }
    return { priceUsd: parsed, warning: null };
  } catch {
    return {
      priceUsd: null,
      warning:
        "Live ETH/USD spot price unavailable from Binance; returning on-chain ETH metrics only.",
    };
  }
}

export async function GET(
  _request: NextRequest | Request,
  { params }: { params: Promise<{ address: string }> }
) {
  try {
    const { address } = await params;

    if (!address || typeof address !== "string") {
      return NextResponse.json(
        { ok: false, error: "Wallet address parameter is required.", statusCode: 400 },
        { status: 400 }
      );
    }

    const trimmed = address.trim();
    if (!ETH_ADDRESS_REGEX.test(trimmed)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Invalid Ethereum address format (must start with 0x and be 40 hex characters).",
          statusCode: 400,
        },
        { status: 400 }
      );
    }

    const rpcUrl = resolveAlchemyEthRpcUrl();
    if (!rpcUrl) {
      return rpcFailResponse(
        503,
        "Alchemy Ethereum RPC is not configured (missing ALCHEMY_API_KEY or ETH_RPC_URL)."
      );
    }

    const walletLower = trimmed.toLowerCase();

    let inbound: AlchemyTransfer[];
    let outbound: AlchemyTransfer[];
    let ethBalanceWeiHex: string | undefined;

    try {
      const [inRes, outRes, balRes] = await Promise.all([
        fetchTransfersDirection(rpcUrl, "toAddress", trimmed),
        fetchTransfersDirection(rpcUrl, "fromAddress", trimmed),
        fetchWithResilience({
          provider: "alchemy-eth",
          url: rpcUrl,
          cacheKey: `eth:balance:${walletLower}`,
          ttlMs: 15_000,
          timeoutMs: 5000,
          maxRetries: 1,
          schema: EthBalanceRpcSchema,
          fetchInit: {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: 3,
              method: "eth_getBalance",
              params: [trimmed, "latest"],
            }),
          },
        }),
      ]);
      inbound = inRes;
      outbound = outRes;
      if (balRes.data.error) {
        throw new UpstreamError(
          balRes.data.error.code === -32429 ? 429 : 502,
          "alchemy_eth",
          balRes.data.error.message ?? "eth_getBalance RPC error"
        );
      }
      ethBalanceWeiHex = balRes.data.result;
    } catch (err) {
      if (err instanceof UpstreamError) {
        return rpcFailResponse(err.statusCode, err.message, err.retryAfterSeconds);
      }
      return rpcFailResponse(
        502,
        err instanceof Error ? err.message : "Failed to query Alchemy Ethereum RPC."
      );
    }

    const nativeBalance =
      ethBalanceWeiHex && ethBalanceWeiHex.startsWith("0x")
        ? Number((Number(BigInt(ethBalanceWeiHex)) / 1e18).toFixed(6))
        : null;

    // Deduplicate individual transfer legs before grouping by transaction hash
    const uniqueTransfers = new Map<string, AlchemyTransfer>();
    for (const t of [...inbound, ...outbound]) {
      const key =
        t.uniqueId ??
        `${t.hash}:${t.category}:${t.from}:${t.to ?? ""}:${t.rawContract?.address ?? "ETH"}:${t.value ?? "0"}`;
      if (!uniqueTransfers.has(key)) {
        uniqueTransfers.set(key, t);
      }
    }

    interface GroupedTx {
      hash: string;
      slot: number | null;
      blockTime: number | null;
      timestamp: string | null;
      inboundEth: number;
      outboundEth: number;
      tokens: Map<
        string,
        { mint: string; symbol: string; preAmount: number; postAmount: number; delta: number; decimals: number }
      >;
    }

    const grouped = new Map<string, GroupedTx>();

    for (const t of uniqueTransfers.values()) {
      const hashLower = t.hash.toLowerCase();
      const blockNum = parseInt(t.blockNum, 16);
      const parsedTs = t.metadata?.blockTimestamp
        ? Date.parse(t.metadata.blockTimestamp)
        : NaN;
      const blockTime = Number.isFinite(parsedTs) ? Math.floor(parsedTs / 1000) : null;
      const isoTs = Number.isFinite(parsedTs)
        ? new Date(parsedTs).toISOString()
        : null;

      let entry = grouped.get(hashLower);
      if (!entry) {
        entry = {
          hash: t.hash,
          slot: Number.isFinite(blockNum) ? blockNum : null,
          blockTime,
          timestamp: isoTs,
          inboundEth: 0,
          outboundEth: 0,
          tokens: new Map(),
        };
        grouped.set(hashLower, entry);
      } else {
        if (entry.blockTime === null && blockTime !== null) {
          entry.blockTime = blockTime;
          entry.timestamp = isoTs;
        }
      }

      const val = parseTransferValue(t);
      const fromLower = t.from.toLowerCase();
      const toLower = (t.to ?? "").toLowerCase();

      if (t.category === "external" || t.category === "internal") {
        if (toLower === walletLower) entry.inboundEth += val;
        if (fromLower === walletLower) entry.outboundEth += val;
      } else if (t.category === "erc20") {
        const contractAddr = (t.rawContract?.address ?? "0xunknown").toLowerCase();
        const symbol = t.asset ?? `${contractAddr.slice(0, 6)}...${contractAddr.slice(-4)}`;
        const decimals = t.rawContract?.decimal
          ? parseInt(t.rawContract.decimal, 16) || 18
          : 18;
        let signedDelta = 0;
        if (toLower === walletLower) signedDelta += val;
        if (fromLower === walletLower) signedDelta -= val;

        if (signedDelta !== 0) {
          const prev = entry.tokens.get(contractAddr);
          if (prev) {
            prev.delta = Number((prev.delta + signedDelta).toFixed(8));
            prev.postAmount = prev.delta > 0 ? prev.delta : 0;
            prev.preAmount = prev.delta < 0 ? Math.abs(prev.delta) : 0;
          } else {
            entry.tokens.set(contractAddr, {
              mint: contractAddr,
              symbol,
              preAmount: signedDelta < 0 ? Math.abs(signedDelta) : 0,
              postAmount: signedDelta > 0 ? signedDelta : 0,
              delta: Number(signedDelta.toFixed(8)),
              decimals,
            });
          }
        }
      }
    }

    const sortedGroups = Array.from(grouped.values())
      .sort((a, b) => {
        const ta = a.blockTime ?? a.slot ?? 0;
        const tb = b.blockTime ?? b.slot ?? 0;
        return tb - ta;
      })
      .slice(0, MAX_RECEIPT_HASHES);

    let receiptMap: Map<string, EthReceipt>;
    try {
      receiptMap = await fetchReceiptsInChunks(
        rpcUrl,
        sortedGroups.map((g) => g.hash)
      );
    } catch (err) {
      if (err instanceof UpstreamError) {
        return rpcFailResponse(err.statusCode, err.message, err.retryAfterSeconds);
      }
      return rpcFailResponse(
        502,
        err instanceof Error ? err.message : "Failed to fetch transaction receipts."
      );
    }

    const ethPriceResult = await fetchOptionalEthUsdPrice();

    const analyzedTxs: AnalyzedTransaction[] = sortedGroups.map((g) => {
      const receipt = receiptMap.get(g.hash.toLowerCase());
      const feeEth = computeReceiptFeeEth(receipt);
      const status: "success" | "failed" =
        receipt?.status === "0x0" ? "failed" : "success";
      const netEthChange = Number((g.inboundEth - g.outboundEth).toFixed(6));
      const tokenChanges: TokenChange[] = Array.from(g.tokens.values()).filter(
        (tc) => tc.delta !== 0
      );

      return {
        signature: g.hash,
        slot: g.slot,
        blockTime: g.blockTime,
        timestamp: g.timestamp,
        feeSol: feeEth,
        status,
        preBalanceSol: null,
        postBalanceSol: null,
        solChange: netEthChange,
        isWin: netEthChange > 0,
        err: status === "failed" ? "Reverted" : null,
        tokenChanges,
      };
    });

    const analytics = analyzeWalletTransactions(analyzedTxs);
    const unrealizedEstimateUsd =
      nativeBalance !== null && ethPriceResult.priceUsd !== null
        ? Number((nativeBalance * ethPriceResult.priceUsd).toFixed(2))
        : null;

    const profileData: WalletProfileData = {
      address: trimmed,
      chain: "ethereum",
      nativeSymbol: "ETH",
      nativeBalance,
      nativePriceUsd: ethPriceResult.priceUsd,
      unrealizedEstimateUsd,
      priceWarning: ethPriceResult.warning,
      personaTag: analytics.personaTag,
      realizedPnl: analytics.realizedPnl,
      netFlow: analytics.netFlow,
      winRate: analytics.winRate,
      consistencyScore: analytics.consistencyScore,
      tradeFrequencyPerDay: analytics.tradeFrequencyPerDay,
      avgHoldingDurationHours: analytics.avgHoldingDurationHours,
      isWindfallDriven: analytics.isWindfallDriven,
      totalTransactions: analyzedTxs.length,
      winningTransactions: analytics.winningTransactions,
      losingTransactions: analytics.losingTransactions,
      neutralTransactions: analytics.neutralTransactions,
      recentTransactions: analyzedTxs,
      tokenPnl: analytics.tokenPnl,
    };

    return NextResponse.json(profileData, {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Internal server error occurred.";
    return rpcFailResponse(502, message);
  }
}
