import React from "react";
import { HonestLegend } from "./HonestBadge";

export interface CyberHeaderProps {
  onToggleTerminal?: () => void;
  eventCount?: number;
  uptimeSeconds?: number;
  nodeStatus?: string;
}

export function CyberHeader({
  onToggleTerminal,
  eventCount = 0,
  uptimeSeconds = 0,
  nodeStatus = "loading",
}: CyberHeaderProps): React.JSX.Element {
  const normalized = nodeStatus.toLowerCase();
  const isHealthy = normalized === "healthy" || normalized === "ok";
  const label = isHealthy
    ? "Node Healthy"
    : normalized === "degraded"
    ? "Node Degraded"
    : normalized === "loading"
    ? "Probing..."
    : "Node Offline";

  return (
    <header
      style={{
        background: "#ffffff",
        borderBottom: "1px solid #b2c8cd",
        padding: "16px 24px",
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 16,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: 10,
            background: "#6b9e75",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#ffffff",
            fontSize: 22,
            fontWeight: 800,
            border: "1px solid #6b9e75",
            flexShrink: 0,
          }}
        >
          $
        </div>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h1
              style={{
                fontSize: 20,
                fontWeight: 800,
                color: "#101912",
                margin: 0,
                letterSpacing: "-0.02em",
              }}
            >
              Testing and Error Handling Module
            </h1>
            <span
              style={{
                background: "#f6f9f6",
                color: "#101912",
                border: "1px solid #b2c8cd",
                borderRadius: 4,
                padding: "2px 8px",
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: "0.08em",
              }}
            >
              INSTITUTIONAL TERMINAL
            </span>
          </div>
          <p style={{ margin: "4px 0 0", color: "#8aa2b2", fontSize: 13 }}>
            Intelligent Blockchain Trading and Wallet Analytics Platform
          </p>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <HonestLegend />
        <div
          style={{
            background: isHealthy ? "rgba(107, 158, 117, 0.15)" : "rgba(138, 162, 178, 0.2)",
            border: "1px solid #b2c8cd",
            color: "#101912",
            borderRadius: 999,
            padding: "6px 14px",
            fontSize: 12,
            fontWeight: 700,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: "50%",
              background: isHealthy ? "#6b9e75" : "#8aa2b2",
            }}
          />
          {label} · up {Math.floor(uptimeSeconds)}s
        </div>

        <button
          type="button"
          onClick={onToggleTerminal}
          style={{
            background: "#f6f9f6",
            border: "1px solid #b2c8cd",
            color: "#101912",
            borderRadius: 999,
            padding: "6px 16px",
            fontSize: 12,
            fontWeight: 700,
            cursor: "pointer",
            minHeight: 44,
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            transition: "all 0.15s ease",
          }}
          aria-label="Toggle Live Event Terminal"
        >
          ⚡ Live Event Stream
          {eventCount > 0 && (
            <span
              style={{
                background: "#6b9e75",
                color: "#ffffff",
                borderRadius: 999,
                padding: "1px 7px",
                fontSize: 11,
                fontWeight: 800,
              }}
            >
              {eventCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
