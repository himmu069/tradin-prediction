import React, { useEffect, useState, useCallback } from "react";

interface ProviderStatus {
  name: string;
  configured: boolean;
  status: string;
  latencyMs: number | null;
}

interface DiagnosticsData {
  sqlite?: { ok: boolean; latencyMs: number };
  providers?: Record<string, ProviderStatus>;
  health?: { status?: string; environment?: string; uptime?: number };
}

function ProviderChip({
  name,
  configured,
  status,
  latencyMs,
}: {
  name: string;
  configured: boolean;
  status?: string;
  latencyMs?: number | null;
}): React.JSX.Element {
  const isOnline = configured && status === "online";
  const bg = isOnline ? "rgba(107, 158, 117, 0.15)" : "#f6f9f6";
  const color = isOnline ? "#6b9e75" : "#8aa2b2";
  const label = !configured
    ? "not configured"
    : isOnline
    ? `${latencyMs ?? 0}ms ✓`
    : status ?? "offline";

  return (
    <span
      aria-label={`${name}: ${label}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: "2px 10px",
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 600,
        background: bg,
        color,
        border: `1px solid ${isOnline ? "#6b9e75" : "#b2c8cd"}`,
      }}
    >
      {name}: {label}
    </span>
  );
}

export interface StatusBarProps {
  apiUrl: string;
}

export function StatusBar({ apiUrl }: StatusBarProps): React.JSX.Element {
  const [data, setData] = useState<DiagnosticsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    try {
      const res = await fetch(`${apiUrl}/api/diagnostics`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as DiagnosticsData;
      setData(json);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    }
  }, [apiUrl]);

  useEffect((): (() => void) => {
    void load();
    const id = setInterval((): void => {
      if (typeof document !== "undefined" && document.hidden) return;
      void load();
    }, 30000);
    return (): void => clearInterval(id);
  }, [load]);

  const health = data?.health;
  const providers = data?.providers ?? {};
  const isHealthy = health?.status === "healthy" || health?.status === "ok";
  const statusColor = isHealthy ? "#6b9e75" : "#8aa2b2";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="System status bar"
      style={{
        background: "#ffffff",
        borderBottom: "1px solid #b2c8cd",
        color: "#101912",
        padding: "10px 20px",
        display: "flex",
        flexWrap: "wrap",
        gap: 12,
        alignItems: "center",
        fontSize: 13,
        minHeight: 44,
      }}
    >
      {error ? (
        <span style={{ color: "#b91c1c", display: "inline-flex", alignItems: "center", gap: 8 }}>
          ⚠ Diagnostics unreachable: {error}
          <button
            type="button"
            onClick={() => void load()}
            style={{
              padding: "2px 8px",
              borderRadius: 4,
              border: "1px solid #b91c1c",
              background: "#fee2e2",
              color: "#991b1b",
              fontSize: 11,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Retry
          </button>
        </span>
      ) : (
        <>
          <span>
            Backend:{" "}
            <strong style={{ color: statusColor }}>{health?.status ?? "…"}</strong>
            {health?.environment ? ` · ${health.environment}` : ""}
            {health?.uptime != null ? ` · up ${Math.floor(health.uptime)}s` : ""}
          </span>
          <span style={{ color: "#b2c8cd" }}>|</span>
          <span>
            SQLite:{" "}
            <strong style={{ color: data?.sqlite?.ok ? "#6b9e75" : "#b91c1c" }}>
              {data ? (data.sqlite?.ok ? `online (${data.sqlite.latencyMs}ms)` : "offline") : "…"}
            </strong>
          </span>
          <span style={{ color: "#b2c8cd" }}>|</span>
          <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {Object.entries(providers).map(([key, p]) => (
              <ProviderChip
                key={key}
                name={p.name}
                configured={p.configured}
                status={p.status}
                latencyMs={p.latencyMs}
              />
            ))}
          </span>
        </>
      )}
    </div>
  );
}
