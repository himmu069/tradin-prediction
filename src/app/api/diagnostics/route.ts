import { NextResponse } from "next/server";
import type { DatabaseSync } from "node:sqlite";
import {
  checkDatabaseHealth,
  countQuarantineLogs,
  getApiMetricsSummary,
  getDb,
  getQuarantineLogs,
} from "@/lib/db";
import { getRateLimiter, getResilienceCache, PROVIDER_BUCKETS } from "@/lib/resilience";

export const dynamic = "force-dynamic";

export interface ProbeResult {
  name: string;
  status: "online" | "degraded" | "offline" | "not configured";
  configured: boolean;
  statusCode: number | null;
  latencyMs: number | null;
  detail?: string;
}

const PROBE_TIMEOUT_MS = 2500;
const PROBE_CACHE_TTL_MS = 30_000;

interface ProvidersProbeBundle {
  alchemyEth: ProbeResult;
  alchemySol: ProbeResult;
  binance: ProbeResult;
  goPlus: ProbeResult;
  dexScreener: ProbeResult;
}

interface ProbeCacheState {
  providers: ProvidersProbeBundle;
  fetchedAt: number;
  cachedAtIso: string;
  envSignature: string;
}

declare global {
  var __chainscopeDiagnosticsProbes: ProbeCacheState | undefined;
  var __chainscopeDiagnosticsProbesInFlight: Promise<ProbeCacheState> | undefined;
}

export function clearDiagnosticsProbeCache(): void {
  globalThis.__chainscopeDiagnosticsProbes = undefined;
  globalThis.__chainscopeDiagnosticsProbesInFlight = undefined;
}

async function probeHttpGet(
  name: string,
  url: string,
  fetcher: typeof fetch
): Promise<ProbeResult> {
  const started = performance.now();
  try {
    const res = await fetcher(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      cache: "no-store",
    });
    const latencyMs = Math.max(0, Math.round(performance.now() - started));
    if (res.ok) {
      return {
        name,
        status: "online",
        configured: true,
        statusCode: res.status,
        latencyMs,
      };
    }
    return {
      name,
      status: res.status === 429 ? "degraded" : "offline",
      configured: true,
      statusCode: res.status,
      latencyMs,
      detail: `HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      name,
      status: "offline",
      configured: true,
      statusCode: null,
      latencyMs: Math.max(0, Math.round(performance.now() - started)),
      detail: err instanceof Error ? err.message : "Request failed",
    };
  }
}

async function probeJsonRpc(
  name: string,
  rpcUrl: string | undefined,
  method: string,
  params: unknown[],
  fetcher: typeof fetch
): Promise<ProbeResult> {
  if (!rpcUrl) {
    return {
      name,
      status: "not configured",
      configured: false,
      statusCode: null,
      latencyMs: null,
      detail: "RPC URL / API key not set in environment",
    };
  }

  const started = performance.now();
  try {
    const res = await fetcher(rpcUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      cache: "no-store",
    });
    const latencyMs = Math.max(0, Math.round(performance.now() - started));
    if (!res.ok) {
      return {
        name,
        status: res.status === 429 ? "degraded" : "offline",
        configured: true,
        statusCode: res.status,
        latencyMs,
        detail: `HTTP ${res.status}`,
      };
    }
    const payload = (await res.json().catch(() => null)) as {
      result?: unknown;
      error?: { message?: string };
    } | null;
    if (!payload || payload.error) {
      return {
        name,
        status: "degraded",
        configured: true,
        statusCode: res.status,
        latencyMs,
        detail: payload?.error?.message ?? "Invalid JSON-RPC response",
      };
    }
    return {
      name,
      status: "online",
      configured: true,
      statusCode: res.status,
      latencyMs,
      detail: typeof payload.result === "string" || typeof payload.result === "number"
        ? `result: ${String(payload.result)}`
        : undefined,
    };
  } catch (err) {
    return {
      name,
      status: "offline",
      configured: true,
      statusCode: null,
      latencyMs: Math.max(0, Math.round(performance.now() - started)),
      detail: err instanceof Error ? err.message : "RPC probe failed",
    };
  }
}

function resolveAlchemyEthUrl(): string | undefined {
  if (process.env.ETH_RPC_URL?.trim()) return process.env.ETH_RPC_URL.trim();
  if (process.env.ALCHEMY_API_KEY?.trim()) {
    return `https://eth-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY.trim()}`;
  }
  return undefined;
}

function resolveAlchemySolUrl(): string | undefined {
  if (process.env.SOLANA_RPC_URL?.trim()) return process.env.SOLANA_RPC_URL.trim();
  if (process.env.ALCHEMY_API_KEY?.trim()) {
    return `https://solana-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY.trim()}`;
  }
  return undefined;
}

async function runUpstreamProbes(
  fetcher: typeof fetch,
  ethUrl: string | undefined,
  solUrl: string | undefined
): Promise<ProvidersProbeBundle> {
  const [alchemyEth, alchemySol, binance, goPlus, dexScreener] = await Promise.all([
    probeJsonRpc("Alchemy ETH", ethUrl, "eth_blockNumber", [], fetcher),
    probeJsonRpc("Alchemy SOL", solUrl, "getHealth", [], fetcher),
    probeHttpGet("Binance Spot", "https://api.binance.com/api/v3/ping", fetcher),
    probeHttpGet(
      "GoPlus Security",
      "https://api.gopluslabs.io/api/v1/supported_chains?name=eth",
      fetcher
    ),
    probeHttpGet(
      "DexScreener",
      "https://api.dexscreener.com/latest/dex/tokens/So11111111111111111111111111111111111111112",
      fetcher
    ),
  ]);

  return { alchemyEth, alchemySol, binance, goPlus, dexScreener };
}

export async function collectDiagnostics(options: {
  db?: DatabaseSync;
  fetcher?: typeof fetch;
  forceRefresh?: boolean;
} = {}) {
  const db = options.db ?? getDb();
  const useSharedProbeCache = !options.fetcher;
  const fetcher = options.fetcher ?? globalThis.fetch;

  const dbHealth = checkDatabaseHealth(db);
  const metricsSummary = getApiMetricsSummary(db);
  const quarantineCount = countQuarantineLogs(db);
  const recentQuarantine = getQuarantineLogs(5, db);
  const memCacheStats = getResilienceCache().stats();
  const rateLimiter = getRateLimiter();

  const ethUrl = resolveAlchemyEthUrl();
  const solUrl = resolveAlchemySolUrl();
  const envSignature = `${ethUrl ?? ""}|${solUrl ?? ""}`;

  let providers: ProvidersProbeBundle;
  let probesCached = false;
  let probesCachedAt: string;

  if (!useSharedProbeCache) {
    providers = await runUpstreamProbes(fetcher, ethUrl, solUrl);
    probesCachedAt = new Date().toISOString();
  } else {
    const now = Date.now();
    const cachedSnapshot = globalThis.__chainscopeDiagnosticsProbes;
    const isFresh =
      !options.forceRefresh &&
      cachedSnapshot &&
      cachedSnapshot.envSignature === envSignature &&
      now - cachedSnapshot.fetchedAt < PROBE_CACHE_TTL_MS;

    if (isFresh) {
      providers = cachedSnapshot.providers;
      probesCached = true;
      probesCachedAt = cachedSnapshot.cachedAtIso;
    } else {
      if (!globalThis.__chainscopeDiagnosticsProbesInFlight || options.forceRefresh) {
        globalThis.__chainscopeDiagnosticsProbesInFlight = (async () => {
          const freshProviders = await runUpstreamProbes(fetcher, ethUrl, solUrl);
          const entry: ProbeCacheState = {
            providers: freshProviders,
            fetchedAt: Date.now(),
            cachedAtIso: new Date().toISOString(),
            envSignature,
          };
          globalThis.__chainscopeDiagnosticsProbes = entry;
          return entry;
        })().finally(() => {
          globalThis.__chainscopeDiagnosticsProbesInFlight = undefined;
        });
      }
      const entry = await globalThis.__chainscopeDiagnosticsProbesInFlight;
      providers = entry.providers;
      probesCachedAt = entry.cachedAtIso;
    }
  }

  const configuredProviders = Object.values(providers).filter((p) => p.configured);
  const onlineProviders = configuredProviders.filter((p) => p.status === "online");
  const totalChecks = 1 + configuredProviders.length;
  const passedChecks = (dbHealth.ok ? 1 : 0) + onlineProviders.length;
  const scorePercent =
    totalChecks > 0 ? Math.round((passedChecks / totalChecks) * 100) : 0;

  const overallStatus = !dbHealth.ok
    ? "unhealthy"
    : onlineProviders.length === configuredProviders.length
    ? "healthy"
    : onlineProviders.length > 0
    ? "degraded"
    : "unhealthy";

  const uptime = Math.floor(process.uptime());

  const rateLimits = Object.fromEntries(
    Object.entries(PROVIDER_BUCKETS).map(([provider, cfg]) => [
      provider,
      rateLimiter.inspect(provider, cfg.capacity, cfg.refillPerSecond),
    ])
  );

  return {
    timestamp: new Date().toISOString(),
    uptime,
    health: {
      status: overallStatus,
      environment: process.env.NODE_ENV || "development",
      uptime,
    },
    sqlite: dbHealth,
    healthSummary: {
      scorePercent,
      passedChecks,
      totalChecks,
      status: overallStatus.toUpperCase(),
      checks: {
        backend: "ONLINE",
        sqlite: dbHealth.ok ? "ONLINE" : "OFFLINE",
        cache: "IN_MEMORY_TTL",
        providers: `${onlineProviders.length}/${configuredProviders.length} ONLINE`,
      },
    },
    providers,
    probesCached,
    probesCachedAt,
    cache: {
      backend: "In-Memory TTL Cache + SQLite Metrics",
      entries: memCacheStats.entries,
      hits: metricsSummary.cacheHits,
      misses: metricsSummary.cacheMisses,
      totalRequests: metricsSummary.totalRequests,
      hitRatio: metricsSummary.hitRate,
      hitRate: `${(metricsSummary.hitRate * 100).toFixed(1)}%`,
      avgLatencyMs: metricsSummary.avgLatencyMs,
      errorCount: metricsSummary.errorCount,
      byProvider: metricsSummary.byProvider,
    },
    rateLimits,
    quarantine: {
      quarantinedCount: quarantineCount,
      recentQuarantine: recentQuarantine.map((row) => ({
        id: row.id,
        reason: row.reason,
        rawPayload: row.raw_payload,
        createdAt: row.created_at,
      })),
    },
  };
}

export async function GET(req?: Request): Promise<NextResponse> {
  try {
    let forceRefresh = false;
    if (req?.url) {
      const { searchParams } = new URL(req.url);
      forceRefresh =
        searchParams.get("refresh") === "1" || searchParams.get("refresh") === "true";
    }
    const diagnostics = await collectDiagnostics({ forceRefresh });
    return NextResponse.json(diagnostics, {
      status: 200,
      headers: { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "DIAGNOSTICS_FAILED",
        message:
          err instanceof Error ? err.message : "Failed to collect diagnostics",
      },
      { status: 500 }
    );
  }
}
