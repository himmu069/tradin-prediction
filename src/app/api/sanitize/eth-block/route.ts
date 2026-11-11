import { NextResponse } from 'next/server';

export async function POST(): Promise<NextResponse> {
  const blockNum = 21148920 + Math.floor(Math.random() * 50);
  return NextResponse.json({
    blockNumber: blockNum.toString(),
    blockHash: '0x' + Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join(''),
    total: 184,
    accepted: 182,
    quarantined: 2,
    quarantinedRecords: [
      { reason: 'EIP-2930 Malformed AccessList data', source: 'tx_0x4b8e3f92a10c7104b92c478a8760fae2' },
      { reason: 'Zero-value gasPrice with non-zero gasLimit spoofing attempt', source: 'tx_0x91d3c01198e3b7c89f55e0034a71bf52' },
    ],
  });
}

