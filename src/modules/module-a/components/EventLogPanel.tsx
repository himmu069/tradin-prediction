import React, { useEffect, useRef, useState } from 'react';

/** A single entry in the event log. */
export interface EventEntry {
  id: string;
  timestamp: string;
  type: string;
  message: string;
  level?: 'info' | 'warn' | 'error';
}

export interface EventLogPanelProps {
  apiUrl: string;
}

/** Returns relative time string from an ISO timestamp. */
function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60000) return `${Math.floor(diff / 1000)}s ago`;
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  return `${Math.floor(diff / 3600000)}h ago`;
}

const LEVEL_COLORS: Record<string, string> = {
  info: '#8aa2b2',
  warn: '#8aa2b2',
  error: '#8aa2b2',
};

/**
 * Always-visible event log panel polling /api/events every 3 seconds.
 * Shows last 50 events with timestamps, type badge and level colouring.
 *
 * @param props - Component properties
 * @returns React element
 */
export function EventLogPanel({ apiUrl }: EventLogPanelProps): React.JSX.Element {
  const [events, setEvents] = useState<EventEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect((): (() => void) => {
    let mounted = true;
    const load = async (): Promise<void> => {
      try {
        const res = await fetch(`${apiUrl}/api/events?limit=50`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { events: EventEntry[] };
        if (mounted) { setEvents(json.events); setError(null); }
      } catch (e) {
        if (mounted) setError(e instanceof Error ? e.message : 'Error');
      }
    };
    void load();
    const id = setInterval((): void => { void load(); }, 3000);
    return (): void => { mounted = false; clearInterval(id); };
  }, [apiUrl]);

  return (
    <aside
      aria-label="Live Event Log"
      style={{
        background: '#ffffff',
        border: '1px solid #b2c8cd',
        color: '#101912',
        borderRadius: 8,
        padding: 12,
        minWidth: 260,
        maxWidth: 340,
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        maxHeight: '80vh',
        overflow: 'hidden',
        boxShadow: '0 1px 3px rgba(16, 25, 18, 0.05)',
      }}
    >
      <h2
        style={{ fontSize: 13, fontWeight: 700, margin: '0 0 8px 0', color: '#101912', letterSpacing: 1 }}
      >
        LIVE EVENT LOG
      </h2>
      {error && (
        <p style={{ color: '#8aa2b2', fontSize: 11, margin: '0 0 6px' }}>⚠ {error}</p>
      )}
      <ul
        ref={listRef}
        aria-live="polite"
        aria-label="Event entries"
        style={{ listStyle: 'none', margin: 0, padding: 0, overflowY: 'auto', flex: 1 }}
      >
        {events.length === 0 && (
          <li style={{ fontSize: 11, color: '#8aa2b2' }}>No events yet…</li>
        )}
        {events.map((e) => (
          <li
            key={e.id}
            style={{
              borderLeft: `3px solid ${e.level === 'error' ? '#8aa2b2' : '#6b9e75'}`,
              padding: '4px 6px',
              marginBottom: 4,
              fontSize: 11,
              lineHeight: 1.4,
              background: '#f6f9f6',
              borderRadius: '0 4px 4px 0',
            }}
          >
            <span style={{ color: '#8aa2b2', fontSize: 10 }}>{relativeTime(e.timestamp)}</span>
            {' '}
            <span
              style={{
                background: 'rgba(107, 158, 117, 0.15)',
                color: '#6b9e75',
                border: '1px solid #6b9e75',
                borderRadius: 2,
                padding: '0 4px',
                fontSize: 9,
                fontWeight: 700,
              }}
            >
              {e.type}
            </span>
            {' '}
            <span style={{ color: '#101912' }}>{e.message}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}

