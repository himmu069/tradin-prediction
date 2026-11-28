"use client";

import { useEffect, useState, useCallback } from "react";

export interface NetworkStatsSnapshot {
  ok: boolean;
  ethereum: {
    status: "online" | "unavailable" | "unconfigured";
    gasGwei: number | null;
    blockNumber: number | null;
    latencyMs: number | null;
    cached?: boolean;
    error?: string;
  };
  solana: {
    status: "online" | "unavailable" | "unconfigured";
    tps: number | null;
    slot: number | null;
    latencyMs: number | null;
    cached?: boolean;
    error?: string;
  };
  cached?: boolean;
  timestamp: string;
  error?: string;
}

const POLL_INTERVAL_MS = 30_000;

interface SingletonState {
  stats: NetworkStatsSnapshot | null;
  loading: boolean;
  error: string | null;
  lastUpdated: number;
}

let sharedState: SingletonState = {
  stats: null,
  loading: true,
  error: null,
  lastUpdated: 0,
};

const subscribers = new Set<() => void>();
let inFlightPromise: Promise<void> | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;

function notifySubscribers() {
  for (const listener of subscribers) {
    listener();
  }
}

async function fetchNetworkStatsShared(forceRefresh = false): Promise<void> {
  if (inFlightPromise && !forceRefresh) {
    return inFlightPromise;
  }

  const run = (async () => {
    try {
      const url = forceRefresh ? "/api/network/stats?refresh=1" : "/api/network/stats";
      const res = await fetch(url, { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as NetworkStatsSnapshot | null;

      if (!data) {
        throw new Error(`Network stats HTTP ${res.status}`);
      }

      sharedState = {
        stats: data,
        loading: false,
        error: !res.ok ? data.error ?? `HTTP ${res.status}` : null,
        lastUpdated: Date.now(),
      };
    } catch (err) {
      sharedState = {
        stats: sharedState.stats,
        loading: false,
        error: err instanceof Error ? err.message : "Network telemetry unavailable",
        lastUpdated: Date.now(),
      };
    } finally {
      inFlightPromise = null;
      notifySubscribers();
    }
  })();

  inFlightPromise = run;
  return run;
}

function ensureTimerStarted() {
  if (typeof window === "undefined" || pollTimer !== null) return;

  pollTimer = setInterval(() => {
    if (typeof document !== "undefined" && document.hidden) return;
    void fetchNetworkStatsShared(false);
  }, POLL_INTERVAL_MS);
}

function stopTimerIfIdle() {
  if (subscribers.size === 0 && pollTimer !== null) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

/**
 * Singleton hook sharing one module-level state, in-flight request lock,
 * and 30-second poll timer across GlobalLiveTicker and Sidebar.
 */
export function useNetworkStats() {
  const [, setVersion] = useState(0);

  useEffect(() => {
    const listener = () => setVersion((v) => v + 1);
    subscribers.add(listener);
    ensureTimerStarted();

    const isStale = Date.now() - sharedState.lastUpdated >= POLL_INTERVAL_MS;
    if (sharedState.lastUpdated === 0 || isStale) {
      void fetchNetworkStatsShared(false);
    }

    return () => {
      subscribers.delete(listener);
      stopTimerIfIdle();
    };
  }, []);

  const refresh = useCallback(() => {
    return fetchNetworkStatsShared(true);
  }, []);

  return {
    stats: sharedState.stats,
    loading: sharedState.loading,
    error: sharedState.error,
    refresh,
  };
}
