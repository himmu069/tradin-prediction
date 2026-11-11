import { NextRequest, NextResponse } from 'next/server';

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const simulateBurst = url.searchParams.get('burst') === 'true';

  if (simulateBurst) {
    return NextResponse.json(
      {
        error: 'Too Many Requests',
        status: 429,
        retryAfter: 2,
        bucketState: 'depleted',
        capacity: 100,
        remaining: 0,
        resetInMs: 1850,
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

  return NextResponse.json({
    status: 'ok',
    algorithm: 'Token Bucket + Leaky Bucket Hybrid',
    capacity: 100,
    remaining: 87,
    refillRate: '20 tokens/sec',
    currentRPS: 12.4,
    latencyMs: 18,
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const count = body.count ?? 10;

  const results = [];
  for (let i = 1; i <= Math.min(count, 50); i++) {
    const isLimited = i > 30;
    results.push({
      callNumber: i,
      status: isLimited ? 429 : 200,
      latencyMs: Math.floor(Math.random() * 20) + 10,
      retryAfterSeconds: isLimited ? 2 : 0,
      circuitBreakerState: 'CLOSED',
    });
  }

  return NextResponse.json({
    totalCalls: count,
    passed: results.filter((r) => r.status === 200).length,
    rateLimited: results.filter((r) => r.status === 429).length,
    results,
  });
}

