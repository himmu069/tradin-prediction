import React, { useEffect, useState, useCallback } from "react";
import { Btn } from "../Btn";
import { cyberCard, cyberTitle, eventRow } from "../cyberStyles";

export interface DegradedEventsFeedProps {
  apiUrl: string;
}

interface IncidentRecord {
  type: string;
  token: string;
  timestamp: string;
}

export function DegradedEventsFeed({ apiUrl }: DegradedEventsFeedProps): React.JSX.Element {
  const [events, setEvents] = useState<IncidentRecord[]>([]);
  const [error, setError] = useState<string | null>(null);

  const fetchEvents = useCallback(async (): Promise<void> => {
    try {
      const res = await fetch(`${apiUrl}/api/volatility/events`, { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = (await res.json()) as { events: IncidentRecord[] };
      setEvents(json.events ?? []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load incident feed");
    }
  }, [apiUrl]);

  useEffect((): (() => void) => {
    void fetchEvents();
    const interval = setInterval((): void => {
      if (typeof document !== "undefined" && document.hidden) return;
      void fetchEvents();
    }, 20000);
    return (): void => clearInterval(interval);
  }, [fetchEvents]);

  return (
    <section style={cyberCard}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 8,
        }}
      >
        <div style={cyberTitle}>OBSERVED HTTP / QUARANTINE INCIDENTS ({events.length} LOGGED)</div>
        <Btn onClick={fetchEvents} label="Refresh Feed" variant="secondary" />
      </div>

      {error && (
        <div role="alert" style={{ padding: "8px 10px", borderRadius: 6, background: "#fee2e2", border: "1px solid #ef4444", color: "#991b1b", fontSize: 12, marginBottom: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>{error}</span>
          <Btn onClick={fetchEvents} label="Retry" variant="secondary" />
        </div>
      )}

      <div style={{ maxHeight: 140, overflowY: "auto" }}>
        {events.length === 0 && !error ? (
          <div style={{ color: "#8aa2b2", fontSize: 12 }}>
            No HTTP 4xx/5xx or quarantine incidents recorded in SQLite.
          </div>
        ) : (
          events.map((ev, i) => (
            <div key={i} style={eventRow}>
              <span style={{ color: "#8aa2b2", fontWeight: 700 }}>[{ev.type}]</span> {ev.token} ·{" "}
              {ev.timestamp}
            </div>
          ))
        )}
      </div>
    </section>
  );
}
