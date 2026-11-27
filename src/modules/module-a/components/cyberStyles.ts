import React from 'react';

export interface PriceResult {
  symbol: string;
  price: number;
  liquidity: number;
  source: string;
  cached: boolean;
  cacheTier?: 'L1' | 'L2' | null;
  latencyMs: number;
  apiLatencyMs?: number;
  cacheReadLatencyMs?: number;
}

export interface ScenarioAttempt {
  attempt?: number;
  callNumber?: number;
  status: number;
  backoffDelayMs?: number;
  retryAfterSeconds?: number;
  circuitBreakerState?: string;
  circuitStateAfter?: string;
  circuitStateBefore?: string;
  servedStale?: boolean;
  message?: string;
}

export const cyberCard: React.CSSProperties = {
  background: '#ffffff',
  border: '1px solid #b2c8cd',
  borderRadius: 12,
  padding: 20,
  boxShadow: '0 1px 3px rgba(16, 25, 18, 0.05)',
};

export const cyberTitle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 800,
  color: '#101912',
  letterSpacing: '0.06em',
  marginBottom: 12,
};

export const cyberInput: React.CSSProperties = {
  background: '#f6f9f6',
  color: '#101912',
  border: '1px solid #b2c8cd',
  borderRadius: 8,
  padding: '8px 12px',
  fontSize: 13,
  minHeight: 44,
};

export const cyberSelect: React.CSSProperties = {
  background: '#ffffff',
  color: '#101912',
  border: '1px solid #b2c8cd',
  borderRadius: 8,
  padding: '8px 14px',
  minHeight: 44,
  fontSize: 13,
};

export const cyberSampleBtn: React.CSSProperties = {
  background: '#f6f9f6',
  color: '#101912',
  border: '1px solid #b2c8cd',
  borderRadius: 6,
  padding: '6px 12px',
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
};

export const resBox: React.CSSProperties = {
  marginTop: 12,
  background: '#f6f9f6',
  border: '1px solid #b2c8cd',
  borderRadius: 8,
  padding: 12,
  color: '#101912',
};

export const statBox: React.CSSProperties = {
  background: '#f6f9f6',
  border: '1px solid #b2c8cd',
  borderRadius: 8,
  padding: '8px 14px',
  display: 'flex',
  flexDirection: 'column',
};

export const pillSuccess: React.CSSProperties = {
  background: 'rgba(107, 158, 117, 0.15)',
  color: '#6b9e75',
  border: '1px solid #6b9e75',
  borderRadius: 999,
  padding: '1px 8px',
  fontSize: 10,
  fontWeight: 800,
};

export const pillWarn: React.CSSProperties = {
  background: 'rgba(178, 200, 205, 0.25)',
  color: '#8aa2b2',
  border: '1px solid #8aa2b2',
  borderRadius: 999,
  padding: '1px 8px',
  fontSize: 10,
  fontWeight: 800,
};

export const textareaStyle: React.CSSProperties = {
  width: '100%',
  fontFamily: 'monospace',
  fontSize: 12,
  background: '#f6f9f6',
  color: '#101912',
  border: '1px solid #b2c8cd',
  borderRadius: 8,
  padding: 8,
  boxSizing: 'border-box',
};

export const greenBadge: React.CSSProperties = {
  background: 'rgba(107, 158, 117, 0.15)',
  color: '#6b9e75',
  border: '1px solid #6b9e75',
  borderRadius: 999,
  padding: '1px 8px',
  fontSize: 11,
  fontWeight: 800,
};

export const redBadge: React.CSSProperties = {
  background: 'rgba(138, 162, 178, 0.2)',
  color: '#8aa2b2',
  border: '1px solid #8aa2b2',
  borderRadius: 999,
  padding: '1px 8px',
  fontSize: 11,
  fontWeight: 800,
};

export const quarantineRow: React.CSSProperties = {
  background: '#f6f9f6',
  borderLeft: '3px solid #8aa2b2',
  padding: '5px 10px',
  fontSize: 12,
  fontFamily: 'monospace',
  color: '#101912',
  marginBottom: 3,
  borderRadius: '0 4px 4px 0',
};

export const alertBox: React.CSSProperties = {
  background: 'rgba(138, 162, 178, 0.15)',
  border: '1px solid #8aa2b2',
  borderRadius: 8,
  padding: '10px 14px',
  color: '#101912',
  fontWeight: 800,
  fontSize: 13,
  display: 'flex',
  alignItems: 'center',
  gap: 8,
};

export const eventRow: React.CSSProperties = {
  background: '#f6f9f6',
  borderLeft: '3px solid #8aa2b2',
  padding: '5px 10px',
  fontSize: 12,
  fontFamily: 'monospace',
  color: '#101912',
  marginBottom: 3,
  borderRadius: '0 4px 4px 0',
};
