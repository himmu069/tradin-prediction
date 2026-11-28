import React, { useEffect, useState, useRef, useMemo, useCallback } from "react";

export type EventCategory = "PRICE" | "VOLATILITY" | "SANIT" | "ALERT";
export type EventLevel = "INFO" | "WARN" | "CRITICAL" | "SUCCESS";

export interface RadarEvent {
  id: string;
  timestamp: string;
  category: EventCategory;
  level: EventLevel;
  source: string;
  message: string;
  metadata?: Record<string, unknown>;
  type?: string;
}

export type EventLogEntry = RadarEvent;

export interface EventTerminalProps {
  apiUrl: string;
}

const CATEGORIES: Array<"ALL" | EventCategory> = [
  "ALL",
  "PRICE",
  "VOLATILITY",
  "SANIT",
  "ALERT",
];

const LEVEL_STYLES: Record<EventLevel, { border: string; bg: string; text: string; badge: string }> = {
  INFO: {
    border: "#8aa2b2",
    bg: "rgba(138, 162, 178, 0.15)",
    text: "#101912",
    badge: "INFO",
  },
  SUCCESS: {
    border: "#6b9e75",
    bg: "rgba(107, 158, 117, 0.15)",
    text: "#6b9e75",
    badge: "PASS",
  },
  WARN: {
    border: "#8aa2b2",
    bg: "rgba(178, 200, 205, 0.25)",
    text: "#101912",
    badge: "WARN",
  },
  CRITICAL: {
    border: "#ef4444",
    bg: "#fee2e2",
    text: "#991b1b",
    badge: "CRIT",
  },
};

const CATEGORY_COLORS: Record<EventCategory, string> = {
  PRICE: "#6b9e75",
  VOLATILITY: "#8aa2b2",
  SANIT: "#6b9e75",
  ALERT: "#101912",
};

const EVENTS_POLL_MS = 15_000;
const EVENTS_COALESCE_MS = 2_000;

let inFlightEventsFetch: {
  url: string;
  promise: Promise<RadarEvent[]>;
  startedAt: number;
} | null = null;

async function fetchEventsDeduplicated(url: string): Promise<RadarEvent[]> {
  const now = Date.now();
  if (
    inFlightEventsFetch &&
    inFlightEventsFetch.url === url &&
    now - inFlightEventsFetch.startedAt < EVENTS_COALESCE_MS
  ) {
    return inFlightEventsFetch.promise;
  }

  const promise = (async () => {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`Events API returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as { events?: RadarEvent[] };
    return Array.isArray(json.events) ? json.events : [];
  })().finally(() => {
    setTimeout(() => {
      if (inFlightEventsFetch?.url === url) {
        inFlightEventsFetch = null;
      }
    }, EVENTS_COALESCE_MS);
  });

  inFlightEventsFetch = { url, promise, startedAt: now };
  return promise;
}

/**
 * Honest SQLite-backed Event Terminal.
 * Polls `/api/events` (metrics, quarantine logs, and alerts) with in-flight deduplication and 15s cadence.
 */
export function EventTerminal({ apiUrl }: EventTerminalProps): React.JSX.Element {
  const [events, setEvents] = useState<RadarEvent[]>([]);
  const [activeFilter, setActiveFilter] = useState<"ALL" | EventCategory>("ALL");
  const [minimized, setMinimized] = useState<boolean>(false);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const fetchEvents = useCallback(async (): Promise<void> => {
    try {
      const list = await fetchEventsDeduplicated(`${apiUrl}/api/events?limit=80`);
      setEvents(list);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load event logs");
    }
  }, [apiUrl]);

  useEffect((): (() => void) => {
    if (isPaused) return () => {};
    void fetchEvents();
    const interval = setInterval((): void => {
      if (typeof document !== "undefined" && document.hidden) return;
      void fetchEvents();
    }, EVENTS_POLL_MS);
    return (): void => clearInterval(interval);
  }, [fetchEvents, isPaused]);

  const filteredEvents = useMemo(() => {
    if (activeFilter === "ALL") return events;
    return events.filter(
      (e) =>
        e.category === activeFilter ||
        (e.type && e.type.toUpperCase() === activeFilter)
    );
  }, [events, activeFilter]);

  return (
    <section
      aria-label="Live Event Radar Terminal"
      style={{
        background: "#ffffff",
        border: "1px solid #b2c8cd",
        marginTop: 24,
        borderRadius: 12,
        overflow: "hidden",
        boxShadow: "0 1px 3px rgba(16, 25, 18, 0.05)",
      }}
    >
      <div style={ctrlBar}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={isPaused ? pausedBeacon : liveBeacon} />
          <h2 style={headText}>LIVE SQLITE EVENT LOG</h2>
          <span style={countPill}>
            {filteredEvents.length} {filteredEvents.length === 1 ? "event" : "events"}
          </span>
          {isPaused && <span style={pausedBadge}>PAUSED</span>}
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {CATEGORIES.map((cat) => {
            const isActive = activeFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={(): void => setActiveFilter(cat)}
                style={isActive ? activePill : pill}
                aria-pressed={isActive}
              >
                {cat}
              </button>
            );
          })}

          <div style={{ width: 1, height: 16, background: "#b2c8cd", margin: "0 2px" }} />

          <button
            type="button"
            onClick={(): void => setIsPaused(!isPaused)}
            style={auxBtn}
            title={isPaused ? "Resume polling SQLite events" : "Pause polling"}
          >
            {isPaused ? "▶ Resume" : "⏸ Pause"}
          </button>

          <button
            type="button"
            onClick={(): void => {
              void fetchEvents();
            }}
            style={auxBtn}
            title="Refresh event log from SQLite"
          >
            Refresh
          </button>

          <button
            type="button"
            onClick={(): void => setMinimized(!minimized)}
            style={toggleBtn}
            aria-expanded={!minimized}
          >
            {minimized ? "▲ Expand" : "▼ Minimize"}
          </button>
        </div>
      </div>

      {!minimized && (
        <div ref={scrollRef} role="log" aria-live="polite" style={logContainer}>
          {error ? (
            <div
              role="alert"
              style={{
                background: "#fee2e2",
                border: "1px solid #ef4444",
                borderRadius: 6,
                padding: "10px 12px",
                color: "#991b1b",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span>Failed to load SQLite events: {error}</span>
              <button
                type="button"
                onClick={() => void fetchEvents()}
                style={{
                  background: "#991b1b",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: 4,
                  padding: "4px 10px",
                  cursor: "pointer",
                  fontWeight: 700,
                }}
              >
                Retry
              </button>
            </div>
          ) : filteredEvents.length === 0 ? (
            <div style={{ color: "#8aa2b2", padding: "24px 0", textAlign: "center", fontSize: 13 }}>
              No recorded events in SQLite for filter{" "}
              <code style={{ color: "#6b9e75" }}>{activeFilter}</code> yet. Run a live price fetch or sanitization batch to record real telemetry.
            </div>
          ) : (
            filteredEvents.map((e, idx) => {
              const level = (e.level ?? "INFO").toUpperCase() as EventLevel;
              const lvlStyle = LEVEL_STYLES[level] ?? LEVEL_STYLES.INFO;
              const catColor = CATEGORY_COLORS[e.category] ?? "#6b9e75";
              const timeString = formatEventTime(e.timestamp);

              return (
                <div
                  key={e.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "6px 12px",
                    borderRadius: 6,
                    background: idx % 2 === 0 ? "#f6f9f6" : "#ffffff",
                    borderLeft: `3px solid ${lvlStyle.border}`,
                    marginBottom: 4,
                  }}
                >
                  <span style={{ color: "#8aa2b2", fontSize: 11, fontFamily: "monospace", minWidth: 68 }}>
                    [{timeString}]
                  </span>
                  <span
                    style={{
                      background: lvlStyle.bg,
                      color: lvlStyle.text,
                      border: `1px solid ${lvlStyle.border}`,
                      borderRadius: 4,
                      padding: "1px 6px",
                      fontSize: 10,
                      fontWeight: 800,
                      flexShrink: 0,
                    }}
                  >
                    {lvlStyle.badge}
                  </span>
                  <span
                    style={{
                      background: "#f6f9f6",
                      color: catColor,
                      border: "1px solid #b2c8cd",
                      borderRadius: 4,
                      padding: "1px 6px",
                      fontSize: 10,
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {e.category}
                  </span>
                  {e.source && (
                    <span
                      style={{
                        color: "#8aa2b2",
                        fontSize: 11,
                        fontWeight: 600,
                        flexShrink: 0,
                      }}
                    >
                      [{e.source}]
                    </span>
                  )}
                  <span
                    style={{
                      color: "#101912",
                      fontSize: 12,
                      wordBreak: "break-word",
                      flex: 1,
                      fontFamily: "inherit",
                    }}
                  >
                    {e.message}
                  </span>
                </div>
              );
            })
          )}
        </div>
      )}
    </section>
  );
}

function formatEventTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return isoString;
    return d.toLocaleTimeString([], {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return isoString;
  }
}

const ctrlBar: React.CSSProperties = {
  background: "#f6f9f6",
  padding: "8px 18px",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  borderBottom: "1px solid #b2c8cd",
  flexWrap: "wrap",
  gap: 8,
};

const liveBeacon: React.CSSProperties = {
  width: 8,
  height: 8,
  borderRadius: "50%",
  background: "#6b9e75",
};

const pausedBeacon: React.CSSProperties = {
  width: 8,
  height: 8,
  borderRadius: "50%",
  background: "#8aa2b2",
};

const headText: React.CSSProperties = {
  margin: 0,
  fontSize: 12,
  fontWeight: 800,
  color: "#101912",
  letterSpacing: "0.08em",
};

const countPill: React.CSSProperties = {
  background: "#ffffff",
  color: "#101912",
  border: "1px solid #b2c8cd",
  borderRadius: 999,
  padding: "2px 9px",
  fontSize: 11,
  fontWeight: 700,
};

const pausedBadge: React.CSSProperties = {
  background: "rgba(138, 162, 178, 0.2)",
  color: "#101912",
  border: "1px solid #8aa2b2",
  borderRadius: 4,
  padding: "1px 6px",
  fontSize: 10,
  fontWeight: 800,
};

const pill: React.CSSProperties = {
  background: "#ffffff",
  color: "#101912",
  border: "1px solid #b2c8cd",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 11,
  fontWeight: 700,
  cursor: "pointer",
};

const activePill: React.CSSProperties = {
  background: "#6b9e75",
  color: "#ffffff",
  border: "1px solid #6b9e75",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 11,
  fontWeight: 700,
  cursor: "pointer",
};

const auxBtn: React.CSSProperties = {
  background: "#ffffff",
  border: "1px solid #b2c8cd",
  color: "#101912",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 11,
  fontWeight: 600,
  cursor: "pointer",
};

const toggleBtn: React.CSSProperties = {
  background: "none",
  border: "1px solid #b2c8cd",
  color: "#101912",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 11,
  fontWeight: 600,
  cursor: "pointer",
};

const logContainer: React.CSSProperties = {
  maxHeight: 220,
  overflowY: "auto",
  padding: "8px 14px",
  fontFamily: "monospace",
  fontSize: 12,
  lineHeight: 1.5,
  background: "#f6f9f6",
};
