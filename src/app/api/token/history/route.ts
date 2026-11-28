import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fetchWithResilience, UpstreamError } from "@/lib/resilience";

export const dynamic = "force-dynamic";

const SUPPORTED_PAIRS: Record<string, { symbol: string; pair: string }> = {
  BTC: { symbol: "BTC", pair: "BTCUSDT" },
  ETH: { symbol: "ETH", pair: "ETHUSDT" },
  WETH: { symbol: "ETH", pair: "ETHUSDT" },
  SOL: { symbol: "SOL", pair: "SOLUSDT" },
  WSOL: { symbol: "SOL", pair: "SOLUSDT" },
  BNB: { symbol: "BNB", pair: "BNBUSDT" },
};

const BinanceKlinesSchema = z
  .array(
    z
      .tuple([
        z.number(),
        z.string(),
        z.string(),
        z.string(),
        z.string(),
        z.string(),
        z.number(),
        z.string(),
      ])
      .rest(z.unknown())
  )
  .min(1);

export async function GET(req: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(req.url);
  const rawSymbol = (searchParams.get("symbol") ?? "SOL").trim().toUpperCase();
  const mapped = SUPPORTED_PAIRS[rawSymbol];

  if (!mapped) {
    return NextResponse.json(
      {
        error: "UNSUPPORTED_SYMBOL",
        message: `Unsupported symbol "${rawSymbol}". Supported symbols: BTC, ETH, SOL, BNB`,
      },
      { status: 400 }
    );
  }

  try {
    const res = await fetchWithResilience({
      provider: "binance",
      url: `https://api.binance.com/api/v3/klines?symbol=${mapped.pair}&interval=1h&limit=24`,
      cacheKey: `history:binance:${mapped.pair}`,
      ttlMs: 30_000,
      timeoutMs: 6000,
      schema: BinanceKlinesSchema,
      fetchInit: { headers: { Accept: "application/json" } },
    });

    const candles = res.data
      .map((candle) => {
        const timestamp = Number(candle[0]);
        const open = parseFloat(String(candle[1]));
        const high = parseFloat(String(candle[2]));
        const low = parseFloat(String(candle[3]));
        const close = parseFloat(String(candle[4]));
        const volume = parseFloat(String(candle[5]));
        const quoteVolume = parseFloat(String(candle[7]));
        return { timestamp, open, high, low, close, volume, quoteVolume };
      })
      .filter(
        (c) =>
          Number.isFinite(c.open) &&
          Number.isFinite(c.high) &&
          Number.isFinite(c.low) &&
          Number.isFinite(c.close) &&
          c.close > 0
      );

    if (candles.length === 0) {
      return NextResponse.json(
        {
          error: "INVALID_UPSTREAM_DATA",
          message: `Binance returned no valid price candles for ${mapped.pair}`,
        },
        { status: 502 }
      );
    }

    const samples = candles.map((c) => ({
      timestamp: c.timestamp,
      price: c.close,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
      quoteVolume: c.quoteVolume,
    }));

    const prices = candles.map((c) => c.close);
    const latestPrice = prices[prices.length - 1]!;
    const firstPrice = prices[0]!;
    const minPrice = Math.min(...candles.map((c) => c.low));
    const maxPrice = Math.max(...candles.map((c) => c.high));
    const volume24hQuote = candles.reduce(
      (sum, c) => sum + (Number.isFinite(c.quoteVolume) ? c.quoteVolume : 0),
      0
    );
    const change24h = parseFloat(
      (((latestPrice - firstPrice) / firstPrice) * 100).toFixed(2)
    );

    return NextResponse.json(
      {
        symbol: mapped.symbol,
        pair: mapped.pair,
        interval: "1h",
        source: res.cached
          ? "In-Memory TTL Cache (Binance Klines)"
          : "Binance Spot Klines (1h)",
        cached: res.cached,
        latencyMs: res.latencyMs,
        candles,
        samples,
        prices,
        latestPrice,
        change24h,
        minPrice,
        maxPrice,
        volume24hQuote,
        timestamp: Date.now(),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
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
