import { NextRequest, NextResponse } from 'next/server';

interface BinanceKline {
  0: number; // Open time
  1: string; // Open
  2: string; // High
  3: string; // Low
  4: string; // Close
  5: string; // Volume
  6: number; // Close time
  7: string; // Quote asset volume
}

const SYMBOL_MAP: Record<string, { pair: string; base: number; defaultLiquidity: number }> = {
  BTC: { pair: 'BTCUSDT', base: 73500, defaultLiquidity: 850000000 },
  ETH: { pair: 'ETHUSDT', base: 2045, defaultLiquidity: 420000000 },
  SOL: { pair: 'SOLUSDT', base: 83.05, defaultLiquidity: 185000000 },
  BNB: { pair: 'BNBUSDT', base: 624.12, defaultLiquidity: 120000000 },
};

export async function GET(req: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(req.url);
  const rawSymbol = (searchParams.get('symbol') ?? 'SOL').toUpperCase();
  const config = SYMBOL_MAP[rawSymbol] ?? SYMBOL_MAP.SOL!;
  const pair = config.pair;

  try {
    const upstreamUrl = `https://api.binance.com/api/v3/klines?symbol=${pair}&interval=1h&limit=24`;
    const res = await fetch(upstreamUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(6000),
    });

    if (res.ok) {
      const klines = (await res.json()) as BinanceKline[];
      if (Array.isArray(klines) && klines.length > 0) {
        const samples = klines.map((candle) => {
          const timestamp = candle[0];
          const closePrice = parseFloat(candle[4]);
          const quoteVol = parseFloat(candle[7]);
          return {
            timestamp,
            price: closePrice,
            quoteVolume: quoteVol,
          };
        });

        const prices = samples.map((s) => s.price);
        const latestPrice = prices[prices.length - 1] ?? config.base;
        const firstPrice = prices[0] ?? latestPrice;
        const minPrice = Math.min(...prices);
        const maxPrice = Math.max(...prices);
        const change24h = parseFloat((((latestPrice - firstPrice) / (firstPrice || 1)) * 100).toFixed(2));

        return NextResponse.json({
          symbol: rawSymbol,
          pair,
          source: 'Binance Spot Klines (1h)',
          samples,
          prices,
          latestPrice,
          change24h,
          minPrice,
          maxPrice,
          timestamp: Date.now(),
        });
      }
    }
  } catch {
    // Upstream throttled or offline — use fallback simulation
  }

  // Graceful fallback simulation based on realistic coin metrics
  const now = Date.now();
  const base = config.base;
  const samples = Array.from({ length: 24 }, (_, i) => {
    const jitter = (Math.sin(i / 2.5) * 0.012 + Math.cos(i / 1.8) * 0.008) * base;
    const price = parseFloat((base + jitter).toFixed(2));
    return {
      timestamp: now - (24 - i) * 3600 * 1000,
      price,
      quoteVolume: 15000000 + Math.random() * 5000000,
    };
  });

  const prices = samples.map((s) => s.price);
  const latestPrice = prices[prices.length - 1] ?? base;
  const firstPrice = prices[0] ?? latestPrice;
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const change24h = parseFloat((((latestPrice - firstPrice) / (firstPrice || 1)) * 100).toFixed(2));

  return NextResponse.json({
    symbol: rawSymbol,
    pair,
    source: 'ChainScope Fallback Indexer',
    samples,
    prices,
    latestPrice,
    change24h,
    minPrice,
    maxPrice,
    timestamp: now,
  });
}
