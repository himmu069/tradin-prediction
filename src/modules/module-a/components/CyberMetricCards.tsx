import React from 'react';
import { HonestBadge } from './HonestBadge';
import { AnimatedNumber } from '@/components/motion-primitives/animated-number';
import { Spotlight } from '@/components/motion-primitives/spotlight';
import { BorderTrail } from '@/components/motion-primitives/border-trail';

export interface DiagnosticsProps {
  status?: string;
  uptime?: number;
  environment?: string;
  healthScore?: number;
  passedChecks?: number;
  totalChecks?: number;
  healthChecks?: {
    backend?: string;
    redis?: string;
    postgres?: string;
    providers?: string;
  };
  cacheBackend?: string;
  cacheHits?: number;
  cacheMisses?: number;
  quarantinedCount?: number;
  circuitTrippedCount?: number;
  dexLatencyMs?: number;
  goPlusLatencyMs?: number;
}

interface StatCardProps {
  title: string;
  pillText: string;
  pillColor: string;
  topGradient: string;
  value: React.ReactNode;
  subtext: string;
  hasBorderTrail?: boolean;
}

function StatCard({
  title,
  pillText,
  pillColor,
  topGradient,
  value,
  subtext,
  hasBorderTrail = false,
}: StatCardProps): React.JSX.Element {
  return (
    <div
      style={{
        flex: '1 1 240px',
        background: '#ffffff',
        border: '1px solid #b2c8cd',
        borderRadius: 12,
        padding: '16px 20px',
        position: 'relative',
        overflow: 'hidden',
        boxShadow: '0 1px 3px rgba(16, 25, 18, 0.05)',
      }}
    >
      <Spotlight className="from-[#6b9e75]/15 via-[#b2c8cd]/10 to-transparent" size={240} />
      {hasBorderTrail && (
        <BorderTrail size={80} className="bg-gradient-to-r from-transparent via-[#6b9e75] to-transparent" />
      )}
      {/* Top accent line */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 3,
          background: topGradient,
        }}
      />
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 10,
        }}
      >
        <span
          style={{
            fontSize: 11,
            fontWeight: 800,
            color: '#8aa2b2',
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
          }}
        >
          {title}
        </span>
        <span
          style={{
            fontSize: 10,
            fontWeight: 800,
            padding: '2px 8px',
            borderRadius: 999,
            background: 'rgba(178, 200, 205, 0.2)',
            color: '#101912',
            border: '1px solid #b2c8cd',
            letterSpacing: '0.04em',
          }}
        >
          {pillText}
        </span>
      </div>
      <div
        style={{
          fontSize: 26,
          fontWeight: 800,
          color: '#101912',
          letterSpacing: '-0.02em',
          marginBottom: 4,
        }}
      >
        {value}
      </div>
      <div style={{ fontSize: 12, color: '#8aa2b2' }}>{subtext}</div>
    </div>
  );
}

/**
 * 4 Top Metric Summary Cards matching the light institutional dashboard.
 *
 * @param props - Diagnostics metrics
 * @returns React element
 */
export function CyberMetricCards(props: DiagnosticsProps): React.JSX.Element {
  const isHealthy = props.status === 'ok';
  const isRedis =
    props.cacheBackend?.toLowerCase().includes('redis') || props.cacheBackend === 'Redis';

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 16,
        padding: '20px 24px',
        background: 'transparent',
      }}
    >
      <StatCard
        title="SYSTEM HEALTH & UPTIME"
        pillText={isHealthy ? 'ACTIVE NODE ▲' : 'DEGRADED ▼'}
        pillColor="#6b9e75"
        topGradient="#6b9e75"
        hasBorderTrail={true}
        value={
          props.healthScore !== undefined ? (
            <span className="flex items-center">
              HEALTHY&nbsp;<AnimatedNumber value={Math.round(props.healthScore)} />% ({props.passedChecks ?? 4}/{props.totalChecks ?? 4} CHECKS)
            </span>
          ) : isHealthy ? (
            'HEALTHY 100%'
          ) : (
            'OFFLINE'
          )
        }
        subtext={`Checks: Backend (${props.healthChecks?.backend ?? 'OK'}), Redis (${props.healthChecks?.redis ?? (isRedis ? 'OK' : 'Fallback')}), DB (${props.healthChecks?.postgres ?? 'OK'}), Providers (${props.healthChecks?.providers ?? 'OK'}) · up ${Math.floor(props.uptime ?? 0)}s`}
      />

      <StatCard
        title="RESILIENCE & RATE LIMITS"
        pillText="LIVE PROVIDERS"
        pillColor="#8aa2b2"
        topGradient="#8aa2b2"
        value="REAL LIMITS"
        subtext="DEX: 30 RPS · GoPlus: 30 RPS · CoinGecko: 10 RPM · Birdeye: 1 RPS"
      />

      <StatCard
        title="MULTI-TIER CACHE & HIT RATIO"
        pillText={isRedis ? 'REDIS TIER 2' : 'MEMORY TIER 1'}
        pillColor="#6b9e75"
        topGradient="#6b9e75"
        value={
          <span className="flex items-center">
            <AnimatedNumber value={props.cacheHits ?? 0} />&nbsp;HITS /&nbsp;<AnimatedNumber value={props.cacheMisses ?? 0} />&nbsp;MISS
          </span>
        }
        subtext={`Active: ${props.cacheBackend ?? (isRedis ? 'Redis' : 'Memory Fallback')} · Quarantined: ${props.quarantinedCount ?? 0}`}
      />

      <StatCard
        title="FAIL-SAFE CIRCUITS"
        pillText="CIRCUIT CLOSED ★"
        pillColor="#8aa2b2"
        topGradient="#8aa2b2"
        value={
          <span className="flex items-center">
            <AnimatedNumber value={props.circuitTrippedCount ?? 0} />&nbsp;TRIPPED
          </span>
        }
        subtext={`Auto 503/429 circuit trips · GoPlus: ${props.goPlusLatencyMs ?? 0}ms`}
      />
    </div>
  );
}

