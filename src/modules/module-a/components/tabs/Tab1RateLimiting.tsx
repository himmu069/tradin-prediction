import React, { useState } from "react";
import { Btn } from "../Btn";
import {
  cyberCard,
  cyberTitle,
  cyberSelect,
  cyberInput,
  PriceResult,
  resBox,
  pillSuccess,
  pillWarn,
  statBox,
} from "../cyberStyles";

export interface Tab1Props {
  apiUrl: string;
}

interface ExtendedPriceResult extends PriceResult {
  change24h?: number;
  bucketRemaining?: number | null;
  address?: string;
}

interface BurstRow {
  label: string;
  count: number;
}

interface BucketSnapshot {
  provider: string;
  status: string;
  capacity: number;
  remaining: number;
  refillRate: string;
  resetInMs: number;
}

export function Tab1RateLimiting({ apiUrl }: Tab1Props): React.JSX.Element {
  const [symbol, setSymbol] = useState<string>("SOL");
  const [customAddress, setCustomAddress] = useState<string>("");
  const [priceResult, setPriceResult] = useState<ExtendedPriceResult | null>(null);
  const [priceLoading, setPriceLoading] = useState(false);
  const [priceError, setPriceError] = useState<string | null>(null);

  const [burstRows, setBurstRows] = useState<BurstRow[] | null>(null);
  const [burstLoading, setBurstLoading] = useState(false);
  const [burstError, setBurstError] = useState<string | null>(null);

  const [bucketInfo, setBucketInfo] = useState<BucketSnapshot | null>(null);
  const [bucketError, setBucketError] = useState<string | null>(null);

  const buildPriceUrl = (): string => {
    const trimmed = customAddress.trim();
    if (trimmed.length > 0) {
      return `${apiUrl}/api/token/price?address=${encodeURIComponent(trimmed)}`;
    }
    return `${apiUrl}/api/token/price?symbol=${encodeURIComponent(symbol)}`;
  };

  const fetchPrice = async (): Promise<void> => {
    setPriceLoading(true);
    setPriceError(null);
    try {
      const res = await fetch(buildPriceUrl(), { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as
        | (ExtendedPriceResult & { message?: string; error?: string })
        | null;
      if (!res.ok || !data) {
        throw new Error(
          data?.message ?? data?.error ?? `Price API returned HTTP ${res.status}`
        );
      }
      setPriceResult(data);
    } catch (err) {
      setPriceResult(null);
      setPriceError(err instanceof Error ? err.message : "Failed to fetch live price");
    } finally {
      setPriceLoading(false);
    }
  };

  const runBurst = async (): Promise<void> => {
    setBurstLoading(true);
    setBurstRows(null);
    setBurstError(null);
    try {
      const targetUrl = buildPriceUrl();
      const results = await Promise.allSettled(
        Array.from({ length: 20 }, () => fetch(targetUrl, { cache: "no-store" }))
      );
      let fresh = 0;
      let cached = 0;
      let throttled = 0;
      let failed = 0;

      for (const r of results) {
        if (r.status === "rejected") {
          failed++;
          continue;
        }
        if (r.value.status === 429) {
          throttled++;
          continue;
        }
        if (!r.value.ok) {
          failed++;
          continue;
        }
        const json = (await r.value.json().catch(() => ({}))) as { cached?: boolean };
        if (json.cached) cached++;
        else fresh++;
      }

      setBurstRows([
        { label: "Fresh Upstream", count: fresh },
        { label: "Cached L1", count: cached },
        { label: "Throttled (429)", count: throttled },
        { label: "Errors (5xx/Net)", count: failed },
      ]);
    } catch (err) {
      setBurstError(err instanceof Error ? err.message : "Burst test failed");
    } finally {
      setBurstLoading(false);
    }
  };

  const inspectBucket = async (): Promise<void> => {
    setBucketError(null);
    const provider = customAddress.trim() ? "dexscreener" : "binance";
    try {
      const res = await fetch(`${apiUrl}/api/ratelimit?provider=${provider}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => null)) as
        | (BucketSnapshot & { message?: string })
        | null;
      if (!res.ok || !json) {
        throw new Error(json?.message ?? `Rate limit API HTTP ${res.status}`);
      }
      setBucketInfo(json);
    } catch (err) {
      setBucketError(err instanceof Error ? err.message : "Failed to inspect bucket");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <section style={cyberCard}>
        <div style={cyberTitle}>
          LIVE MARKET PRICE &amp; IN-MEMORY TTL CACHE ({customAddress.trim() ? "DEXSCREENER" : symbol})
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <label htmlFor="sym-select" style={{ fontSize: 13, color: "#8aa2b2" }}>
            Spot Symbol:
          </label>
          <select
            id="sym-select"
            value={symbol}
            onChange={(e): void => {
              setSymbol(e.target.value);
              setCustomAddress("");
              setPriceResult(null);
              setPriceError(null);
            }}
            aria-label="Select asset"
            style={cyberSelect}
          >
            {["SOL", "ETH", "BTC", "BNB"].map((s) => (
              <option key={s} value={s} style={{ background: "#ffffff", color: "#101912" }}>
                {s}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={customAddress}
            onChange={(e): void => setCustomAddress(e.target.value)}
            placeholder="Optional token address (DexScreener)..."
            aria-label="Optional token contract or mint address"
            style={{ ...cyberInput, flex: "1 1 260px" }}
          />

          <Btn onClick={fetchPrice} loading={priceLoading} label="Fetch Live Price" />
          <Btn
            onClick={inspectBucket}
            label="Inspect Bucket State"
            variant="secondary"
          />
        </div>

        {priceError && (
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
            <span>{priceError}</span>
            <Btn onClick={fetchPrice} label="Retry" variant="secondary" />
          </div>
        )}

        {priceResult && (
          <div style={resBox}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={{ fontSize: 20, fontWeight: 800, color: "#101912" }}>
                {priceResult.symbol}
              </span>
              <span style={{ fontSize: 20, fontWeight: 800, color: "#6b9e75" }}>
                ${priceResult.price?.toFixed(4)}
              </span>
              <span style={priceResult.cached ? pillWarn : pillSuccess}>
                {priceResult.cached ? "CACHED L1 (IN-MEMORY TTL)" : "FRESH LIVE"}
              </span>
            </div>
            <div style={{ fontSize: 12, color: "#8aa2b2", marginTop: 4 }}>
              Provider: <strong style={{ color: "#6b9e75" }}>{priceResult.source}</strong> · Latency:{" "}
              <strong style={{ color: "#101912" }}>{priceResult.latencyMs}ms</strong> · Liquidity Proxy: $
              {priceResult.liquidity?.toLocaleString()}
              {priceResult.bucketRemaining !== null && priceResult.bucketRemaining !== undefined
                ? ` · Bucket Remaining: ${priceResult.bucketRemaining}`
                : ""}
            </div>
          </div>
        )}

        {bucketError && (
          <div role="alert" style={{ marginTop: 10, color: "#991b1b", fontSize: 12 }}>
            Bucket probe failed: {bucketError}
          </div>
        )}

        {bucketInfo && (
          <div style={{ ...resBox, fontSize: 12 }}>
            <strong>{bucketInfo.provider.toUpperCase()} Token Bucket:</strong>{" "}
            {bucketInfo.remaining}/{bucketInfo.capacity} tokens remaining · Refill:{" "}
            {bucketInfo.refillRate} · Status: {bucketInfo.status.toUpperCase()}
          </div>
        )}
      </section>

      <section style={cyberCard}>
        <div style={cyberTitle}>LIVE BURST RATE-LIMIT &amp; CACHE BENCHMARK (20 PARALLEL REQUESTS)</div>
        <Btn onClick={runBurst} loading={burstLoading} label="Execute 20-Request Burst" />

        {burstError && (
          <div role="alert" style={{ marginTop: 10, color: "#991b1b", fontSize: 12 }}>
            {burstError}
          </div>
        )}

        {burstRows && (
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
            {burstRows.map((r) => (
              <div key={r.label} style={statBox}>
                <span style={{ fontSize: 11, color: "#8aa2b2" }}>{r.label}</span>
                <span style={{ fontSize: 18, fontWeight: 800, color: "#101912" }}>{r.count}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
