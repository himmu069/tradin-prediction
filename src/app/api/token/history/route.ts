import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fetchWithResilience, UpstreamError } from "@/lib/resilience";

const SUPPORTED_PAIRS: Record<string, string> = {
  BTC: "BTCUSDT",
  ETH: "ETHUSDT",
  SOL: "SOLUSDT",
  BNB: "BNBUSDT",
};

const BinanceKlinesSchema = z.array(z.tuple([z.number(), z.string(), z.string(), z.string(), z.string(), z.string(), z.number(), z.string()]).rest(z.unknown())).min(1);

export async function GET(req: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(req.url);
  const rawSymbol = (searchParams.get("symbol") ?? "SOL").trim().toUpperCase();
  const pair = SUPPORTED_PAIRS[rawSymbol];

  if (!pair) {
    return NextResponse.json(
      {
        error: "UNSUPPORTED_SYMBOL",
        message: `Unsupported symbol "${rawSymbol}". Supported symbols: ${Object.keys(SUPPORTED_PAIRS).join(", ")}`,
      },
      { status: 400 }
    );
  }

  try {
    const res = await fetchWithResilience({
      provider: "binance",
      url: `https://api.binance.com/api/v3/klines?symbol=${pair}&interval=1h&limit=24`,
      cacheKey: `history:binance:${pair}`,
      ttlMs: 30_000,
      timeoutMs: 6000,
      schema: BinanceKlinesSchema,
      fetchInit: { headers: { Accept: "application/json" } },
    });

    const samples = res.data.map((candle) => ({
      timestamp: Number(candle[0]),
      price: parseFloat(String(candle[4])),
      quoteVolume: parseFloat(String(candle[7])),
    }));

    const validSamples = samples.filter(
      (s) => Number.isFinite(s.price) && s.price > 0
    );

    if (validSamples.length === 0) {
      return NextResponse.json(
        {
          error: "INVALID_UPSTREAM_DATA",
          message: `Binance returned no valid price candles for ${pair}`,
        },
        { status: 502 }
      );
    }

    const prices = validSamples.map((s) => s.price);
    const latestPrice = prices[prices.length - 1]!;
    const firstPrice = prices[0]!;
    const minPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    const change24h = parseFloat(
      (((latestPrice - firstPrice) / firstPrice) * 100).toFixed(2)
    );

    return NextResponse.json({
      symbol: rawSymbol,
      pair,
      source: res.cached
        ? "In-Memory TTL Cache (Binance Klines)"
        : "Binance Spot Klines (1h)",
      cached: res.cached,
      latencyMs: res.latencyMs,
      samples: validSamples,
      prices,
      latestPrice,
      change24h,
      minPrice,
      maxPrice,
      timestamp: Date.now(),
    });
  } catch (err) {
    if (err instanceof UpstreamError) {
      return NextResponse.json(
        {
          error: err.statusCode === 429 ? "RATE_LIMITED" : "UPSTREAM_UNAVAILABLE",
          message: err.message,
          provider: err.provider,
          quarantinedId: err.quarantinedId,
        },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      {
        error: "UPSTREAM_UNAVAILABLE",
        message: err instanceof Error ? err.message : "Failed to fetch token history",
      },
      { status: 502 }
    );
  }
}
