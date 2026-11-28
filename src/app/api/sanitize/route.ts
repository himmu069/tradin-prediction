import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { countQuarantineLogs } from "@/lib/db";
import { sanitizeRecordsBatch } from "@/lib/resilience";

export const dynamic = "force-dynamic";

const SanitizeRequestSchema = z.object({
  records: z.array(z.unknown()).min(1, "records array must contain at least 1 item"),
  schemaType: z.string().optional(),
  source: z.string().optional(),
});

export async function POST(req: NextRequest): Promise<NextResponse> {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      {
        error: "INVALID_JSON",
        message: "Request body must be valid JSON.",
      },
      { status: 400 }
    );
  }

  const normalizedBody = Array.isArray(rawBody)
    ? { records: rawBody }
    : rawBody && typeof rawBody === "object" && "records" in rawBody
    ? rawBody
    : { records: [rawBody] };

  const parsed = SanitizeRequestSchema.safeParse(normalizedBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "INVALID_REQUEST",
        message: parsed.error.issues.map((i) => i.message).join("; "),
      },
      { status: 400 }
    );
  }

  try {
    const result = sanitizeRecordsBatch(parsed.data.records, {
      source: parsed.data.source ?? "Zero-Trust Pipeline Ingestion Gate",
    });
    const totalQuarantined = countQuarantineLogs();

    return NextResponse.json(
      {
        total: result.total,
        accepted: result.accepted,
        quarantined: result.quarantined,
        totalQuarantined,
        acceptedRecords: result.acceptedRecords,
        quarantinedRecords: result.quarantinedRecords,
        timestamp: Date.now(),
      },
      {
        headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
      }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: "DATABASE_WRITE_FAILED",
        message:
          err instanceof Error
            ? `Failed to persist sanitization quarantine logs: ${err.message}`
            : "Failed to persist sanitization quarantine logs.",
      },
      { status: 500 }
    );
  }
}
