import { NextRequest, NextResponse } from 'next/server';
import { INITIAL_SIGNALS, INITIAL_WATCHED_ENTITIES } from '@/utils/constants';

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const type = url.searchParams.get('type') || 'signals';
  const format = url.searchParams.get('format') || 'json';

  const data = type === 'entities' ? INITIAL_WATCHED_ENTITIES : INITIAL_SIGNALS;

  if (format === 'csv') {
    if (type === 'entities') {
      const header = 'id,address,label,minThreshold,tokens,eventTypes,createdAt\n';
      const rows = INITIAL_WATCHED_ENTITIES.map(
        (e) => `"${e.id}","${e.address}","${e.label}",${e.minThreshold},"${e.tokens.join(';')}",` +
          `"${e.eventTypes.join(';')}",${e.createdAt}`
      ).join('\n');
      return new NextResponse(header + rows, {
        headers: {
          'Content-Type': 'text/csv',
          'Content-Disposition': 'attachment; filename="watched_entities.csv"',
        },
      });
    }

    const header = 'id,address,entityLabel,token,amountUsd,tokenAmount,eventType,txHash,timestamp\n';
    const rows = INITIAL_SIGNALS.map(
      (s) => `"${s.id}","${s.address}","${s.entityLabel}","${s.token}",${s.amountUsd},` +
        `"${s.tokenAmount}","${s.eventType}","${s.txHash}",${s.timestamp}`
    ).join('\n');
    return new NextResponse(header + rows, {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': 'attachment; filename="whale_signals.csv"',
      },
    });
  }

  return NextResponse.json(data);
}
