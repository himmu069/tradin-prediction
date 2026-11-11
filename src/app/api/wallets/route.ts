import { NextRequest, NextResponse } from 'next/server';
import { INITIAL_WATCHED_ENTITIES } from '@/utils/constants';
import { WatchedEntity } from '@/types';

let watchedEntities: WatchedEntity[] = [...INITIAL_WATCHED_ENTITIES];

export async function GET() {
  return NextResponse.json({
    count: watchedEntities.length,
    entities: watchedEntities,
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  if (!body.address) {
    return NextResponse.json({ error: 'Missing address' }, { status: 400 });
  }

  const newEntity: WatchedEntity = {
    id: `ent-${Date.now()}`,
    address: body.address,
    label: body.label || 'Custom Whale Entity',
    minThreshold: Number(body.minThreshold) || 50000,
    tokens: body.tokens || ['USDT', 'WETH', 'SOL'],
    eventTypes: body.eventTypes || ['SWAP', 'TRANSFER'],
    createdAt: Date.now(),
  };

  watchedEntities = [newEntity, ...watchedEntities];

  return NextResponse.json({
    status: 'success',
    entity: newEntity,
    totalCount: watchedEntities.length,
  });
}

export async function DELETE(req: NextRequest) {
  const url = new URL(req.url);
  const address = url.searchParams.get('address');

  if (!address) {
    return NextResponse.json({ error: 'Missing address query param' }, { status: 400 });
  }

  watchedEntities = watchedEntities.filter((e) => e.address.toLowerCase() !== address.toLowerCase());

  return NextResponse.json({
    status: 'success',
    deletedAddress: address,
    remainingCount: watchedEntities.length,
  });
}
