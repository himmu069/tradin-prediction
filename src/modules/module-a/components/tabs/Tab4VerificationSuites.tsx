import React, { useState, useEffect, useCallback } from "react";
import { Btn } from "../Btn";
import { HonestBadge } from "../HonestBadge";
import { cyberCard, cyberTitle } from "../cyberStyles";
import type { DiagnosticsSummary } from "../TestingErrorTerminal";

export interface Tab4Props {
  apiUrl: string;
  sharedDiagnostics?: DiagnosticsSummary | null;
  sharedLoading?: boolean;
  sharedError?: string | null;
  onRefreshProbes?: () => Promise<void>;
}

const VERIFICATION_COMMANDS = [
  { label: "Run Vitest Unit & Handler Suite", cmd: "npm test" },
  { label: "Run Vitest with Coverage Report", cmd: "npx vitest run --coverage" },
  { label: "Run Production Next.js Build & Type Check", cmd: "npm run build" },
  { label: "Run ESLint Static Verification", cmd: "npm run lint" },
];

export function Tab4VerificationSuites({
  apiUrl,
  sharedDiagnostics,
  sharedLoading,
  sharedError,
  onRefreshProbes,
}: Tab4Props): React.JSX.Element {
  const isControlled = sharedDiagnostics !== undefined;
  const [localDiag, setLocalDiag] = useState<DiagnosticsSummary | null>(null);
  const [localLoading, setLocalLoading] = useState<boolean>(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const runLiveHealthChecks = useCallback(async (forceRefresh = true): Promise<void> => {
    if (onRefreshProbes) {
      setLocalLoading(true);
      try {
        await onRefreshProbes();
      } finally {
        setLocalLoading(false);
      }
      return;
    }

    setLocalLoading(true);
    setLocalError(null);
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
      setLocalDiag(data);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Failed to run live health probes");
    } finally {
      setLocalLoading(false);
    }
  }, [apiUrl, onRefreshProbes]);

  useEffect(() => {
    if (!isControlled) {
      void runLiveHealthChecks(false);
    }
  }, [isControlled, runLiveHealthChecks]);

  const diag = isControlled ? sharedDiagnostics : localDiag;
  const loading = localLoading || Boolean(sharedLoading && !diag);
  const error = sharedError ?? localError;

  const handleCopy = async (cmd: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      setTimeout(() => setCopiedCmd(null), 2000);
    } catch {
      // Clipboard API unavailable in non-HTTPS contexts
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <section style={cyberCard}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
          <div style={cyberTitle}>LIVE SQLITE &amp; UPSTREAM HEALTH CHECKS</div>
          <HonestBadge type="LIVE" source="/api/diagnostics" timestamp={diag?.timestamp} />
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 14, flexWrap: "wrap" }}>
          <Btn onClick={() => void runLiveHealthChecks(true)} loading={loading} label="Run Live Health Probes" />
          {diag?.healthSummary && (
            <span style={{ fontSize: 12, fontWeight: 700, color: "#101912" }}>
              Score: {diag.healthSummary.scorePercent}% ({diag.healthSummary.passedChecks}/
              {diag.healthSummary.totalChecks} checks passing)
            </span>
          )}
        </div>

        {error && (
          <div role="alert" style={{ padding: "10px 12px", borderRadius: 8, background: "#fee2e2", border: "1px solid #ef4444", color: "#991b1b", fontSize: 13, marginBottom: 12, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{error}</span>
            <Btn onClick={() => void runLiveHealthChecks(true)} label="Retry" variant="secondary" />
          </div>
        )}

        {diag && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={checkItem}>
              <span style={{ color: diag.sqlite?.ok ? "#6b9e75" : "#b91c1c", fontWeight: 800 }}>
                {diag.sqlite?.ok ? "✓" : "✕"}
              </span>
              <span style={{ color: "#101912", fontSize: 12, fontWeight: 700 }}>
                SQLite Database (node:sqlite)
              </span>
              <span style={{ color: "#8aa2b2", fontSize: 11 }}>
                {diag.sqlite?.path ?? "./data/chainscope.db"}
              </span>
              <span style={{ color: "#101912", fontSize: 11, marginLeft: "auto", fontFamily: "monospace" }}>
                {diag.sqlite?.ok ? `ONLINE (${diag.sqlite.latencyMs}ms)` : diag.sqlite?.error ?? "OFFLINE"}
              </span>
            </div>

            {diag.providers && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 8 }}>
                {Object.entries(diag.providers).map(([key, p]) => {
                  const isOnline = p.status === "online";
                  return (
                    <div key={key} style={checkItem}>
                      <span
                        style={{
                          color: !p.configured
                            ? "#8aa2b2"
                            : isOnline
                            ? "#6b9e75"
                            : "#b91c1c",
                          fontWeight: 800,
                        }}
                      >
                        {!p.configured ? "•" : isOnline ? "✓" : "✕"}
                      </span>
                      <span style={{ color: "#101912", fontSize: 12, fontWeight: 600 }}>
                        {p.name}
                      </span>
                      <span style={{ color: "#8aa2b2", fontSize: 11, marginLeft: "auto", fontFamily: "monospace" }}>
                        {!p.configured
                          ? "not configured"
                          : p.latencyMs !== null
                          ? `${p.status} (${p.latencyMs}ms)`
                          : p.status}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {diag.cache && (
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <div style={statBox}>
                  <span style={{ fontSize: 11, color: "#8aa2b2" }}>Total API Metrics</span>
                  <span style={{ fontSize: 16, fontWeight: 800, color: "#101912" }}>
                    {diag.cache.totalRequests ?? 0}
                  </span>
                </div>
                <div style={statBox}>
                  <span style={{ fontSize: 11, color: "#8aa2b2" }}>Observed Cache Hit Rate</span>
                  <span style={{ fontSize: 16, fontWeight: 800, color: "#6b9e75" }}>
                    {diag.cache.hitRate ?? "0.0%"}
                  </span>
                </div>
                <div style={statBox}>
                  <span style={{ fontSize: 11, color: "#8aa2b2" }}>Avg Recorded Latency</span>
                  <span style={{ fontSize: 16, fontWeight: 800, color: "#101912" }}>
                    {diag.cache.avgLatencyMs ?? 0}ms
                  </span>
                </div>
                <div style={statBox}>
                  <span style={{ fontSize: 11, color: "#8aa2b2" }}>Quarantined Payloads</span>
                  <span style={{ fontSize: 16, fontWeight: 800, color: "#101912" }}>
                    {diag.quarantine?.quarantinedCount ?? 0}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <section style={cyberCard}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
          <div style={cyberTitle}>AUTOMATED VITEST VERIFICATION COMMANDS</div>
          <HonestBadge type="INTERNAL" source="Vitest CLI Runner" />
        </div>
        <p style={{ margin: "0 0 12px", fontSize: 12, color: "#8aa2b2", lineHeight: 1.5 }}>
          Unit and route-handler tests run locally via <strong>Vitest</strong> against{" "}
          <code>src/lib/db.ts</code>, <code>src/lib/resilience.ts</code>,{" "}
          <code>/api/sanitize</code>, and <code>/api/diagnostics</code>. Run these commands in your terminal for real test and build results:
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {VERIFICATION_COMMANDS.map((c) => (
            <div key={c.cmd} style={cmdRow}>
              <div>
                <div style={{ color: "#8aa2b2", fontSize: 11 }}>{c.label}</div>
                <code style={{ color: "#6b9e75", fontSize: 12, fontWeight: 700 }}>{c.cmd}</code>
              </div>
              <button
                type="button"
                onClick={(): void => {
                  void handleCopy(c.cmd);
                }}
                style={copyBtn}
              >
                {copiedCmd === c.cmd ? "Copied" : "Copy"}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

const checkItem: React.CSSProperties = {
  background: "#f6f9f6",
  border: "1px solid #b2c8cd",
  borderRadius: 6,
  padding: "8px 12px",
  display: "flex",
  alignItems: "center",
  gap: 8,
};

const statBox: React.CSSProperties = {
  background: "#f6f9f6",
  border: "1px solid #b2c8cd",
  borderRadius: 8,
  padding: "8px 14px",
  display: "flex",
  flexDirection: "column",
};

const cmdRow: React.CSSProperties = {
  background: "#f6f9f6",
  border: "1px solid #b2c8cd",
  borderRadius: 6,
  padding: "8px 12px",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
};

const copyBtn: React.CSSProperties = {
  background: "#ffffff",
  border: "1px solid #b2c8cd",
  color: "#101912",
  borderRadius: 4,
  padding: "4px 10px",
  fontSize: 11,
  fontWeight: 600,
  cursor: "pointer",
};
