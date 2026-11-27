import { NextResponse } from "next/server";
import { getRecentApiMetrics, getQuarantineLogs } from "@/lib/db";

export async function GET(): Promise<NextResponse> {
  try {
    const metrics = getRecentApiMetrics(100).filter((m) => m.status_code >= 400);
    const quarantine = getQuarantineLogs(25);

    const events = [
      ...metrics.map((m) => ({
        type: `HTTP_${m.status_code}`,
        token: m.provider.toUpperCase(),
        timestamp: m.created_at,
      })),
      ...quarantine.map((q) => ({
        type: "PAYLOAD_QUARANTINED",
        token: q.reason.slice(0, 64),
        timestamp: q.created_at,
      })),
    ].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    return NextResponse.json({ events });
  } catch (err) {
    return NextResponse.json(
      {
        error: "DATABASE_ERROR",
        message: err instanceof Error ? err.message : "Failed to query volatility events",
      },
      { status: 500 }
    );
  }
}
