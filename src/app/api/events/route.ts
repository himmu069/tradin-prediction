import { NextRequest, NextResponse } from "next/server";
import {
  getAlertEvents,
  getQuarantineLogs,
  getRecentApiMetrics,
} from "@/lib/db";

export const dynamic = "force-dynamic";

export interface RadarEvent {
  id: string;
  timestamp: string;
  category: "PRICE" | "VOLATILITY" | "SANIT" | "ALERT";
  level: "INFO" | "WARN" | "CRITICAL" | "SUCCESS";
  source: string;
  message: string;
  metadata?: Record<string, unknown>;
  type?: string;
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const { searchParams } = new URL(req.url);
    const categoryParam = (
      searchParams.get("category") ??
      searchParams.get("filter") ??
      "ALL"
    ).toUpperCase();
    const limitParam = parseInt(searchParams.get("limit") ?? "100", 10);
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 200) : 100;

    const [metrics, quarantineRows, alerts] = [
      getRecentApiMetrics(limit),
      getQuarantineLogs(limit),
      getAlertEvents({ limit }),
    ];

    const events: RadarEvent[] = [
      ...metrics.map((m) => {
        const isError = m.status_code >= 400;
        const level: RadarEvent["level"] =
          m.status_code >= 500
            ? "CRITICAL"
            : isError
            ? "WARN"
            : m.cache_hit
            ? "SUCCESS"
            : "INFO";
        return {
          id: `metric-${m.id}`,
          timestamp: m.created_at,
          category: (isError ? "VOLATILITY" : "PRICE") as RadarEvent["category"],
          level,
          source: m.provider,
          message: m.cache_hit
            ? `L1 Cache hit for ${m.provider} (${m.status_code}) in ${m.latency_ms}ms.`
            : `Upstream ${m.provider} responded HTTP ${m.status_code} in ${m.latency_ms}ms.`,
          metadata: {
            statusCode: m.status_code,
            latencyMs: m.latency_ms,
            cacheHit: Boolean(m.cache_hit),
          },
          type: isError ? "VOLATILITY" : "PRICE",
        };
      }),
      ...quarantineRows.map((q) => ({
        id: `quar-${q.id}`,
        timestamp: q.created_at,
        category: "SANIT" as const,
        level: "WARN" as const,
        source: "SQLite Quarantine",
        message: q.reason,
        metadata: { quarantineId: q.id },
        type: "SANIT",
      })),
      ...alerts.map((a) => ({
        id: `alert-${a.id}`,
        timestamp: a.timestamp,
        category: "ALERT" as const,
        level: "INFO" as const,
        source: a.chain ?? "Watchlist",
        message: `${a.event_type ?? "TRANSFER"} ${a.token_symbol ?? ""} (${a.amount_usd != null ? `$${a.amount_usd.toLocaleString()}` : "N/A"})`,
        metadata: { txHash: a.tx_hash, wallet: a.wallet_address },
        type: "ALERT",
      })),
    ];

    events.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    const filtered =
      categoryParam === "ALL"
        ? events
        : events.filter(
            (e) =>
              e.category === categoryParam ||
              (e.type && e.type.toUpperCase() === categoryParam)
          );

    return NextResponse.json(
      {
        success: true,
        totalCount: filtered.length,
        events: filtered.slice(0, limit),
        timestamp: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" } }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: "EVENTS_QUERY_FAILED",
        message: err instanceof Error ? err.message : "Failed to load SQLite events",
      },
      { status: 500 }
    );
  }
}
