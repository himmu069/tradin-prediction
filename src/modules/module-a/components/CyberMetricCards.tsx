import React from "react";
import { AnimatedNumber } from "@/components/motion-primitives/animated-number";
import { Spotlight } from "@/components/motion-primitives/spotlight";
import { BorderTrail } from "@/components/motion-primitives/border-trail";
import type { ProviderProbe } from "./TestingErrorTerminal";

export interface DiagnosticsProps {
  loading?: boolean;
  status?: string;
  uptime?: number;
  environment?: string;
  healthScore?: number;
  passedChecks?: number;
  totalChecks?: number;
  healthChecks?: {
    backend?: string;
    sqlite?: string;
    cache?: string;
    providers?: string;
  };
  cacheBackend?: string;
  cacheHits?: number;
  cacheMisses?: number;
  hitRate?: string;
  avgLatencyMs?: number;
  errorCount?: number;
  quarantinedCount?: number;
  providers?: {
    alchemyEth?: ProviderProbe;
    alchemySol?: ProviderProbe;
    binance?: ProviderProbe;
    goPlus?: ProviderProbe;
    dexScreener?: ProviderProbe;
  };
}

interface StatCardProps {
  title: string;
  pillText: string;
  topGradient: string;
  value: React.ReactNode;
  subtext: string;
  hasBorderTrail?: boolean;
}

function StatCard({
  title,
  pillText,
  topGradient,
  value,
  subtext,
  hasBorderTrail = false,
}: StatCardProps): React.JSX.Element {
  return (
    <div
      style={{
        flex: "1 1 240px",
        background: "#ffffff",
        border: "1px solid #b2c8cd",
        borderRadius: 12,
        padding: "16px 20px",
        position: "relative",
        overflow: "hidden",
        boxShadow: "0 1px 3px rgba(16, 25, 18, 0.05)",
      }}
    >
      <Spotlight className="from-[#6b9e75]/15 via-[#b2c8cd]/10 to-transparent" size={240} />
      {hasBorderTrail && (
        <BorderTrail size={80} className="bg-gradient-to-r from-transparent via-[#6b9e75] to-transparent" />
      )}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 3,
          background: topGradient,
        }}
      />
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 10,
        }}
      >
        <span
          style={{
            fontSize: 11,
            fontWeight: 800,
            color: "#8aa2b2",
            letterSpacing: "0.08em",
            textTransform: "uppercase",
          }}
        >
          {title}
        </span>
        <span
          style={{
            fontSize: 10,
            fontWeight: 800,
            padding: "2px 8px",
            borderRadius: 999,
            background: "rgba(178, 200, 205, 0.2)",
            color: "#101912",
            border: "1px solid #b2c8cd",
            letterSpacing: "0.04em",
          }}
        >
          {pillText}
        </span>
      </div>
      <div
        style={{
          fontSize: 22,
          fontWeight: 800,
          color: "#101912",
          letterSpacing: "-0.02em",
          marginBottom: 4,
        }}
      >
        {value}
      </div>
      <div style={{ fontSize: 12, color: "#8aa2b2" }}>{subtext}</div>
    </div>
  );
}

function formatProbeSummary(probe?: ProviderProbe): string {
  if (!probe) return "—";
  if (!probe.configured) return "not configured";
  if (probe.status === "online") return `${probe.latencyMs ?? 0}ms`;
  return probe.status;
}

export function CyberMetricCards(props: DiagnosticsProps): React.JSX.Element {
  const statusNorm = (props.status ?? "").toLowerCase();
  const isHealthy = statusNorm === "healthy" || statusNorm === "ok";
  const providerList = props.providers ? Object.values(props.providers) : [];
  const configuredCount = providerList.filter((p) => p.configured).length;
  const onlineCount = providerList.filter((p) => p.status === "online").length;

  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 16,
        padding: "20px 24px",
        background: "transparent",
      }}
    >
      <StatCard
        title="SQLITE & HEALTH PROBES"
        pillText={props.loading ? "PROBING..." : isHealthy ? "HEALTHY" : statusNorm ? statusNorm.toUpperCase() : "UNKNOWN"}
        topGradient="#6b9e75"
        hasBorderTrail={true}
        value={
          props.loading ? (
            "Probing..."
          ) : props.healthScore !== undefined ? (
            <span className="flex items-center">
              <AnimatedNumber value={Math.round(props.healthScore)} />% ({props.passedChecks ?? 0}/{props.totalChecks ?? 0} CHECKS)
            </span>
          ) : (
            "UNAVAILABLE"
          )
        }
        subtext={`SQLite: ${props.healthChecks?.sqlite ?? "—"} · Providers: ${props.healthChecks?.providers ?? "—"} · up ${Math.floor(props.uptime ?? 0)}s`}
      />

      <StatCard
        title="LIVE PROVIDER PROBES"
        pillText={props.loading ? "PROBING..." : `${onlineCount}/${configuredCount} ONLINE`}
        topGradient="#8aa2b2"
        value={
          props.loading
            ? "Probing..."
            : `${onlineCount} / ${configuredCount} Reachable`
        }
        subtext={`ETH: ${formatProbeSummary(props.providers?.alchemyEth)} · SOL: ${formatProbeSummary(props.providers?.alchemySol)} · Binance: ${formatProbeSummary(props.providers?.binance)}`}
      />

      <StatCard
        title="IN-MEMORY TTL CACHE"
        pillText={props.hitRate ?? "0.0% HIT"}
        topGradient="#6b9e75"
        value={
          props.loading ? (
            "Loading..."
          ) : (
            <span className="flex items-center">
              <AnimatedNumber value={props.cacheHits ?? 0} />&nbsp;HITS /&nbsp;<AnimatedNumber value={props.cacheMisses ?? 0} />&nbsp;MISS
            </span>
          )
        }
        subtext={`Avg Latency: ${props.avgLatencyMs ?? 0}ms · GoPlus: ${formatProbeSummary(props.providers?.goPlus)} · DEX: ${formatProbeSummary(props.providers?.dexScreener)}`}
      />

      <StatCard
        title="QUARANTINE & API ERRORS"
        pillText="SQLITE LOGS"
        topGradient="#8aa2b2"
        value={
          props.loading ? (
            "Loading..."
          ) : (
            <span className="flex items-center">
              <AnimatedNumber value={props.quarantinedCount ?? 0} />&nbsp;QUAR /&nbsp;<AnimatedNumber value={props.errorCount ?? 0} />&nbsp;ERR
            </span>
          )
        }
        subtext={`Backed by ./data/chainscope.db (${props.cacheBackend ?? "In-Memory TTL + SQLite"})`}
      />
    </div>
  );
}
