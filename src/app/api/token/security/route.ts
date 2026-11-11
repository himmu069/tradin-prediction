import { NextRequest, NextResponse } from 'next/server';

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const chain = url.searchParams.get('chain') ?? '1';
  const address = url.searchParams.get('address') ?? '0xdac17f958d2ee523a2206206994597c13d831ec7';

  // Forward to /api/security/goplus internally
  const redirectUrl = new URL(`/api/security/goplus?chain=${encodeURIComponent(chain)}&address=${encodeURIComponent(address)}`, req.url);
  const response = await fetch(redirectUrl.toString(), {
    headers: {
      Accept: 'application/json',
    },
  });

  const data = await response.json();
  return NextResponse.json(data, { status: response.status });
}
