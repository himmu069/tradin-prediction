"use client";

import React, { useState, useEffect, useCallback } from "react";
import { CyberMarketTicker } from "./CyberMarketTicker";
import { CyberHeader } from "./CyberHeader";
import { CyberMetricCards } from "./CyberMetricCards";
import { EventTerminal } from "./EventTerminal";
import { Tab1RateLimiting } from "./tabs/Tab1RateLimiting";
import { Tab2Sanitation } from "./tabs/Tab2Sanitation";
import { Tab3Volatility } from "./tabs/Tab3Volatility";
import { Tab4VerificationSuites } from "./tabs/Tab4VerificationSuites";
import { Tab5Usability } from "./tabs/Tab5Usability";
import { TransitionPanel } from "@/components/motion-primitives/transition-panel";

export const TABS = [
  { id: "rate-limiting", label: "API Rate Limiting", icon: "⚡", description: "Token bucket throttles & RPC backoff" },
  { id: "sanitation", label: "Data Sanitation", icon: "🛡️", description: "Zero-trust Zod sanitizer & SQLite quarantine" },
  { id: "volatility", label: "Volatility Handling", icon: "📉", description: "Slippage simulation & emergency kill-switch" },
  { id: "verification", label: "Verification Suites", icon: "🧪", description: "Live health probes & Vitest verification" },
  { id: "usability", label: "Interface Usability", icon: "♿", description: "Responsive previews & WCAG accessibility" },
] as const;

export type TabKey =
  | "rate-limiting"
  | "sanitation"
  | "volatility"
  | "verification"
  | "usability";

export type TabId = TabKey;

export type LegacyTabId = "tab1" | "tab2" | "tab3" | "tab4" | "tab5";

export function mapInitialTab(tab?: string): TabKey {
  if (tab === "tab1" || tab === "rate-limiting") return "rate-limiting";
  if (tab === "tab2" || tab === "sanitation") return "sanitation";
  if (tab === "tab3" || tab === "volatility") return "volatility";
  if (tab === "tab4" || tab === "verification") return "verification";
  if (tab === "tab5" || tab === "usability") return "usability";
  return "rate-limiting";
}

export interface ProviderProbe {
  name: string;
  status: string;
  configured: boolean;
  statusCode: number | null;
  latencyMs: number | null;
  detail?: string;
}

export interface DiagnosticsSummary {
  timestamp?: string;
  uptime?: number;
  health?: { status?: string; environment?: string; uptime?: number };
  sqlite?: { ok: boolean; latencyMs: number; path: string; error?: string };
  healthSummary?: {
    scorePercent?: number;
    passedChecks?: number;
    totalChecks?: number;
    status?: string;
    checks?: {
      backend?: string;
      sqlite?: string;
      cache?: string;
      providers?: string;
    };
  };
  cache?: {
    backend?: string;
    entries?: number;
    hits?: number;
    misses?: number;
    totalRequests?: number;
    hitRatio?: number;
    hitRate?: string;
    avgLatencyMs?: number;
    errorCount?: number;
  };
  quarantine?: {
    quarantinedCount?: number;
    recentQuarantine?: Array<{
      id: number;
      reason: string;
      rawPayload: string;
      createdAt: string;
    }>;
  };
  providers?: {
    alchemyEth?: ProviderProbe;
    alchemySol?: ProviderProbe;
    binance?: ProviderProbe;
    goPlus?: ProviderProbe;
    dexScreener?: ProviderProbe;
  };
}

interface TestingErrorTerminalProps {
  initialTab?: TabKey | LegacyTabId;
  hideHeader?: boolean;
}

export function TestingErrorTerminal({
  initialTab = "rate-limiting",
  hideHeader = false,
}: TestingErrorTerminalProps): React.JSX.Element {
  const apiUrl = typeof window !== "undefined" ? (process.env.NEXT_PUBLIC_API_URL ?? "") : "";
  const [activeTab, setActiveTab] = useState<TabKey>(mapInitialTab(initialTab));
  const [diagnostics, setDiagnostics] = useState<DiagnosticsSummary | null>(null);
  const [diagLoading, setDiagLoading] = useState<boolean>(true);
  const [diagError, setDiagError] = useState<string | null>(null);

  const fetchDiag = useCallback(async (forceRefresh = false): Promise<void> => {
    try {
      const endpoint = forceRefresh
        ? `${apiUrl}/api/diagnostics?refresh=1`
        : `${apiUrl}/api/diagnostics`;
      const res = await fetch(endpoint, { cache: "no-store" });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(errJson?.message ?? `Diagnostics HTTP ${res.status}`);
      }
      const data = (await res.json()) as DiagnosticsSummary;
      setDiagnostics(data);
      setDiagError(null);
    } catch (err) {
      setDiagError(
        err instanceof Error ? err.message : "Failed to load live diagnostics"
      );
    } finally {
      setDiagLoading(false);
    }
  }, [apiUrl]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!active) return;
      await fetchDiag(false);
    };
    const handleRefresh = () => {
      if (active) void fetchDiag(false);
    };
    void load();
    window.addEventListener("chainscope:diagnostics-refresh", handleRefresh);
    const id = setInterval(() => {
      if (active && !(typeof document !== "undefined" && document.hidden)) {
        void fetchDiag(false);
      }
    }, 30000);
    return () => {
      active = false;
      window.removeEventListener("chainscope:diagnostics-refresh", handleRefresh);
      clearInterval(id);
    };
  }, [fetchDiag]);

  return (
    <div
      style={{
        width: "100%",
        minHeight: "100%",
        background: "transparent",
        color: "#101912",
        fontFamily: "inherit",
        display: "flex",
        flexDirection: "column",
        margin: 0,
        padding: 0,
        overflowX: "hidden",
        boxSizing: "border-box",
      }}
    >
      {!hideHeader && (
        <>
          <CyberMarketTicker apiUrl={apiUrl} />
          <CyberHeader
            nodeStatus={
              diagError
                ? "offline"
                : diagnostics?.health?.status ?? (diagLoading ? "loading" : "unknown")
            }
            uptimeSeconds={diagnostics?.health?.uptime ?? diagnostics?.uptime ?? 0}
          />
        </>
      )}

      {diagError && (
        <div
          role="alert"
          style={{
            margin: "16px 24px 0",
            padding: "12px 16px",
            background: "#fee2e2",
            border: "1px solid #ef4444",
            borderRadius: 8,
            color: "#991b1b",
            fontSize: 13,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <span>Diagnostics probe failed: {diagError}</span>
          <button
            type="button"
            onClick={() => {
              setDiagLoading(true);
              void fetchDiag();
            }}
            style={{
              padding: "6px 12px",
              borderRadius: 6,
              background: "#991b1b",
              color: "#ffffff",
              border: "none",
              fontWeight: 700,
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            Retry
          </button>
        </div>
      )}

      <CyberMetricCards
        loading={diagLoading && !diagnostics}
        status={diagnostics?.health?.status}
        uptime={diagnostics?.health?.uptime ?? diagnostics?.uptime}
        environment={diagnostics?.health?.environment}
        healthScore={diagnostics?.healthSummary?.scorePercent}
        passedChecks={diagnostics?.healthSummary?.passedChecks}
        totalChecks={diagnostics?.healthSummary?.totalChecks}
        healthChecks={diagnostics?.healthSummary?.checks}
        cacheBackend={diagnostics?.cache?.backend}
        cacheHits={diagnostics?.cache?.hits}
        cacheMisses={diagnostics?.cache?.misses}
        hitRate={diagnostics?.cache?.hitRate}
        avgLatencyMs={diagnostics?.cache?.avgLatencyMs}
        errorCount={diagnostics?.cache?.errorCount}
        quarantinedCount={diagnostics?.quarantine?.quarantinedCount}
        providers={diagnostics?.providers}
      />

      {/* Tab Navigation Bar */}
      <nav
        aria-label="Testing & Reliability Tabs"
        role="tablist"
        style={{
          background: "#ffffff",
          borderBottom: "1px solid #b2c8cd",
          padding: "10px 24px",
          display: "flex",
          gap: 12,
          overflowX: "auto",
          width: "100%",
          boxSizing: "border-box",
        }}
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              aria-controls={`panel-${tab.id}`}
              aria-selected={isActive}
              tabIndex={0}
              onClick={(): void => setActiveTab(tab.id)}
              onKeyDown={(e): void => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setActiveTab(tab.id);
                }
              }}
              style={{
                minHeight: 46,
                padding: "10px 20px",
                background: isActive ? "#6b9e75" : "#f6f9f6",
                color: isActive ? "#ffffff" : "#101912",
                border: isActive ? "1px solid #6b9e75" : "1px solid #b2c8cd",
                borderRadius: 8,
                fontWeight: 700,
                fontSize: 13,
                cursor: "pointer",
                whiteSpace: "nowrap",
                boxShadow: "none",
                transition: "all 0.15s ease",
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span style={{ fontSize: 16 }}>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Main Tab Workspace */}
      <main
        role="tabpanel"
        id={`panel-${activeTab}`}
        aria-labelledby={`tab-${activeTab}`}
        style={{
          flex: 1,
          padding: "24px",
          width: "100%",
          boxSizing: "border-box",
          background: "transparent",
        }}
      >
        <TransitionPanel
          activeIndex={Math.max(0, TABS.findIndex((t) => t.id === activeTab))}
          transition={{ duration: 0.18, ease: "easeInOut" }}
          variants={{
            enter: { opacity: 0, y: 4 },
            center: { opacity: 1, y: 0 },
            exit: { opacity: 0, y: -4 },
          }}
        >
          <Tab1RateLimiting apiUrl={apiUrl} />
          <Tab2Sanitation apiUrl={apiUrl} />
          <Tab3Volatility apiUrl={apiUrl} />
          <Tab4VerificationSuites
            apiUrl={apiUrl}
            sharedDiagnostics={diagnostics}
            sharedError={diagError}
            sharedLoading={diagLoading}
            onRefreshProbes={() => fetchDiag(true)}
          />
          <Tab5Usability apiUrl={apiUrl} />
        </TransitionPanel>
      </main>

      {/* Live SQLite Event Terminal */}
      <EventTerminal apiUrl={apiUrl} />
    </div>
  );
}

export default TestingErrorTerminal;
