import { NextRequest, NextResponse } from 'next/server';

export async function GET(req: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(req.url);
  const wallet = searchParams.get('wallet') ?? '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';

  return NextResponse.json({
    configured: true,
    wallet,
    data: [
      { signature: '5KtPn1...a82m', type: 'SWAP', status: 'SANITIZED_VALID', amount: 45000 },
      { signature: '3Lx9bQ...9p11', type: 'TRANSFER', status: 'SANITIZED_VALID', amount: 120000 },
      { signature: '8Vw0cZ...4m90', type: 'BRIDGE', status: 'SANITIZED_VALID', amount: 250000 },
    ],
  });
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  let wallet = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
  try {
    const body = await req.json();
    if (body?.wallet) wallet = body.wallet;
  } catch {
    // fall back to query param if body is not JSON
    const { searchParams } = new URL(req.url);
    wallet = searchParams.get('wallet') ?? wallet;
  }

  return NextResponse.json({
    configured: true,
    wallet,
    data: [
      { signature: '5KtPn1...a82m', type: 'SWAP', status: 'SANITIZED_VALID', amount: 45000 },
      { signature: '3Lx9bQ...9p11', type: 'TRANSFER', status: 'SANITIZED_VALID', amount: 120000 },
      { signature: '8Vw0cZ...4m90', type: 'BRIDGE', status: 'SANITIZED_VALID', amount: 250000 },
    ],
  });
}

