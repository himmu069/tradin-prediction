import React, { useEffect, useState, useCallback } from "react";

export interface ProviderDiagnostic {
  name: string;
  status: string;
  configured: boolean;
  statusCode?: number | null;
  latencyMs?: number | null;
  detail?: string;
}

export interface DiagnosticsData {
  timestamp: string;
  uptime: number;
  sqlite?: { ok: boolean; latencyMs: number; path: string };
  providers: Record<string, ProviderDiagnostic>;
  cache: {
    backend?: string;
    hits: number;
    misses: number;
    hitRatio: number;
    avgLatencyMs?: number;
  };
  quarantine: {
    quarantinedCount: number;
  };
}

export interface DiagnosticsCardProps {
  apiUrl?: string;
  refreshIntervalMs?: number;
}

export const DiagnosticsCard: React.FC<DiagnosticsCardProps> = ({
  apiUrl = "",
  refreshIntervalMs = 30000,
}) => {
  const [data, setData] = useState<DiagnosticsData | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const fetchDiagnostics = useCallback(async (): Promise<void> => {
    try {
      const res = await fetch(`${apiUrl}/api/diagnostics`, { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`Diagnostics HTTP error ${res.status}`);
      }
      const json = (await res.json()) as DiagnosticsData;
      setData(json);
      setLastRefreshed(new Date().toLocaleTimeString());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error fetching diagnostics");
    }
  }, [apiUrl]);

  useEffect(() => {
    void fetchDiagnostics();
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void fetchDiagnostics();
    }, refreshIntervalMs);
    return () => clearInterval(interval);
  }, [fetchDiagnostics, refreshIntervalMs]);

  const getStatusBadge = (status: string, configured: boolean): React.JSX.Element => {
    if (!configured || status === "not configured") {
      return (
        <span style={{ fontSize: "12px", padding: "2px 8px", borderRadius: "4px", backgroundColor: "#f6f9f6", color: "#8aa2b2", border: "1px solid #b2c8cd", fontWeight: 600 }}>
          Not Configured
        </span>
      );
    }
    const isOnline = status === "online";
    return (
      <span style={{ fontSize: "12px", padding: "2px 8px", borderRadius: "4px", backgroundColor: isOnline ? "rgba(107, 158, 117, 0.15)" : "#fee2e2", color: isOnline ? "#6b9e75" : "#b91c1c", border: `1px solid ${isOnline ? "#6b9e75" : "#ef4444"}`, fontWeight: 600 }}>
        {status.toUpperCase()}
      </span>
    );
  };

  return (
    <section
      aria-label="System Diagnostics"
      data-testid="diagnostics-card"
      style={{
        backgroundColor: "#ffffff",
        border: "1px solid #b2c8cd",
        borderRadius: "8px",
        padding: "20px",
        marginBottom: "24px",
        boxShadow: "0 1px 3px rgba(16, 25, 18, 0.05)",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
        <h2 style={{ fontSize: "18px", fontWeight: 600, margin: 0, color: "#101912" }}>
          Real-Time Diagnostics
        </h2>
        <span style={{ fontSize: "12px", color: "#8aa2b2" }}>
          {lastRefreshed ? `Refreshed: ${lastRefreshed}` : "Probing..."}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          style={{
            padding: "8px 12px",
            backgroundColor: "#fee2e2",
            color: "#991b1b",
            border: "1px solid #ef4444",
            borderRadius: "6px",
            fontSize: "13px",
            marginBottom: "12px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void fetchDiagnostics()}
            style={{ padding: "4px 10px", borderRadius: "4px", background: "#991b1b", color: "#fff", border: "none", cursor: "pointer", fontSize: "12px", fontWeight: 700 }}
          >
            Retry
          </button>
        </div>
      )}

      {data && (
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div>
            <h3 style={{ fontSize: "13px", textTransform: "uppercase", color: "#8aa2b2", margin: "0 0 8px 0", letterSpacing: "0.05em" }}>
              Live Provider Reachability
            </h3>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "8px" }}>
              {Object.entries(data.providers).map(([key, provider]) => (
                <div key={key} style={{ backgroundColor: "#f6f9f6", padding: "10px 12px", borderRadius: "6px", border: "1px solid #b2c8cd" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                    <strong style={{ fontSize: "14px", color: "#101912" }}>{provider.name}</strong>
                    {getStatusBadge(provider.status, provider.configured)}
                  </div>
                  <div style={{ fontSize: "12px", color: "#8aa2b2" }}>
                    {provider.latencyMs !== null && provider.latencyMs !== undefined
                      ? `Latency: ${provider.latencyMs}ms`
                      : provider.detail ?? "Unconfigured"}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: "8px" }}>
            <div style={{ backgroundColor: "#f6f9f6", padding: "10px 12px", borderRadius: "6px", border: "1px solid #b2c8cd" }}>
              <span style={{ fontSize: "12px", color: "#8aa2b2", display: "block" }}>SQLite Store</span>
              <strong style={{ fontSize: "15px", color: data.sqlite?.ok ? "#6b9e75" : "#b91c1c" }}>
                {data.sqlite?.ok ? `ONLINE (${data.sqlite.latencyMs}ms)` : "OFFLINE"}
              </strong>
            </div>
            <div style={{ backgroundColor: "#f6f9f6", padding: "10px 12px", borderRadius: "6px", border: "1px solid #b2c8cd" }}>
              <span style={{ fontSize: "12px", color: "#8aa2b2", display: "block" }}>Cache Hits / Misses</span>
              <strong style={{ fontSize: "15px", color: "#101912" }}>{data.cache.hits} / {data.cache.misses}</strong>
            </div>
            <div style={{ backgroundColor: "#f6f9f6", padding: "10px 12px", borderRadius: "6px", border: "1px solid #b2c8cd" }}>
              <span style={{ fontSize: "12px", color: "#8aa2b2", display: "block" }}>Cache Hit Ratio</span>
              <strong style={{ fontSize: "15px", color: "#101912" }}>{(data.cache.hitRatio * 100).toFixed(1)}%</strong>
            </div>
            <div style={{ backgroundColor: "#f6f9f6", padding: "10px 12px", borderRadius: "6px", border: "1px solid #b2c8cd" }}>
              <span style={{ fontSize: "12px", color: "#8aa2b2", display: "block" }}>Quarantined Records</span>
              <strong style={{ fontSize: "15px", color: "#101912" }}>{data.quarantine.quarantinedCount}</strong>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
