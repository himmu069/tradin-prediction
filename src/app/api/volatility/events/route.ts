import { NextResponse } from 'next/server';

interface VolatilityEvent {
  type: string;
  token: string;
  timestamp: string;
}

let VOLATILITY_EVENTS: VolatilityEvent[] = [
  { type: 'PRICE_SPIKE_DETECTED', token: 'SOL-USDC', timestamp: '2026-11-10T19:42:10Z' },
  { type: 'LIQUIDITY_DRAIN_ALERT', token: 'RAY-SOL', timestamp: '2026-11-10T19:30:15Z' },
  { type: 'ORACLE_DIVERGENCE_WARNED', token: 'JUP-USDC', timestamp: '2026-11-10T18:55:02Z' },
];

export async function GET(): Promise<NextResponse> {
  return NextResponse.json({
    events: VOLATILITY_EVENTS,
  });
}

export async function DELETE(): Promise<NextResponse> {
  VOLATILITY_EVENTS = [];
  return NextResponse.json({
    success: true,
    message: 'Volatility incident audit log purged.',
  });
}

