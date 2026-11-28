import React, { useCallback, useEffect, useState } from "react";
import { Btn } from "../Btn";
import {
  cyberCard,
  cyberTitle,
  cyberSampleBtn,
  textareaStyle,
  greenBadge,
  redBadge,
  quarantineRow,
} from "../cyberStyles";
import { SANITATION_SAMPLES } from "./sanitationSamples";
import { GoPlusSecuritySection } from "./GoPlusSecuritySection";
import { HonestBadge } from "../HonestBadge";

export interface Tab2Props {
  apiUrl: string;
}

interface SanitizeResponse {
  total: number;
  accepted: number;
  quarantined: number;
  quarantinedRecords: { id?: number; reason?: string; source?: string }[];
}

interface QuarantineResponse {
  records: { id?: number; reason?: string; source?: string; createdAt?: string; rawPayload?: string }[];
  stats: { totalQuarantined: number; activeQuarantineVault?: string };
}

export function Tab2Sanitation({ apiUrl }: Tab2Props): React.JSX.Element {
  const [batchText, setBatchText] = useState<string>(
    JSON.stringify(SANITATION_SAMPLES["Valid Batch"], null, 2)
  );
  const [sanitizeResult, setSanitizeResult] = useState<SanitizeResponse | null>(null);
  const [sanitizeLoading, setSanitizeLoading] = useState(false);
  const [sanitizeError, setSanitizeError] = useState<string | null>(null);

  const [quarantine, setQuarantine] = useState<QuarantineResponse | null>(null);
  const [quarantineError, setQuarantineError] = useState<string | null>(null);

  const [liveResult, setLiveResult] = useState<SanitizeResponse | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  const sanitizeBatch = async (): Promise<void> => {
    setSanitizeLoading(true);
    setSanitizeError(null);
    try {
      const parsed = JSON.parse(batchText) as unknown;
      const records = Array.isArray(parsed) ? parsed : [parsed];
      const res = await fetch(`${apiUrl}/api/sanitize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ records, schemaType: "tokenPair" }),
      });
      const json = (await res.json().catch(() => null)) as
        | (SanitizeResponse & { message?: string })
        | null;
      if (!res.ok || !json) {
        throw new Error(json?.message ?? `Sanitize HTTP ${res.status}`);
      }
      setSanitizeResult(json);
      await viewQuarantine();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("chainscope:diagnostics-refresh"));
      }
    } catch (err) {
      setSanitizeResult(null);
      setSanitizeError(err instanceof Error ? err.message : "Failed to sanitize payload");
    } finally {
      setSanitizeLoading(false);
    }
  };

  const fetchLiveAudit = async (): Promise<void> => {
    setLiveLoading(true);
    setLiveError(null);
    try {
      const dexRes = await fetch(
        `${apiUrl}/api/token/price?address=So11111111111111111111111111111111111111112`,
        { cache: "no-store" }
      );
      const pair = (await dexRes.json().catch(() => null)) as Record<string, unknown> | null;
      if (!dexRes.ok || !pair) {
        throw new Error(
          (pair?.message as string | undefined) ?? `Live DEX feed HTTP ${dexRes.status}`
        );
      }

      const record = {
        chainId: pair.chainId,
        dexId: pair.dexId,
        pairAddress: pair.pairAddress,
        baseToken: pair.baseToken,
        quoteToken: pair.quoteToken,
        priceUsd: pair.priceUsd,
        liquidityUsd: pair.liquidityUsd,
        volume24hUsd: pair.volume24hUsd,
        timestamp: pair.timestamp,
      };

      const res = await fetch(`${apiUrl}/api/sanitize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ records: [record], source: "DexScreener Live Feed" }),
      });
      const json = (await res.json().catch(() => null)) as
        | (SanitizeResponse & { message?: string })
        | null;
      if (!res.ok || !json) {
        throw new Error(json?.message ?? `Sanitize HTTP ${res.status}`);
      }
      setLiveResult(json);
      await viewQuarantine();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("chainscope:diagnostics-refresh"));
      }
    } catch (err) {
      setLiveResult(null);
      setLiveError(err instanceof Error ? err.message : "Live DEX audit failed");
    } finally {
      setLiveLoading(false);
    }
  };

  const viewQuarantine = useCallback(async (): Promise<void> => {
    setQuarantineError(null);
    try {
      const res = await fetch(`${apiUrl}/api/quarantine`, { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as
        | (QuarantineResponse & { message?: string })
        | null;
      if (!res.ok || !json) {
        throw new Error(json?.message ?? `Quarantine API HTTP ${res.status}`);
      }
      setQuarantine(json);
    } catch (err) {
      setQuarantineError(
        err instanceof Error ? err.message : "Failed to load SQLite quarantine logs"
      );
    }
  }, [apiUrl]);

  useEffect(() => {
    void viewQuarantine();
  }, [viewQuarantine]);

  const clearQuarantine = async (): Promise<void> => {
    setQuarantineError(null);
    try {
      const res = await fetch(`${apiUrl}/api/quarantine`, {
        method: "DELETE",
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(`Purge failed with HTTP ${res.status}`);
      }
      await viewQuarantine();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("chainscope:diagnostics-refresh"));
      }
    } catch (err) {
      setQuarantineError(
        err instanceof Error ? err.message : "Failed to purge SQLite quarantine logs"
      );
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <section style={cyberCard}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div style={cyberTitle}>ZOD SCHEMA PAYLOAD SANITIZER &amp; SQLITE QUARANTINE</div>
          <HonestBadge type="SIMULATED" source="Test Payload Presets" />
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {Object.entries(SANITATION_SAMPLES).map(([name, payload]) => (
            <button
              key={name}
              type="button"
              onClick={(): void => {
                setBatchText(JSON.stringify(payload, null, 2));
                setSanitizeError(null);
              }}
              style={cyberSampleBtn}
            >
              {name}
            </button>
          ))}
        </div>
        <textarea
          rows={6}
          value={batchText}
          onChange={(e): void => setBatchText(e.target.value)}
          aria-label="JSON Batch Payload"
          style={textareaStyle}
        />
        <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
          <Btn onClick={sanitizeBatch} loading={sanitizeLoading} label="Sanitize Batch" />
          <Btn
            onClick={fetchLiveAudit}
            loading={liveLoading}
            label="Fetch & Sanitize Live DEX Data"
            variant="secondary"
          />
          <Btn onClick={viewQuarantine} label="Inspect Quarantine Vault" variant="secondary" />
          <Btn onClick={clearQuarantine} label="Purge Vault" variant="secondary" />
        </div>

        {sanitizeError && (
          <div role="alert" style={{ marginTop: 12, padding: "10px 12px", borderRadius: 8, background: "#fee2e2", border: "1px solid #ef4444", color: "#991b1b", fontSize: 13, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{sanitizeError}</span>
            <Btn onClick={sanitizeBatch} label="Retry" variant="secondary" />
          </div>
        )}

        {liveError && (
          <div role="alert" style={{ marginTop: 12, padding: "10px 12px", borderRadius: 8, background: "#fee2e2", border: "1px solid #ef4444", color: "#991b1b", fontSize: 13, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{liveError}</span>
            <Btn onClick={fetchLiveAudit} label="Retry" variant="secondary" />
          </div>
        )}

        {quarantineError && (
          <div role="alert" style={{ marginTop: 12, padding: "10px 12px", borderRadius: 8, background: "#fee2e2", border: "1px solid #ef4444", color: "#991b1b", fontSize: 13, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{quarantineError}</span>
            <Btn onClick={viewQuarantine} label="Retry" variant="secondary" />
          </div>
        )}
      </section>

      {sanitizeResult && (
        <section style={cyberCard}>
          <div style={cyberTitle}>SANITATION RUN REPORT</div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 12 }}>
            <span style={greenBadge}>✓ {sanitizeResult.accepted} ACCEPTED</span>
            <span style={redBadge}>✕ {sanitizeResult.quarantined} QUARANTINED</span>
            <span style={{ fontSize: 12, color: "#8aa2b2" }}>
              Total: {sanitizeResult.total} records
            </span>
          </div>
          {sanitizeResult.quarantinedRecords?.length > 0 && (
            <div style={{ maxHeight: 160, overflowY: "auto" }}>
              {sanitizeResult.quarantinedRecords.map((r, i) => (
                <div key={r.id ?? i} style={quarantineRow}>
                  <span style={{ color: "#b91c1c" }}>[QUARANTINE #{r.id ?? i + 1}]</span>{" "}
                  {r.reason ?? "Failed schema check"}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {liveResult && (
        <section style={cyberCard}>
          <div style={cyberTitle}>LIVE DEXSCREENER SANITATION AUDIT</div>
          <p style={{ margin: 0, fontSize: 13, color: "#6b9e75" }}>
            ✓ {liveResult.accepted} valid pairs accepted, {liveResult.quarantined} malformed pairs
            quarantined.
          </p>
        </section>
      )}

      {quarantine && (
        <section style={cyberCard}>
          <div style={cyberTitle}>
            SQLITE QUARANTINE VAULT ({quarantine.stats.totalQuarantined} STORED RECORDS)
          </div>
          {quarantine.records.length === 0 ? (
            <div style={{ fontSize: 12, color: "#8aa2b2" }}>Quarantine table is empty.</div>
          ) : (
            <div style={{ maxHeight: 180, overflowY: "auto" }}>
              {quarantine.records.map((r, i) => (
                <div key={r.id ?? i} style={quarantineRow}>
                  <span style={{ color: "#8aa2b2" }}>
                    [#{r.id ?? i + 1} · {r.createdAt ?? ""}]
                  </span>{" "}
                  {r.reason ?? "Failed schema check"}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <GoPlusSecuritySection apiUrl={apiUrl} />
    </div>
  );
}
