import { NextRequest, NextResponse } from 'next/server';

interface ErrorSimulationRequest {
  type?: string;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  let type = 'validation';
  try {
    const body = (await req.json()) as ErrorSimulationRequest;
    if (body.type) {
      type = body.type;
    }
  } catch {
    // default to validation
  }

  const timestamp = new Date().toISOString();

  switch (type) {
    case 'validation':
      return NextResponse.json(
        {
          status: 'error',
          error: 'BAD_REQUEST',
          code: 400,
          type: 'validation',
          message: 'Malformed input: Address failed strict Base58 checksum format verification',
          details: {
            field: 'address',
            provided: '0xInvalidSolanaPublicKeyAddress',
            expected: 'Base58 string between 32 and 44 characters',
          },
          remediation: 'Verify wallet public key using PublicKey.isOnCurve() before dispatching RPC call.',
          timestamp,
        },
        { status: 400 }
      );

    case 'rate_limit':
      return NextResponse.json(
        {
          status: 'error',
          error: 'TOO_MANY_REQUESTS',
          code: 429,
          type: 'rate_limit',
          message: 'RPC burst quota breached: Token bucket exhausted (limit: 20 req/s)',
          details: {
            tier: 'Standard Developer',
            currentRate: 28.4,
            maxRate: 20.0,
            retryAfterMs: 1000,
          },
          headers: {
            'X-RateLimit-Limit': '20',
            'X-RateLimit-Remaining': '0',
            'X-RateLimit-Reset': '1000',
          },
          remediation: 'Back off exponential burst queries or upgrade to Tier-2 Dedicated RPC node.',
          timestamp,
        },
        { status: 429 }
      );

    case 'provider':
      return NextResponse.json(
        {
          status: 'error',
          error: 'UPSTREAM_PROVIDER_DEGRADATION',
          code: 502,
          type: 'provider',
          message: 'GoPlus Security API latency threshold exceeded (> 2500ms)',
          details: {
            target: 'https://api.gopluslabs.io/api/v1/token_security',
            latencyMs: 3120,
            circuitState: 'HALF_OPEN',
          },
          remediation: 'Provider fallback invoked: Falling back to local heuristic token safety model.',
          timestamp,
        },
        { status: 502 }
      );

    case 'circuit_open':
      return NextResponse.json(
        {
          status: 'error',
          error: 'CIRCUIT_BREAKER_TRIPPED',
          code: 503,
          type: 'circuit_open',
          message: 'Emergency circuit breaker active: RPC calls halted to prevent cascading failure',
          details: {
            consecutiveFailures: 5,
            errorThresholdPct: 50,
            cooldownRemainingSec: 24,
          },
          remediation: 'Circuit will automatically enter HALF_OPEN test phase once probe ping succeeds.',
          timestamp,
        },
        { status: 503 }
      );

    case 'not_found':
      return NextResponse.json(
        {
          status: 'error',
          error: 'RESOURCE_NOT_FOUND',
          code: 404,
          type: 'not_found',
          message: 'Requested token metadata or transaction hash not found on Solana Mainnet-Beta',
          details: {
            lookup: 'TokenAccount/UnindexedMint',
            slot: 298410291,
          },
          remediation: 'Ensure the token mint address is deployed and has had at least 1 confirmation slot.',
          timestamp,
        },
        { status: 404 }
      );

    default:
      return NextResponse.json(
        {
          status: 'error',
          error: 'INTERNAL_ERROR',
          code: 500,
          type: 'unknown',
          message: `Unknown simulated error condition: ${type}`,
          timestamp,
        },
        { status: 500 }
      );
  }
}

