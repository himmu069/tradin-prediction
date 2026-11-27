import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  fetchWithResilience,
  isValidChainAddress,
  UpstreamError,
} from "@/lib/resilience";

const BinanceTickerSchema = z.object({
  symbol: z.string(),
  lastPrice: z.string(),
  priceChangePercent: z.string(),
  quoteVolume: z.string(),
  highPrice: z.string().optional(),
  lowPrice: z.string().optional(),
});

const DexScreenerPairSchema = z.object({
  chainId: z.string(),
  dexId: z.string(),
  pairAddress: z.string(),
  baseToken: z.object({
    address: z.string(),
    name: z.string().optional(),
    symbol: z.string().optional(),
  }),
  quoteToken: z
    .object({
      address: z.string(),
      name: z.string().optional(),
      symbol: z.string().optional(),
    })
    .optional(),
  priceUsd: z.string().optional(),
  liquidity: z.object({ usd: z.number().optional() }).optional(),
  volume: z.object({ h24: z.number().optional() }).optional(),
  priceChange: z.object({ h24: z.number().optional() }).optional(),
});

const DexScreenerResponseSchema = z.object({
  pairs: z.array(DexScreenerPairSchema).nullable(),
});

const SYMBOL_PAIR_OVERRIDES: Record<string, string> = {
  WETH: "ETHUSDT",
  ETH: "ETHUSDT",
  BTC: "BTCUSDT",
  SOL: "SOLUSDT",
  BNB: "BNBUSDT",
  USDC: "USDCUSDT",
  RAY: "RAYUSDT",
  JUP: "JUPUSDT",
};

const ETH_USDT_ADDRESS = "0xdac17f958d2ee523a2206206994597c13d831ec7";

function errorResponse(err: UpstreamError): NextResponse {
  const headers: Record<string, string> = {};
  if (err.statusCode === 429 && err.retryAfterSeconds !== undefined) {
    headers["Retry-After"] = String(err.retryAfterSeconds);
    headers["X-RateLimit-Remaining"] = "0";
  }
  return NextResponse.json(
    {
      error: err.statusCode === 429 ? "Too Many Requests" : "UPSTREAM_ERROR",
      status: err.statusCode,
      provider: err.provider,
      message: err.message,
      retryAfter: err.retryAfterSeconds,
      quarantinedId: err.quarantinedId,
    },
    { status: err.statusCode, headers }
  );
}

async function fetchDexScreenerTokenPrice(
  address: string,
  bypassCache: boolean
): Promise<NextResponse> {
  if (!isValidChainAddress(address)) {
    return NextResponse.json(
      {
        error: "INVALID_ADDRESS",
        message: "Address must be a valid EVM 0x contract or Solana Base58 mint.",
      },
      { status: 400 }
    );
  }

  try {
    const result = await fetchWithResilience({
      provider: "dexscreener",
      url: `https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(address)}`,
      cacheKey: `price:dexscreener:${address}`,
      ttlMs: 15_000,
      bypassCache,
      schema: DexScreenerResponseSchema,
      fetchInit: { headers: { Accept: "application/json" } },
    });

    const pairs = (result.data.pairs ?? []).filter((p) => {
      const parsedPrice = p.priceUsd ? Number(p.priceUsd) : NaN;
      return Number.isFinite(parsedPrice) && parsedPrice > 0;
    });

    if (pairs.length === 0) {
      return NextResponse.json(
        {
          error: "TOKEN_NOT_FOUND",
          message: `No priced DexScreener pairs found for address ${address}`,
        },
        { status: 404 }
      );
    }

    pairs.sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0));
    const best = pairs[0]!;
    const price = Number(best.priceUsd);
    const liquidityUsd = best.liquidity?.usd ?? 0;
    const volume24hUsd = best.volume?.h24 ?? 0;
    const change24h = best.priceChange?.h24 ?? 0;

    return NextResponse.json(
      {
        symbol: best.baseToken.symbol ?? address.slice(0, 6),
        address,
        chainId: best.chainId,
        dexId: best.dexId,
        pairAddress: best.pairAddress,
        baseToken: best.baseToken,
        quoteToken: best.quoteToken,
        price,
        priceUsd: price,
        change24h,
        liquidity: liquidityUsd,
        liquidityUsd,
        volume24hUsd,
        cached: result.cached,
        cacheTier: result.cacheTier,
        source: result.cached
          ? "In-Memory TTL Cache (DexScreener)"
          : "DexScreener REST API",
        timestamp: Date.now(),
        latencyMs: result.latencyMs,
        apiLatencyMs: result.cached ? undefined : result.latencyMs,
        cacheReadLatencyMs: result.cached ? result.latencyMs : 0,
        bucketRemaining: result.rateLimit?.remaining ?? null,
      },
      {
        status: 200,
        headers: result.rateLimit
          ? {
              "X-RateLimit-Limit": String(result.rateLimit.limit),
              "X-RateLimit-Remaining": String(result.rateLimit.remaining),
            }
          : undefined,
      }
    );
  } catch (err) {
    if (err instanceof UpstreamError) {
      return errorResponse(err);
    }
    return NextResponse.json(
      {
        error: "UPSTREAM_ERROR",
        message: err instanceof Error ? err.message : "Failed to fetch token price",
      },
      { status: 502 }
    );
  }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(req.url);
  const addressParam = searchParams.get("address")?.trim();
  const rawSymbol = (searchParams.get("symbol") ?? "SOL").trim();
  const bypassCache = searchParams.get("fresh") === "1";

  if (addressParam) {
    return fetchDexScreenerTokenPrice(addressParam, bypassCache);
  }

  if (rawSymbol.startsWith("0x") || rawSymbol.length >= 32) {
    return fetchDexScreenerTokenPrice(rawSymbol, bypassCache);
  }

  const symbol = rawSymbol.toUpperCase();
  if (!/^[A-Z0-9]{2,12}$/.test(symbol)) {
    return NextResponse.json(
      {
        error: "INVALID_SYMBOL",
        message: "Provide a valid alphanumeric token symbol or contract/mint address.",
      },
      { status: 400 }
    );
  }

  if (symbol === "USDT") {
    return fetchDexScreenerTokenPrice(ETH_USDT_ADDRESS, bypassCache);
  }

  const pair = SYMBOL_PAIR_OVERRIDES[symbol] ?? `${symbol}USDT`;

  try {
    const result = await fetchWithResilience({
      provider: "binance",
      url: `https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(pair)}`,
      cacheKey: `price:binance:${pair}`,
      ttlMs: 15_000,
      bypassCache,
      schema: BinanceTickerSchema,
      fetchInit: { headers: { Accept: "application/json" } },
    });

    const price = Number(result.data.lastPrice);
    const change24h = Number(result.data.priceChangePercent);
    const quoteVolume = Number(result.data.quoteVolume);

    if (!Number.isFinite(price) || price <= 0) {
      return NextResponse.json(
        {
          error: "INVALID_UPSTREAM_PRICE",
          message: `Binance returned non-positive price for ${pair}`,
        },
        { status: 502 }
      );
    }

    const estimatedLiquidity = Number.isFinite(quoteVolume)
      ? Math.round(quoteVolume * 0.15)
      : 0;

    return NextResponse.json(
      {
        symbol,
        pair,
        price,
        change24h: Number.isFinite(change24h) ? change24h : 0,
        liquidity: estimatedLiquidity,
        volume24hUsd: Number.isFinite(quoteVolume) ? quoteVolume : 0,
        cached: result.cached,
        cacheTier: result.cacheTier,
        source: result.cached
          ? "In-Memory TTL Cache (Binance Spot)"
          : "Binance Spot REST API",
        timestamp: Date.now(),
        latencyMs: result.latencyMs,
        apiLatencyMs: result.cached ? undefined : result.latencyMs,
        cacheReadLatencyMs: result.cached ? result.latencyMs : 0,
        bucketRemaining: result.rateLimit?.remaining ?? null,
      },
      {
        status: 200,
        headers: result.rateLimit
          ? {
              "X-RateLimit-Limit": String(result.rateLimit.limit),
              "X-RateLimit-Remaining": String(result.rateLimit.remaining),
            }
          : undefined,
      }
    );
  } catch (err) {
    if (err instanceof UpstreamError) {
      return errorResponse(err);
    }
    return NextResponse.json(
      {
        error: "UPSTREAM_ERROR",
        message: err instanceof Error ? err.message : "Failed to fetch Binance price",
      },
      { status: 502 }
    );
  }
}
