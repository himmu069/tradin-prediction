import React from 'react';

export type HonestBadgeType = 'LIVE' | 'INTERNAL' | 'SIMULATED';

export interface HonestBadgeProps {
  type: HonestBadgeType;
  source?: string;
  timestamp?: string | number;
}

const BADGE_STYLES: Record<HonestBadgeType, { bg: string; text: string; border: string }> = {
  LIVE: {
    bg: 'rgba(107, 158, 117, 0.15)',
    text: '#6b9e75',
    border: 'rgba(107, 158, 117, 0.35)',
  },
  INTERNAL: {
    bg: 'rgba(178, 200, 205, 0.25)',
    text: '#101912',
    border: '#b2c8cd',
  },
  SIMULATED: {
    bg: 'rgba(138, 162, 178, 0.2)',
    text: '#8aa2b2',
    border: 'rgba(138, 162, 178, 0.4)',
  },
};

/**
 * Honest data origin badge component with source and optional timestamp display.
 *
 * @param props - Component props
 * @returns React element
 */
export function HonestBadge({ type, source, timestamp }: HonestBadgeProps): React.JSX.Element {
  const style = BADGE_STYLES[type];
  const timeStr = timestamp
    ? typeof timestamp === 'number'
      ? new Date(timestamp).toLocaleTimeString()
      : timestamp.includes('T')
        ? new Date(timestamp).toLocaleTimeString()
        : timestamp
    : null;

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '2px 8px',
        borderRadius: 4,
        background: style.bg,
        border: `1px solid ${style.border}`,
        color: style.text,
        fontSize: 10,
        fontWeight: 800,
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
      }}
    >
      <span>{type}</span>
      {source && <span style={{ opacity: 0.85, fontWeight: 600 }}>• {source}</span>}
      {timeStr && <span style={{ opacity: 0.65, fontWeight: 500 }} suppressHydrationWarning>[{timeStr}]</span>}
    </span>
  );
}

/**
 * Global Legend Bar explaining Honest Badges in the header.
 */
export function HonestLegend(): React.JSX.Element {
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 12,
        padding: '4px 10px',
        background: '#ffffff',
        border: '1px solid #b2c8cd',
        borderRadius: 6,
        fontSize: 11,
      }}
    >
      <span style={{ color: '#8aa2b2', fontWeight: 600 }}>Data Provenance:</span>
      <HonestBadge type="LIVE" source="External API" />
      <HonestBadge type="INTERNAL" source="Backend State" />
      <HonestBadge type="SIMULATED" source="Chaos/Preset" />
    </div>
  );
}

