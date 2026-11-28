import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { countQuarantineLogs, insertQuarantineLog } from "@/lib/db";
import { sanitizeRecordsBatch } from "@/lib/resilience";

export const dynamic = "force-dynamic";

const SanitizerInputSchema = z.object({
  input: z.string(),
});

const SanitizerBatchSchema = z.object({
  records: z.array(z.unknown()).min(1),
  source: z.string().optional(),
});

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON" },
      { status: 400 }
    );
  }

  try {
    // Support structured records arrays directly or via JSON string inside `input`
    const normalizedBatchCandidate = Array.isArray(body)
      ? { records: body }
      : body;
    const batchParsed = SanitizerBatchSchema.safeParse(normalizedBatchCandidate);
    if (batchParsed.success) {
      const result = sanitizeRecordsBatch(batchParsed.data.records, {
        source: batchParsed.data.source ?? "Zero-Trust Sanitizer API",
      });
      return NextResponse.json(
        {
          timestamp: new Date().toISOString(),
          sanitized: result.quarantined === 0,
          quarantined: result.quarantined > 0,
          total: result.total,
          accepted: result.accepted,
          quarantinedCount: result.quarantined,
          quarantinedRecords: result.quarantinedRecords,
          totalQuarantined: countQuarantineLogs(),
          safeForExecution: result.quarantined === 0,
        },
        { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
      );
    }

    const parsed = SanitizerInputSchema.safeParse(body);
    if (!parsed.success) {
      const row = insertQuarantineLog(
        body,
        "Schema validation failed: expected { input: string } or { records: unknown[] }"
      );
      return NextResponse.json(
        {
          timestamp: new Date().toISOString(),
          sanitized: false,
          quarantined: true,
          quarantinedId: row.id,
          totalQuarantined: countQuarantineLogs(),
          threatsDetected: ["INVALID_SCHEMA"],
          safeForExecution: false,
        },
        { status: 400 }
      );
    }

    const rawInput = parsed.data.input;
    const trimmed = rawInput.trim();
    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
      try {
        const parsedJson = JSON.parse(trimmed) as unknown;
        const records = Array.isArray(parsedJson) ? parsedJson : [parsedJson];
        const result = sanitizeRecordsBatch(records, {
          source: "Zero-Trust Sanitizer JSON Input",
        });
        return NextResponse.json(
          {
            timestamp: new Date().toISOString(),
            sanitized: result.quarantined === 0,
            quarantined: result.quarantined > 0,
            total: result.total,
            accepted: result.accepted,
            quarantinedCount: result.quarantined,
            quarantinedId: result.quarantinedRecords[0]?.id,
            quarantinedRecords: result.quarantinedRecords,
            totalQuarantined: countQuarantineLogs(),
            threatsDetected: result.quarantinedRecords.map((r) => r.reason),
            safeForExecution: result.quarantined === 0,
          },
          { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
        );
      } catch {
        // Fall through to string-level threat checks for non-JSON text
      }
    }

    const threatsDetected: string[] = [];

    if (/0x[0-9a-fA-F]*[^0-9a-fA-F\s"'\],}:]/i.test(rawInput)) {
      threatsDetected.push("MALFORMED_HEX_HEADER");
    }
    if (/<script|javascript:|onload=|onerror=/i.test(rawInput)) {
      threatsDetected.push("XSS_INJECTION_DETECTED");
    }
    if (/\b(MALICIOUS|EXPLOIT)\b/i.test(rawInput)) {
      threatsDetected.push("SUSPICIOUS_KEYWORD_DETECTED");
    }

    const isSuspicious = threatsDetected.length > 0;
    let quarantinedId: number | undefined;
    if (isSuspicious) {
      const row = insertQuarantineLog(
        { input: rawInput },
        `Text sanitizer blocked payload: ${threatsDetected.join(", ")}`
      );
      quarantinedId = row.id;
    }

    return NextResponse.json(
      {
        timestamp: new Date().toISOString(),
        sanitized: !isSuspicious,
        quarantined: isSuspicious,
        quarantinedId,
        totalQuarantined: countQuarantineLogs(),
        cleanOutput: isSuspicious
          ? rawInput.replace(/[^a-zA-Z0-9_\-\s.,:]/g, "")
          : rawInput,
        threatsDetected,
        safeForExecution: !isSuspicious,
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: "DATABASE_WRITE_FAILED",
        message:
          err instanceof Error
            ? `Failed to persist sanitizer quarantine log: ${err.message}`
            : "Failed to persist sanitizer quarantine log.",
      },
      { status: 500 }
    );
  }
}
