import { NextRequest, NextResponse } from 'next/server';

const MOCK_PRICES: Record<string, { price: number; change24h: number }> = {
  SOL: { price: 83.05, change24h: -4.11 },
  BTC: { price: 73474.0, change24h: -1.59 },
  ETH: { price: 2042.84, change24h: -3.91 },
  USDC: { price: 1.0, change24h: 0.0 },
  USDT: { price: 1.0001, change24h: 0.01 },
  RAY: { price: 2.15, change24h: 3.45 },
  JUP: { price: 0.88, change24h: 1.2 },
};

let callCounter = 0;

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const symbol = (url.searchParams.get('symbol') ?? 'SOL').toUpperCase();
  callCounter++;

  // Simulate rate-limiting if burst traffic exceeds threshold
  const isThrottled = url.searchParams.get('burst') === 'true' && callCounter % 4 === 0;

  if (isThrottled) {
    return NextResponse.json(
      {
        error: 'Too Many Requests',
        status: 429,
        message: 'Rate limit bucket capacity depleted',
        retryAfter: 2,
      },
      {
        status: 429,
        headers: {
          'Retry-After': '2',
          'X-RateLimit-Limit': '100',
          'X-RateLimit-Remaining': '0',
          'X-RateLimit-Reset': '2',
        },
      }
    );
  }

  const asset = MOCK_PRICES[symbol] ?? { price: 100.0, change24h: 0.5 };
  const isCached = callCounter % 3 === 0;

  return NextResponse.json({
    symbol,
    price: asset.price,
    change24h: asset.change24h,
    cached: isCached,
    source: isCached ? 'Redis L2 Cache' : 'Binance Spot API',
    timestamp: Date.now(),
    latencyMs: isCached ? 2 : 18,
    bucketRemaining: Math.max(0, 100 - (callCounter % 50)),
  });
}

