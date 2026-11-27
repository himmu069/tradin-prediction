import { NextRequest, NextResponse } from "next/server";
import { getApiMetricsSummary } from "@/lib/db";
import { getRateLimiter, PROVIDER_BUCKETS } from "@/lib/resilience";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const url = new URL(req.url);
  const provider = (url.searchParams.get("provider") ?? "binance").trim();
  const cfg = PROVIDER_BUCKETS[provider] ?? { capacity: 15, refillPerSecond: 5 };
  const rateLimiter = getRateLimiter();
  const snapshot = rateLimiter.inspect(provider, cfg.capacity, cfg.refillPerSecond);
  const metrics = getApiMetricsSummary();

  return NextResponse.json({
    status: snapshot.allowed ? "ok" : "throttled",
    provider,
    algorithm: "Per-Provider Token Bucket + Pacing",
    capacity: snapshot.limit,
    remaining: snapshot.remaining,
    refillRate: `${cfg.refillPerSecond} tokens/sec`,
    resetInMs: snapshot.resetInMs,
    metrics: metrics.byProvider[provider] ?? null,
  });
}
