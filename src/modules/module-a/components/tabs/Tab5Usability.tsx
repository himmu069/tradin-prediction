import React, { useState } from "react";
import { Btn } from "../Btn";
import { HonestBadge } from "../HonestBadge";
import { TouchAndKeyboardSection } from "./TouchAndKeyboardSection";
import { cardStyle, titleStyle, vpBtn, activeVpBtn } from "./tab5Styles";

export interface Tab5Props {
  apiUrl: string;
}

interface AxeViolation {
  id: string;
  impact: string;
  description: string;
}

type ViewportPreset = { label: string; width: number; height: number };

const VIEWPORTS: ViewportPreset[] = [
  { label: "Mobile 375×667", width: 375, height: 667 },
  { label: "Tablet 768×1024", width: 768, height: 1024 },
  { label: "Laptop 1366×768", width: 1366, height: 768 },
  { label: "Desktop 1920×1080", width: 1920, height: 1080 },
];

/**
 * Tab 5 — Interface Usability (Institutional Terminal Design).
 */
export function Tab5Usability({ apiUrl: _apiUrl }: Tab5Props): React.JSX.Element {
  void _apiUrl;
  const [viewport, setViewport] = useState<ViewportPreset>(VIEWPORTS[2]!);
  const [violations, setViolations] = useState<AxeViolation[] | null>(null);
  const [axeLoading, setAxeLoading] = useState(false);
  const [axeError, setAxeError] = useState<string | null>(null);

  const containerWidth = Math.min(viewport.width, 580);
  const scale = containerWidth / viewport.width;

  const runAxe = async (): Promise<void> => {
    setAxeLoading(true);
    setViolations(null);
    setAxeError(null);
    try {
      const axeModule = await import("axe-core");
      const axe = axeModule.default ?? axeModule;
      const results = await axe.run();
      setViolations(
        results.violations.map((v) => ({
          id: v.id,
          impact: v.impact ?? "unknown",
          description: v.description,
        }))
      );
    } catch (err) {
      setViolations(null);
      setAxeError(
        err instanceof Error
          ? err.message
          : "axe-core accessibility scan failed to execute"
      );
    } finally {
      setAxeLoading(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <section style={cardStyle}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div style={titleStyle}>CROSS-DEVICE VIEWPORT SCALED PREVIEW</div>
          <HonestBadge type="INTERNAL" source="Live Iframe Resizer" />
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {VIEWPORTS.map((vp) => (
            <button
              key={vp.label}
              type="button"
              onClick={(): void => setViewport(vp)}
              style={viewport.label === vp.label ? activeVpBtn : vpBtn}
            >
              {vp.label}
            </button>
          ))}
        </div>
        <div
          style={{
            border: "1px solid #b2c8cd",
            borderRadius: 8,
            overflow: "hidden",
            width: containerWidth,
            height: Math.min(viewport.height * scale, 340),
            background: "#ffffff",
          }}
        >
          <iframe
            title={`Preview at ${viewport.label}`}
            src="/"
            style={{
              width: viewport.width,
              height: viewport.height,
              transform: `scale(${scale})`,
              transformOrigin: "0 0",
              border: "none",
            }}
          />
        </div>
      </section>

      <section style={cardStyle}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div style={titleStyle}>WCAG 2.1 AA ACCESSIBILITY AUDIT (AXE-CORE)</div>
          <HonestBadge type="INTERNAL" source="axe-core engine" />
        </div>
        <Btn onClick={runAxe} loading={axeLoading} label="Execute In-Browser Accessibility Scan" />

        {axeError && (
          <div
            role="alert"
            style={{
              marginTop: 12,
              padding: "10px 12px",
              borderRadius: 8,
              background: "#fee2e2",
              border: "1px solid #ef4444",
              color: "#991b1b",
              fontSize: 13,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
            }}
          >
            <span>Accessibility scan failed: {axeError}</span>
            <Btn onClick={runAxe} label="Retry" variant="secondary" />
          </div>
        )}

        {violations !== null && (
          <div style={{ marginTop: 12 }}>
            {violations.length === 0 ? (
              <p style={{ color: "#6b9e75", fontWeight: 800, margin: 0 }}>
                ✓ 0 WCAG 2.1 AA Violations Found by axe-core.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <p style={{ color: "#b91c1c", fontWeight: 800, margin: "0 0 4px" }}>
                  {violations.length} accessibility violation(s) detected:
                </p>
                {violations.map((v) => (
                  <div key={v.id} style={{ color: "#101912", fontSize: 12, padding: "4px 8px", background: "#f6f9f6", borderRadius: 4, borderLeft: "3px solid #ef4444" }}>
                    <strong>[{v.impact}]</strong> {v.id}: {v.description}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <TouchAndKeyboardSection />
    </div>
  );
}
