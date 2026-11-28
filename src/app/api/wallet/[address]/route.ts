import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fetchWithResilience, UpstreamError } from "@/lib/resilience";
import {
  analyzeWalletTransactions,
  resolveSolanaTokenSymbol,
} from "@/lib/wallet-analytics";
import type {
  AnalyzedTransaction,
  TokenChange,
  WalletProfileData,
} from "@/types/wallet-profiler";

const LAMPORT_PER_SOL = 1_000_000_000;
const BASE58_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SIGNATURES_LIMIT = 25; // Hard cap: 25 recent signatures
const TX_BATCH_CHUNK_SIZE = 5; // Small chunks (5 per batch) to protect Alchemy free tier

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

const SolanaTransactionResultSchema = z.object({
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

const RpcBatchItemSchema = z.object({
  id: z.number(),
  jsonrpc: z.string().optional(),
  result: SolanaTransactionResultSchema.nullable().optional(),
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

const RpcBatchResponseSchema = z.union([
  z.array(RpcBatchItemSchema),
  RpcErrorEnvelopeSchema,
]);

const SolBalanceRpcSchema = z.object({
  result: z
    .object({
      value: z.number(),
    })
    .optional(),
  error: z
    .object({
      code: z.number().optional(),
      message: z.string().optional(),
    })
    .optional(),
});

const BinanceSolTickerSchema = z.object({
  lastPrice: z.string(),
});

type SignatureInfo = z.infer<typeof SignatureInfoSchema>;
type SolanaTransactionResult = z.infer<typeof SolanaTransactionResultSchema>;
type TokenBalanceEntry = z.infer<typeof TokenBalanceEntrySchema>;

function resolveSolanaRpcUrl(): string | null {
  const explicit = process.env.SOLANA_RPC_URL?.trim();
  if (explicit && !explicit.includes("your_copied_key_here")) {
    return explicit;
  }
  const apiKey = process.env.ALCHEMY_API_KEY?.trim();
  if (apiKey && apiKey !== "your_copied_key_here") {
    return `https://solana-mainnet.g.alchemy.com/v2/${apiKey}`;
  }
  return null;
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
      provider: "alchemy_sol",
      statusCode,
    },
    { status: statusCode, headers }
  );
}

function parseTokenUiAmount(entry?: TokenBalanceEntry): number {
  if (!entry) return 0;
  if (
    typeof entry.uiTokenAmount.uiAmount === "number" &&
    Number.isFinite(entry.uiTokenAmount.uiAmount)
  ) {
    return entry.uiTokenAmount.uiAmount;
  }
  if (entry.uiTokenAmount.uiAmountString) {
    const parsed = Number(entry.uiTokenAmount.uiAmountString);
    if (Number.isFinite(parsed)) return parsed;
  }
  const raw = Number(entry.uiTokenAmount.amount);
  if (Number.isFinite(raw)) {
    return raw / Math.pow(10, entry.uiTokenAmount.decimals);
  }
  return 0;
}

async function fetchOptionalSolUsdPrice(): Promise<{
  priceUsd: number | null;
  warning: string | null;
}> {
  try {
    const res = await fetchWithResilience({
      provider: "binance",
      url: "https://api.binance.com/api/v3/ticker/24hr?symbol=SOLUSDT",
      cacheKey: "price:binance:SOLUSDT",
      ttlMs: 15_000,
      maxRetries: 1,
      timeoutMs: 3500,
      schema: BinanceSolTickerSchema,
      fetchInit: { headers: { Accept: "application/json" } },
    });
    const parsed = parseFloat(res.data.lastPrice);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return {
        priceUsd: null,
        warning: "Live SOL/USD price returned invalid value; USD estimates omitted.",
      };
    }
    return { priceUsd: parsed, warning: null };
  } catch {
    return {
      priceUsd: null,
      warning:
        "Live SOL/USD spot price unavailable from Binance; returning on-chain SOL metrics only.",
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

    const trimmedAddress = address.trim();
    if (!BASE58_REGEX.test(trimmedAddress)) {
      return NextResponse.json(
        { ok: false, error: "Invalid Solana wallet address format.", statusCode: 400 },
        { status: 400 }
      );
    }

    const rpcUrl = resolveSolanaRpcUrl();
    if (!rpcUrl) {
      return rpcFailResponse(
        503,
        "Solana RPC is not configured (missing SOLANA_RPC_URL or ALCHEMY_API_KEY)."
      );
    }

    let signatures: SignatureInfo[] = [];
    let nativeBalance: number | null = null;

    try {
      const [sigRes, balRes] = await Promise.all([
        fetchWithResilience({
          provider: "alchemy-sol",
          url: rpcUrl,
          cacheKey: `sol:sigs:${trimmedAddress}`,
          ttlMs: 15_000,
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
              params: [trimmedAddress, { limit: SIGNATURES_LIMIT }],
            }),
          },
        }),
        fetchWithResilience({
          provider: "alchemy-sol",
          url: rpcUrl,
          cacheKey: `sol:bal:${trimmedAddress}`,
          ttlMs: 15_000,
          timeoutMs: 5000,
          maxRetries: 1,
          schema: SolBalanceRpcSchema,
          fetchInit: {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: 2,
              method: "getBalance",
              params: [trimmedAddress],
            }),
          },
        }),
      ]);

      if (sigRes.data.error) {
        const code = sigRes.data.error.code;
        throw new UpstreamError(
          code === -32429 || code === 429 ? 429 : 502,
          "alchemy_sol",
          sigRes.data.error.message ?? "Solana getSignaturesForAddress RPC error"
        );
      }

      if (balRes.data.error) {
        const code = balRes.data.error.code;
        throw new UpstreamError(
          code === -32429 || code === 429 ? 429 : 502,
          "alchemy_sol",
          balRes.data.error.message ?? "Solana getBalance RPC error"
        );
      }

      signatures = (sigRes.data.result ?? []).slice(0, SIGNATURES_LIMIT);
      if (balRes.data.result?.value !== undefined) {
        nativeBalance = Number(
          (balRes.data.result.value / LAMPORT_PER_SOL).toFixed(6)
        );
      }
    } catch (err) {
      if (err instanceof UpstreamError) {
        return rpcFailResponse(err.statusCode, err.message, err.retryAfterSeconds);
      }
      return rpcFailResponse(
        502,
        err instanceof Error ? err.message : "Failed to query Solana RPC."
      );
    }

    const solPriceResult = await fetchOptionalSolUsdPrice();

    if (signatures.length === 0) {
      const emptyProfile: WalletProfileData = {
        address: trimmedAddress,
        chain: "solana",
        nativeSymbol: "SOL",
        nativeBalance,
        nativePriceUsd: solPriceResult.priceUsd,
        unrealizedEstimateUsd:
          nativeBalance !== null && solPriceResult.priceUsd !== null
            ? Number((nativeBalance * solPriceResult.priceUsd).toFixed(2))
            : null,
        priceWarning: solPriceResult.warning,
        personaTag: "Standard Wallet",
        realizedPnl: null,
        netFlow: 0,
        winRate: null,
        consistencyScore: null,
        tradeFrequencyPerDay: null,
        avgHoldingDurationHours: null,
        isWindfallDriven: false,
        totalTransactions: 0,
        winningTransactions: 0,
        losingTransactions: 0,
        neutralTransactions: 0,
        recentTransactions: [],
        tokenPnl: [],
      };
      return NextResponse.json(emptyProfile, { status: 200 });
    }

    // Fetch getTransaction in small chunks (5 per batch) via resilience.ts
    const txMap = new Map<string, SolanaTransactionResult>();
    const batchItemErrors: Array<{ code?: number; message?: string }> = [];

    try {
      for (let i = 0; i < signatures.length; i += TX_BATCH_CHUNK_SIZE) {
        const chunk = signatures.slice(i, i + TX_BATCH_CHUNK_SIZE);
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
          cacheKey: `sol:txs:v1:${chunk.map((c) => c.signature).join(",")}`,
          ttlMs: 60_000,
          timeoutMs: 8000,
          maxRetries: 2,
          schema: RpcBatchResponseSchema,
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
            batchItemErrors.push(item.error);
            continue;
          }
          if (
            typeof item.id === "number" &&
            item.id >= 1 &&
            item.id <= chunk.length &&
            item.result
          ) {
            const sig = chunk[item.id - 1]!.signature;
            txMap.set(sig, item.result);
          }
        }
      }

      if (txMap.size === 0 && batchItemErrors.length > 0) {
        const hasRateLimit = batchItemErrors.some(
          (e) => e.code === -32429 || e.code === 429
        );
        throw new UpstreamError(
          hasRateLimit ? 429 : 502,
          "alchemy_sol",
          batchItemErrors[0]?.message ?? "All Solana getTransaction batch items failed"
        );
      }
    } catch (err) {
      if (err instanceof UpstreamError) {
        return rpcFailResponse(err.statusCode, err.message, err.retryAfterSeconds);
      }
      return rpcFailResponse(
        502,
        err instanceof Error ? err.message : "Failed to fetch Solana transactions."
      );
    }

    const analyzedTransactions: AnalyzedTransaction[] = [];

    for (const sigInfo of signatures) {
      const tx = txMap.get(sigInfo.signature);
      if (!tx || !tx.meta) continue;

      const meta = tx.meta;
      const accountKeys = tx.transaction?.message?.accountKeys ?? [];

      let walletIndex = -1;
      for (let i = 0; i < accountKeys.length; i++) {
        const key = accountKeys[i];
        const pubkey = typeof key === "string" ? key : key?.pubkey;
        if (pubkey === trimmedAddress) {
          walletIndex = i;
          break;
        }
      }

      if (walletIndex === -1 && meta.loadedAddresses) {
        const writable = meta.loadedAddresses.writable ?? [];
        for (let i = 0; i < writable.length; i++) {
          const key = writable[i];
          const pubkey = typeof key === "string" ? key : key?.pubkey;
          if (pubkey === trimmedAddress) {
            walletIndex = accountKeys.length + i;
            break;
          }
        }
      }

      const preLamports =
        walletIndex !== -1 && meta.preBalances?.[walletIndex] !== undefined
          ? meta.preBalances[walletIndex]!
          : 0;
      const postLamports =
        walletIndex !== -1 && meta.postBalances?.[walletIndex] !== undefined
          ? meta.postBalances[walletIndex]!
          : 0;

      const preBalanceSol =
        walletIndex !== -1
          ? Number((preLamports / LAMPORT_PER_SOL).toFixed(9))
          : null;
      const postBalanceSol =
        walletIndex !== -1
          ? Number((postLamports / LAMPORT_PER_SOL).toFixed(9))
          : null;
      const solChange = Number(
        ((postLamports - preLamports) / LAMPORT_PER_SOL).toFixed(9)
      );
      const status: "success" | "failed" = meta.err ? "failed" : "success";

      // Aggregate preTokenBalances and postTokenBalances by mint for the inspected wallet
      const preByMint = new Map<string, { amount: number; decimals: number }>();
      const postByMint = new Map<string, { amount: number; decimals: number }>();

      for (const entry of meta.preTokenBalances ?? []) {
        if (entry.owner !== trimmedAddress) continue;
        const amt = parseTokenUiAmount(entry);
        const existing = preByMint.get(entry.mint);
        preByMint.set(entry.mint, {
          amount: (existing?.amount ?? 0) + amt,
          decimals: entry.uiTokenAmount.decimals,
        });
      }

      for (const entry of meta.postTokenBalances ?? []) {
        if (entry.owner !== trimmedAddress) continue;
        const amt = parseTokenUiAmount(entry);
        const existing = postByMint.get(entry.mint);
        postByMint.set(entry.mint, {
          amount: (existing?.amount ?? 0) + amt,
          decimals: entry.uiTokenAmount.decimals,
        });
      }

      const allMints = new Set<string>([
        ...Array.from(preByMint.keys()),
        ...Array.from(postByMint.keys()),
      ]);

      const tokenChanges: TokenChange[] = [];
      for (const mint of allMints) {
        const pre = preByMint.get(mint);
        const post = postByMint.get(mint);
        const preAmount = pre?.amount ?? 0;
        const postAmount = post?.amount ?? 0;
        const delta = Number((postAmount - preAmount).toFixed(8));
        if (delta !== 0) {
          tokenChanges.push({
            mint,
            symbol: resolveSolanaTokenSymbol(mint),
            preAmount,
            postAmount,
            delta,
            decimals: post?.decimals ?? pre?.decimals ?? 9,
          });
        }
      }

      const blockTime = sigInfo.blockTime ?? tx.blockTime ?? null;

      analyzedTransactions.push({
        signature: sigInfo.signature,
        slot: sigInfo.slot ?? tx.slot ?? null,
        blockTime,
        timestamp: blockTime ? new Date(blockTime * 1000).toISOString() : null,
        feeSol:
          typeof meta.fee === "number"
            ? Number((meta.fee / LAMPORT_PER_SOL).toFixed(9))
            : null,
        status,
        preBalanceSol,
        postBalanceSol,
        solChange,
        isWin: solChange > 0,
        err: meta.err ?? null,
        tokenChanges,
      });
    }

    const analytics = analyzeWalletTransactions(analyzedTransactions);
    const unrealizedEstimateUsd =
      nativeBalance !== null && solPriceResult.priceUsd !== null
        ? Number((nativeBalance * solPriceResult.priceUsd).toFixed(2))
        : null;

    const profileData: WalletProfileData = {
      address: trimmedAddress,
      chain: "solana",
      nativeSymbol: "SOL",
      nativeBalance,
      nativePriceUsd: solPriceResult.priceUsd,
      unrealizedEstimateUsd,
      priceWarning: solPriceResult.warning,
      personaTag: analytics.personaTag,
      realizedPnl: analytics.realizedPnl,
      netFlow: analytics.netFlow,
      winRate: analytics.winRate,
      consistencyScore: analytics.consistencyScore,
      tradeFrequencyPerDay: analytics.tradeFrequencyPerDay,
      avgHoldingDurationHours: analytics.avgHoldingDurationHours,
      isWindfallDriven: analytics.isWindfallDriven,
      totalTransactions: analyzedTransactions.length,
      winningTransactions: analytics.winningTransactions,
      losingTransactions: analytics.losingTransactions,
      neutralTransactions: analytics.neutralTransactions,
      recentTransactions: analyzedTransactions,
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
