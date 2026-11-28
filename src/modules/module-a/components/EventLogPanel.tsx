import React, { useEffect, useRef, useState, useCallback } from "react";

export interface EventEntry {
  id: string;
  timestamp: string;
  type: string;
  message: string;
  level?: "INFO" | "WARN" | "CRITICAL" | "SUCCESS" | "info" | "warn" | "error";
}

export interface EventLogPanelProps {
  apiUrl: string;
}

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff) || diff < 0) return "just now";
  if (diff < 60000) return `${Math.floor(diff / 1000)}s ago`;
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  return `${Math.floor(diff / 3600000)}h ago`;
}

export function EventLogPanel({ apiUrl }: EventLogPanelProps): React.JSX.Element {
  const [events, setEvents] = useState<EventEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const load = useCallback(async (): Promise<void> => {
    try {
      const res = await fetch(`${apiUrl}/api/events?limit=50`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { events: EventEntry[] };
      setEvents(json.events ?? []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load events");
    }
  }, [apiUrl]);

  useEffect((): (() => void) => {
    void load();
    const id = setInterval((): void => {
      if (typeof document !== "undefined" && document.hidden) return;
      void load();
    }, 15000);
    return (): void => clearInterval(id);
  }, [load]);

  return (
    <aside
      aria-label="Live Event Log"
      style={{
        background: "#ffffff",
        border: "1px solid #b2c8cd",
        color: "#101912",
        borderRadius: 8,
        padding: 12,
        minWidth: 260,
        maxWidth: 340,
        flexShrink: 0,
        display: "flex",
        flexDirection: "column",
        maxHeight: "80vh",
        overflow: "hidden",
        boxShadow: "0 1px 3px rgba(16, 25, 18, 0.05)",
      }}
    >
      <h2
        style={{ fontSize: 13, fontWeight: 700, margin: "0 0 8px 0", color: "#101912", letterSpacing: 1 }}
      >
        SQLITE EVENT LOG
      </h2>
      {error && (
        <div role="alert" style={{ color: "#991b1b", background: "#fee2e2", padding: "6px 8px", borderRadius: 6, fontSize: 11, marginBottom: 6, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
          <span>⚠ {error}</span>
          <button type="button" onClick={() => void load()} style={{ background: "#991b1b", color: "#fff", border: "none", borderRadius: 4, padding: "2px 6px", fontSize: 10, cursor: "pointer" }}>
            Retry
          </button>
        </div>
      )}
      <ul
        ref={listRef}
        aria-live="polite"
        aria-label="Event entries"
        style={{ listStyle: "none", margin: 0, padding: 0, overflowY: "auto", flex: 1 }}
      >
        {events.length === 0 && !error && (
          <li style={{ fontSize: 11, color: "#8aa2b2" }}>No recorded events in SQLite yet.</li>
        )}
        {events.map((e) => {
          const lvl = (e.level ?? "INFO").toUpperCase();
          return (
            <li
              key={e.id}
              style={{
                borderLeft: `3px solid ${lvl === "CRITICAL" || lvl === "ERROR" ? "#ef4444" : "#6b9e75"}`,
                padding: "4px 6px",
                marginBottom: 4,
                fontSize: 11,
                lineHeight: 1.4,
                background: "#f6f9f6",
                borderRadius: "0 4px 4px 0",
              }}
            >
              <span style={{ color: "#8aa2b2", fontSize: 10 }}>{relativeTime(e.timestamp)}</span>{" "}
              <span
                style={{
                  background: "rgba(107, 158, 117, 0.15)",
                  color: "#6b9e75",
                  border: "1px solid #6b9e75",
                  borderRadius: 2,
                  padding: "0 4px",
                  fontSize: 9,
                  fontWeight: 700,
                }}
              >
                {e.type}
              </span>{" "}
              <span style={{ color: "#101912" }}>{e.message}</span>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
