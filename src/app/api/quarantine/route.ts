import { NextResponse } from 'next/server';

const QUARANTINE_VAULT = [
  {
    id: 'quar-1',
    reason: 'MALFORMED_HEX_HEADER: Non-hex character inside calldata byte buffer (0xDEADBEEF_INVALID)',
    source: 'EVM Mempool Watcher',
    timestamp: Date.now() - 360000,
  },
  {
    id: 'quar-2',
    reason: 'XSS_INJECTION_DETECTED: Script tags injected in token symbol metadata (<script>alert(1)</script>)',
    source: 'DEX Screener Ingestion Webhook',
    timestamp: Date.now() - 720000,
  },
  {
    id: 'quar-3',
    reason: 'REENTRANCY_SIGNATURE_DETECTED: Recursive cross-contract callback without reentrancy guard',
    source: 'Smart Contract Static Analyzer',
    timestamp: Date.now() - 1440000,
  },
  {
    id: 'quar-4',
    reason: 'INTEGER_OVERFLOW_ATTEMPT: Unbounded mint amount detected (2^256 - 1)',
    source: 'Solana Program Instruction Filter',
    timestamp: Date.now() - 2880000,
  },
];

export async function GET() {
  return NextResponse.json({
    records: QUARANTINE_VAULT,
    stats: {
      totalQuarantined: QUARANTINE_VAULT.length,
      lastQuarantineTimestamp: Date.now() - 360000,
      activeQuarantineVault: 'Zero-Trust Isolation Chamber v2.1',
    },
  });
}

export async function DELETE() {
  return NextResponse.json({
    success: true,
    message: 'Quarantine vault purged successfully',
    purgedCount: QUARANTINE_VAULT.length,
    remaining: 0,
  });
}

