import { NextResponse } from "next/server";
import { getApiMetricsSummary } from "@/lib/db";

export async function GET(): Promise<NextResponse> {
  try {
    const summary = getApiMetricsSummary();
    return NextResponse.json({
      totalRequests: summary.totalRequests,
      errorCount: summary.errorCount,
      avgLatencyMs: summary.avgLatencyMs,
      hitRate: summary.hitRate,
      byProvider: summary.byProvider,
      status: summary.errorCount > 0 ? "DEGRADED_OBSERVED" : "NORMAL_OPERATION",
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "DATABASE_ERROR",
        message: err instanceof Error ? err.message : "Failed to load metrics",
      },
      { status: 500 }
    );
  }
}
