import { NextRequest, NextResponse } from 'next/server';

let circuitBreakerState: 'CLOSED' | 'HALF_OPEN' | 'OPEN' = 'CLOSED';
let failureCount = 0;

export async function GET() {
  return NextResponse.json({
    circuitBreaker: {
      state: circuitBreakerState,
      failureThreshold: 5,
      currentFailures: failureCount,
      resetTimeoutMs: 15000,
    },
    volatilityIndex: 32.4,
    status: circuitBreakerState === 'CLOSED' ? 'NORMAL_OPERATION' : 'DEGRADED_FAILSAFE',
    staleCacheFallback: true,
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const scenario = body.scenario ?? 'flash_crash';

  if (scenario === 'flash_crash') {
    circuitBreakerState = 'HALF_OPEN';
    failureCount = 3;
  } else if (scenario === 'trip') {
    circuitBreakerState = 'OPEN';
    failureCount = 5;
  } else {
    circuitBreakerState = 'CLOSED';
    failureCount = 0;
  }

  return NextResponse.json({
    status: 'ok',
    action: `Applied scenario ${scenario}`,
    circuitState: circuitBreakerState,
    servedStale: circuitBreakerState !== 'CLOSED',
    latencyMs: 15,
  });
}

