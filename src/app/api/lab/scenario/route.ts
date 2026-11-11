import { NextRequest, NextResponse } from 'next/server';

interface ScenarioRequest {
  type?: 'rate_limit' | 'outage';
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  let type = 'rate_limit';
  try {
    const body = (await req.json()) as ScenarioRequest;
    if (body.type) {
      type = body.type;
    }
  } catch {
    // fallback
  }

  if (type === 'rate_limit') {
    return NextResponse.json({
      success: true,
      scenario: 'Chaos 429 Exponential Backoff',
      attempts: [
        {
          attempt: 1,
          callNumber: 1,
          status: 429,
          backoffDelayMs: 200,
          retryAfterSeconds: 1,
          circuitBreakerState: 'CLOSED',
          message: 'Upstream DEX rate-limit threshold exceeded (429 Too Many Requests)',
        },
        {
          attempt: 2,
          callNumber: 2,
          status: 429,
          backoffDelayMs: 400,
          retryAfterSeconds: 2,
          circuitBreakerState: 'CLOSED',
          message: 'Second attempt throttled. Exponential backoff multiplied to 400ms',
        },
        {
          attempt: 3,
          callNumber: 3,
          status: 200,
          backoffDelayMs: 0,
          circuitBreakerState: 'CLOSED',
          servedStale: true,
          message: 'Fallback triggered: Returned cached L2 snapshot while upstream recovers',
        },
      ],
    });
  }

  // type === 'outage'
  return NextResponse.json({
    success: true,
    scenario: 'Chaos Provider Outage & Circuit Tripping',
    attempts: [
      {
        attempt: 1,
        callNumber: 1,
        status: 503,
        circuitStateBefore: 'CLOSED',
        circuitStateAfter: 'CLOSED',
        message: 'Primary RPC node timeout (> 3000ms). Failure count: 1/3',
      },
      {
        attempt: 2,
        callNumber: 2,
        status: 502,
        circuitStateBefore: 'CLOSED',
        circuitStateAfter: 'CLOSED',
        message: 'Secondary RPC Gateway returned Bad Gateway. Failure count: 2/3',
      },
      {
        attempt: 3,
        callNumber: 3,
        status: 503,
        circuitStateBefore: 'CLOSED',
        circuitStateAfter: 'OPEN',
        circuitBreakerState: 'OPEN',
        message: 'Failure threshold reached! Circuit Breaker TRIPPED to OPEN state',
      },
      {
        attempt: 4,
        callNumber: 4,
        status: 200,
        circuitStateBefore: 'OPEN',
        circuitStateAfter: 'HALF_OPEN',
        circuitBreakerState: 'HALF_OPEN',
        servedStale: true,
        message: 'Canary probe passed: Circuit transitioned to HALF_OPEN trial mode',
      },
    ],
  });
}

