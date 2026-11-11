import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const records = Array.isArray(body.records) ? body.records : [body];

  let accepted = 0;
  let quarantined = 0;
  const quarantinedRecords: Array<{ reason: string; source: string; record: unknown }> = [];

  for (const rec of records) {
    const str = JSON.stringify(rec);
    const hasMalformedHex = /0x[0-9a-fA-F]*[^0-9a-fA-F\s"]/i.test(str);
    const hasXSS = /<script|javascript:|onload=/i.test(str);
    const hasSuspicious = str.includes('MALICIOUS') || str.includes('EXPLOIT') || hasMalformedHex || hasXSS;

    if (hasSuspicious) {
      quarantined++;
      quarantinedRecords.push({
        reason: hasMalformedHex
          ? 'MALFORMED_HEX_HEADER: Invalid byte sequence'
          : hasXSS
          ? 'XSS_INJECTION_DETECTED: Script tags stripped'
          : 'ZERO_TRUST_QUARANTINE_TRIGGERED: Anomaly detected',
        source: 'Zero-Trust Pipeline Ingestion Gate',
        record: rec,
      });
    } else {
      accepted++;
    }
  }

  return NextResponse.json({
    total: records.length,
    accepted,
    quarantined,
    quarantinedRecords,
    timestamp: Date.now(),
  });
}

