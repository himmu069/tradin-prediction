import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fetchWithResilience, UpstreamError } from "@/lib/resilience";

const SUPPORTED_PAIRS: Record<string, string> = {
  BTC: "BTCUSDT",
  ETH: "ETHUSDT",
  SOL: "SOLUSDT",
  BNB: "BNBUSDT",
};

const BinanceTicker24hrSchema = z.object({
  symbol: z.string(),
  lastPrice: z.string(),
  quoteVolume: z.string(),
  priceChangePercent: z.string(),
  highPrice: z.string(),
  lowPrice: z.string(),
});

const BinanceKlinesSchema = z.array(
  z.tuple([z.number(), z.string(), z.string(), z.string(), z.string()]).rest(z.unknown())
).min(2);

export async function POST(req: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(req.url);
  const symbol = (searchParams.get("symbol") ?? "SOL").trim().toUpperCase();
  const pair = SUPPORTED_PAIRS[symbol];

  if (!pair) {
    return NextResponse.json(
      {
        error: "UNSUPPORTED_SYMBOL",
        message: `Unsupported symbol "${symbol}". Supported symbols: ${Object.keys(SUPPORTED_PAIRS).join(", ")}`,
      },
      { status: 400 }
    );
  }

  try {
    const [tickerRes, klinesRes] = await Promise.all([
      fetchWithResilience({
        provider: "binance",
        url: `https://api.binance.com/api/v3/ticker/24hr?symbol=${pair}`,
        cacheKey: `ticker24:binance:${pair}`,
        ttlMs: 10_000,
        timeoutMs: 5000,
        schema: BinanceTicker24hrSchema,
        fetchInit: { headers: { Accept: "application/json" } },
      }),
      fetchWithResilience({
        provider: "binance",
        url: `https://api.binance.com/api/v3/klines?symbol=${pair}&interval=1h&limit=24`,
        cacheKey: `history:binance:${pair}`,
        ttlMs: 30_000,
        timeoutMs: 5000,
        schema: BinanceKlinesSchema,
        fetchInit: { headers: { Accept: "application/json" } },
      }),
    ]);

    const price = parseFloat(tickerRes.data.lastPrice);
    const highPrice = parseFloat(tickerRes.data.highPrice);
    const lowPrice = parseFloat(tickerRes.data.lowPrice);
    const quoteVolume = parseFloat(tickerRes.data.quoteVolume);

    if (
      !Number.isFinite(price) ||
      price <= 0 ||
      !Number.isFinite(highPrice) ||
      !Number.isFinite(lowPrice) ||
      lowPrice <= 0 ||
      !Number.isFinite(quoteVolume) ||
      quoteVolume <= 0
    ) {
      return NextResponse.json(
        {
          error: "INVALID_UPSTREAM_METRICS",
          message: `Binance returned invalid ticker numbers for ${pair}`,
        },
        { status: 502 }
      );
    }

    const closes = klinesRes.data
      .map((c) => parseFloat(String(c[4])))
      .filter((v) => Number.isFinite(v) && v > 0);

    const mean =
      closes.reduce((acc, v) => acc + v, 0) / Math.max(closes.length, 1);
    const variance =
      closes.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) /
      Math.max(closes.length, 1);
    const stdDev = Math.sqrt(variance);
    const zScore =
      stdDev > 0 ? Number(((price - mean) / stdDev).toFixed(3)) : 0;

    // Derive liquidity proxy strictly from observed 24h Binance quoteVolume
    const liquidity = Math.max(1, Math.round(quoteVolume * 0.15));
    const tradeSize = 150_000;
    const priceImpactPercent = parseFloat(
      ((tradeSize / (liquidity + tradeSize)) * 100).toFixed(4)
    );
    const spread24h = parseFloat(
      (((highPrice - lowPrice) / lowPrice) * 100).toFixed(2)
    );

    const absZ = Math.abs(zScore);
    const isOutlier = absZ > 2.5;
    let anomalyStatus: "NORMAL" | "ELEVATED" | "VOLATILE" = "NORMAL";
    if (isOutlier || spread24h >= 4.5) {
      anomalyStatus = "VOLATILE";
    } else if (absZ >= 1.5 || spread24h >= 2.0) {
      anomalyStatus = "ELEVATED";
    }

    const killSwitchActive = priceImpactPercent > 5.0 || spread24h > 15.0;

    return NextResponse.json({
      symbol,
      pair,
      price,
      liquidity,
      priceImpactPercent,
      spread24h,
      anomalyStatus,
      killSwitchActive,
      source: "Binance Spot REST API",
      cached: tickerRes.cached,
      outlier: {
        isOutlier,
        zScore,
        threshold: 2.5,
        status: anomalyStatus,
      },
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
        message:
          err instanceof Error ? err.message : "Failed to evaluate live volatility",
      },
      { status: 502 }
    );
  }
}
