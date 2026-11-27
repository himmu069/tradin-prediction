import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { insertQuarantineLog } from "@/lib/db";

const SanitizerInputSchema = z.object({
  input: z.string(),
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

  const parsed = SanitizerInputSchema.safeParse(body);
  if (!parsed.success) {
    const row = insertQuarantineLog(
      body,
      "Schema validation failed: expected { input: string }"
    );
    return NextResponse.json(
      {
        timestamp: new Date().toISOString(),
        sanitized: false,
        quarantined: true,
        quarantinedId: row.id,
        threatsDetected: ["INVALID_SCHEMA"],
        safeForExecution: false,
      },
      { status: 400 }
    );
  }

  const rawInput = parsed.data.input;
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

  return NextResponse.json({
    timestamp: new Date().toISOString(),
    sanitized: !isSuspicious,
    quarantined: isSuspicious,
    quarantinedId,
    cleanOutput: isSuspicious
      ? rawInput.replace(/[^a-zA-Z0-9_\-\s.,:]/g, "")
      : rawInput,
    threatsDetected,
    safeForExecution: !isSuspicious,
  });
}
