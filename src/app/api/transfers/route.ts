import { NextRequest, NextResponse } from 'next/server';
import { INITIAL_SIGNALS } from '@/utils/constants';

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const minUsd = parseFloat(url.searchParams.get('minUsd') || '0');
  const token = url.searchParams.get('token');

  let filtered = [...INITIAL_SIGNALS];

  if (minUsd > 0) {
    filtered = filtered.filter((s) => s.amountUsd >= minUsd);
  }

  if (token && token !== 'ALL') {
    filtered = filtered.filter((s) => s.token.toUpperCase() === token.toUpperCase());
  }

  return NextResponse.json({
    count: filtered.length,
    signals: filtered,
    timestamp: new Date().toISOString(),
  });
}

