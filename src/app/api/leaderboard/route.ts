import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fetchWithResilience, UpstreamError } from "@/lib/resilience";
import type { LeaderboardEntry } from "@/types/wallet-profiler";

export const CURATED_SOLANA_TOKENS = [
  { symbol: "WSOL", name: "Wrapped SOL", address: "So11111111111111111111111111111111111111112" },
  { symbol: "JUP", name: "Jupiter", address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" },
  { symbol: "RAY", name: "Raydium", address: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R" },
  { symbol: "BONK", name: "Bonk", address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" },
  { symbol: "WIF", name: "dogwifhat", address: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm" },
  { symbol: "PYTH", name: "Pyth Network", address: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3" },
] as const;

export const CURATED_ETHEREUM_TOKENS = [
  { symbol: "WETH", name: "Wrapped Ether", address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2" },
  { symbol: "WBTC", name: "Wrapped Bitcoin", address: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599" },
  { symbol: "UNI", name: "Uniswap", address: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984" },
  { symbol: "LINK", name: "Chainlink", address: "0x514910771AF9Ca656af840dff83E8264EcF986CA" },
  { symbol: "AAVE", name: "Aave", address: "0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9" },
  { symbol: "PEPE", name: "Pepe", address: "0x6982508145454Ce325dDbE47a25d4ec3d2311933" },
] as const;

const DexPairSchema = z.object({
  chainId: z.string(),
  dexId: z.string(),
  url: z.string().optional(),
  pairAddress: z.string(),
  baseToken: z.object({
    address: z.string(),
    name: z.string().optional(),
    symbol: z.string().optional(),
  }),
  priceUsd: z.string().optional(),
  volume: z
    .object({
      h24: z.number().optional(),
      h6: z.number().optional(),
      h1: z.number().optional(),
      m5: z.number().optional(),
    })
    .optional(),
  liquidity: z
    .object({
      usd: z.number().optional(),
    })
    .optional(),
  priceChange: z
    .object({
      h24: z.number().optional(),
    })
    .optional(),
  txns: z
    .object({
      h24: z
        .object({
          buys: z.number().optional(),
          sells: z.number().optional(),
        })
        .optional(),
    })
    .optional(),
});

const DexTokensV1ResponseSchema = z.array(DexPairSchema);
type DexPair = z.infer<typeof DexPairSchema>;

async function fetchChainPairs(
  chain: "solana" | "ethereum",
  tokens: ReadonlyArray<{ symbol: string; name: string; address: string }>
): Promise<LeaderboardEntry[]> {
  const addressList = tokens.map((t) => t.address).join(",");
  const url = `https://api.dexscreener.com/tokens/v1/${chain}/${addressList}`;

  const res = await fetchWithResilience({
    provider: "dexscreener",
    url,
    cacheKey: `leaderboard:dexscreener:${chain}`,
    ttlMs: 30_000,
    timeoutMs: 8000,
    maxRetries: 2,
    schema: DexTokensV1ResponseSchema,
    fetchInit: { headers: { Accept: "application/json" } },
  });

  const curatedLookup = new Map(
    tokens.map((t) => [
      chain === "ethereum" ? t.address.toLowerCase() : t.address,
      t,
    ])
  );

  // Deduplicate: keep the single highest-24h-volume liquid pool per curated token
  const bestPairByToken = new Map<string, { pair: DexPair; meta: { symbol: string; name: string; address: string } }>();

  for (const pair of res.data) {
    const liquidityUsd = pair.liquidity?.usd ?? 0;
    const priceUsd = pair.priceUsd ? Number(pair.priceUsd) : NaN;
    const volume24h = pair.volume?.h24 ?? 0;

    if (liquidityUsd <= 0 || !Number.isFinite(priceUsd) || priceUsd <= 0) {
      continue;
    }

    const baseKey =
      chain === "ethereum"
        ? pair.baseToken.address.toLowerCase()
        : pair.baseToken.address;
    const meta = curatedLookup.get(baseKey);
    if (!meta) continue;

    const existing = bestPairByToken.get(baseKey);
    if (!existing) {
      bestPairByToken.set(baseKey, { pair, meta });
      continue;
    }

    const existingVol = existing.pair.volume?.h24 ?? 0;
    const existingLiq = existing.pair.liquidity?.usd ?? 0;
    if (volume24h > existingVol || (volume24h === existingVol && liquidityUsd > existingLiq)) {
      bestPairByToken.set(baseKey, { pair, meta });
    }
  }

  return Array.from(bestPairByToken.values()).map(({ pair, meta }) => {
    const buys = pair.txns?.h24?.buys ?? 0;
    const sells = pair.txns?.h24?.sells ?? 0;
    return {
      rank: 0,
      chain,
      symbol: pair.baseToken.symbol ?? meta.symbol,
      name: pair.baseToken.name ?? meta.name,
      tokenAddress: meta.address,
      pairAddress: pair.pairAddress,
      dexId: pair.dexId,
      priceUsd: Number(pair.priceUsd),
      volume24hUsd: pair.volume?.h24 ?? 0,
      volume6hUsd: pair.volume?.h6 ?? 0,
      volume1hUsd: pair.volume?.h1 ?? 0,
      volume5mUsd: pair.volume?.m5 ?? 0,
      liquidityUsd: pair.liquidity?.usd ?? 0,
      priceChange24h: pair.priceChange?.h24 ?? 0,
      txCount24h: buys + sells,
      buys24h: buys,
      sells24h: sells,
      volumeSharePct: 0,
      dexUrl:
        pair.url ??
        `https://dexscreener.com/${chain}/${encodeURIComponent(pair.pairAddress)}`,
    };
  });
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(req.url);
  const chainParam = (searchParams.get("chain") ?? "all").trim().toLowerCase();

  if (chainParam !== "all" && chainParam !== "solana" && chainParam !== "ethereum") {
    return NextResponse.json(
      {
        ok: false,
        error: `Unsupported chain "${chainParam}". Use "all", "solana", or "ethereum".`,
        statusCode: 400,
      },
      { status: 400 }
    );
  }

  try {
    const tasks: Array<Promise<LeaderboardEntry[]>> = [];
    if (chainParam === "all" || chainParam === "solana") {
      tasks.push(fetchChainPairs("solana", CURATED_SOLANA_TOKENS));
    }
    if (chainParam === "all" || chainParam === "ethereum") {
      tasks.push(fetchChainPairs("ethereum", CURATED_ETHEREUM_TOKENS));
    }

    const settled = await Promise.all(tasks);
    const merged = settled
      .flat()
      .sort((a, b) => b.volume24hUsd - a.volume24hUsd);

    const totalVolume24hUsd = merged.reduce((sum, r) => sum + r.volume24hUsd, 0);

    const entries: LeaderboardEntry[] = merged.map((entry, idx) => ({
      ...entry,
      rank: idx + 1,
      volumeSharePct:
        totalVolume24hUsd > 0
          ? Number(((entry.volume24hUsd / totalVolume24hUsd) * 100).toFixed(2))
          : 0,
    }));

    return NextResponse.json({
      ok: true,
      chain: chainParam,
      source: "DexScreener Live Pair API",
      totalVolume24hUsd,
      count: entries.length,
      entries,
      timestamp: Date.now(),
    });
  } catch (err) {
    if (err instanceof UpstreamError) {
      const headers: Record<string, string> = {};
      if (err.statusCode === 429 && err.retryAfterSeconds) {
        headers["Retry-After"] = String(err.retryAfterSeconds);
      }
      return NextResponse.json(
        {
          ok: false,
          error: err.message,
          provider: "dexscreener",
          statusCode: err.statusCode,
        },
        { status: err.statusCode, headers }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Failed to load DexScreener leaderboard data.",
        provider: "dexscreener",
        statusCode: 502,
      },
      { status: 502 }
    );
  }
}
