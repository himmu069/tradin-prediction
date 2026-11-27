import React, { useState, useEffect, useCallback, useId } from "react";
import { Btn } from "../Btn";
import { HonestBadge } from "../HonestBadge";
import { cyberCard, cyberTitle, statBox } from "../cyberStyles";

export interface LiveTokenCheckerProps {
  apiUrl: string;
}

export interface HistorySample {
  price: number;
  timestamp: number;
  quoteVolume?: number;
}

export interface CheckLiveResponse {
  symbol: string;
  pair?: string;
  price: number;
  liquidity: number;
  priceImpactPercent: number;
  spread24h?: number;
  anomalyStatus?: "NORMAL" | "ELEVATED" | "VOLATILE";
  killSwitchActive: boolean;
  outlier: {
    isOutlier: boolean;
    zScore?: number;
    threshold?: number;
    status?: string;
  };
}

export const TOKEN_CONFIGS = [
  { symbol: "BTC", label: "BTC (Bitcoin)", pair: "BTCUSDT" },
  { symbol: "ETH", label: "ETH (Ethereum)", pair: "ETHUSDT" },
  { symbol: "SOL", label: "SOL (Solana)", pair: "SOLUSDT" },
  { symbol: "BNB", label: "BNB (BNB Chain)", pair: "BNBUSDT" },
] as const;

export type SupportedTokenSymbol = (typeof TOKEN_CONFIGS)[number]["symbol"];

export function LiveTokenChecker({ apiUrl }: LiveTokenCheckerProps): React.JSX.Element {
  const [symbol, setSymbol] = useState<SupportedTokenSymbol>("SOL");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<CheckLiveResponse | null>(null);
  const [history, setHistory] = useState<HistorySample[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const gradientId = useId();

  const fetchTokenData = useCallback(
    async (targetSymbol: SupportedTokenSymbol) => {
      setLoading(true);
      setError(null);
      try {
        const [liveRes, histRes] = await Promise.all([
          fetch(`${apiUrl}/api/volatility/check-live?symbol=${targetSymbol}`, {
            method: "POST",
            cache: "no-store",
          }),
          fetch(`${apiUrl}/api/token/history?symbol=${targetSymbol}`, {
            cache: "no-store",
          }),
        ]);

        const liveJson = (await liveRes.json().catch(() => null)) as
          | (CheckLiveResponse & { message?: string })
          | null;
        if (!liveRes.ok || !liveJson) {
          throw new Error(liveJson?.message ?? `Live volatility HTTP ${liveRes.status}`);
        }

        const histJson = (await histRes.json().catch(() => null)) as
          | { samples?: HistorySample[]; message?: string }
          | null;
        if (!histRes.ok || !histJson) {
          throw new Error(histJson?.message ?? `History API HTTP ${histRes.status}`);
        }

        setResult(liveJson);
        setHistory(Array.isArray(histJson.samples) ? histJson.samples : []);
      } catch (err) {
        setResult(null);
        setHistory([]);
        setError(err instanceof Error ? err.message : "Failed to load live volatility data");
      } finally {
        setLoading(false);
      }
    },
    [apiUrl]
  );

  useEffect(() => {
    void fetchTokenData(symbol);
  }, [fetchTokenData, symbol]);

  const handleSymbolChange = (newSymbol: SupportedTokenSymbol): void => {
    setSymbol(newSymbol);
    setHoverIndex(null);
  };

  const prices = history.map((h) => h.price);
  const minPrice = prices.length ? Math.min(...prices) : 0;
  const maxPrice = prices.length ? Math.max(...prices) : 1;
  const range = maxPrice - minPrice || 1;

  const svgWidth = 800;
  const svgHeight = 130;
  const paddingX = 24;
  const paddingY = 16;
  const usableWidth = svgWidth - paddingX * 2;
  const usableHeight = svgHeight - paddingY * 2;

  const points = prices.map((p, idx) => {
    const x = paddingX + (idx / Math.max(prices.length - 1, 1)) * usableWidth;
    const y = paddingY + usableHeight - ((p - minPrice) / range) * usableHeight;
    return { x, y, price: p, sample: history[idx] };
  });

  const linePath =
    points.length > 0
      ? `M ${points.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" L ")}`
      : "";
  const areaPath =
    points.length > 0
      ? `${linePath} L ${svgWidth - paddingX},${svgHeight} L ${paddingX},${svgHeight} Z`
      : "";

  const isPositiveTrend = prices.length > 1 ? prices[prices.length - 1]! >= prices[0]! : true;
  const strokeColor = isPositiveTrend ? "#6b9e75" : "#8aa2b2";
  const hoveredPoint = hoverIndex !== null && points[hoverIndex] ? points[hoverIndex] : null;

  const formatPrice = (val?: number): string => {
    if (val === undefined || isNaN(val)) return "$0.00";
    if (val >= 1000) {
      return `$${val.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    }
    return `$${val.toFixed(2)}`;
  };

  const getAnomalyBadge = () => {
    if (!result) return null;
    const status = result.anomalyStatus ?? (result.outlier.isOutlier ? "VOLATILE" : "NORMAL");
    if (status === "NORMAL") {
      return <span style={{ color: "#6b9e75", fontWeight: 800 }}>NORMAL</span>;
    }
    return <span style={{ color: "#8aa2b2", fontWeight: 800 }}>{status}</span>;
  };

  return (
    <section style={cyberCard}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <div style={cyberTitle}>LIVE TOKEN VOLATILITY AUDIT &amp; SAMPLER</div>
        <HonestBadge type="LIVE" source="Binance Spot Klines + Ticker" />
      </div>

      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 16, flexWrap: "wrap" }}>
        <label htmlFor="token-symbol-select" style={{ fontSize: 12, color: "#8aa2b2", fontWeight: 600 }}>
          ASSET PAIR:
        </label>
        <select
          id="token-symbol-select"
          value={symbol}
          onChange={(e) => handleSymbolChange(e.target.value as SupportedTokenSymbol)}
          style={{
            background: "#f6f9f6",
            border: "1px solid #b2c8cd",
            borderRadius: 6,
            color: "#101912",
            padding: "8px 14px",
            fontSize: 13,
            fontWeight: 700,
            minHeight: 44,
            cursor: "pointer",
          }}
          aria-label="Select token asset for volatility audit"
        >
          {TOKEN_CONFIGS.map((t) => (
            <option key={t.symbol} value={t.symbol} style={{ background: "#ffffff", color: "#101912" }}>
              {t.label}
            </option>
          ))}
        </select>

        <Btn
          onClick={(): Promise<void> => fetchTokenData(symbol)}
          loading={loading}
          label="Check Live Token"
        />

        {result?.spread24h !== undefined && (
          <span style={{ fontSize: 11, color: "#8aa2b2", marginLeft: "auto" }}>
            24h Spread: <strong style={{ color: "#6b9e75" }}>{result.spread24h.toFixed(2)}%</strong>
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          style={{
            padding: "12px 14px",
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
          <span>Upstream volatility feed failed: {error}</span>
          <Btn onClick={() => fetchTokenData(symbol)} label="Retry" variant="secondary" />
        </div>
      )}

      {result && (
        <div style={{ opacity: loading ? 0.6 : 1, transition: "opacity 0.2s ease" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginBottom: 14 }}>
            <div style={statBox}>
              <span style={{ color: "#8aa2b2", fontSize: 11 }}>Live Price ({symbol})</span>
              <span style={{ fontSize: 18, fontWeight: 800, color: "#101912" }}>
                {formatPrice(result.price)}
              </span>
            </div>

            <div style={statBox}>
              <span style={{ color: "#8aa2b2", fontSize: 11 }}>Depth Proxy (15% Vol)</span>
              <span style={{ fontSize: 18, fontWeight: 800, color: "#6b9e75" }}>
                ${Math.round(result.liquidity).toLocaleString()}
              </span>
            </div>

            <div style={statBox}>
              <span style={{ color: "#8aa2b2", fontSize: 11 }}>Price Impact ($150K)</span>
              <span style={{ fontSize: 18, fontWeight: 800, color: "#101912" }}>
                {result.priceImpactPercent.toFixed(3)}%
              </span>
            </div>

            <div style={statBox}>
              <span style={{ color: "#8aa2b2", fontSize: 11 }}>
                Anomaly Status (Z: {result.outlier.zScore ?? 0})
              </span>
              <span style={{ fontSize: 18 }}>{getAnomalyBadge()}</span>
            </div>
          </div>

          {prices.length > 1 && (
            <div
              style={{
                background: "#ffffff",
                border: "1px solid #b2c8cd",
                borderRadius: 8,
                padding: "14px 16px",
                position: "relative",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, flexWrap: "wrap", gap: 8 }}>
                <div style={{ fontSize: 11, color: "#8aa2b2", fontWeight: 600 }}>
                  24h Hourly Klines ({prices.length} Binance Spot Candles)
                </div>
                <div style={{ display: "flex", gap: 12, fontSize: 11 }}>
                  <span style={{ color: "#8aa2b2" }}>
                    Low: <strong style={{ color: "#101912" }}>{formatPrice(minPrice)}</strong>
                  </span>
                  <span style={{ color: "#8aa2b2" }}>
                    High: <strong style={{ color: "#101912" }}>{formatPrice(maxPrice)}</strong>
                  </span>
                  <span style={{ color: isPositiveTrend ? "#6b9e75" : "#8aa2b2", fontWeight: 700 }}>
                    {isPositiveTrend ? "▲ Bullish" : "▼ Bearish"} Trajectory
                  </span>
                </div>
              </div>

              <div style={{ width: "100%", position: "relative", overflow: "hidden" }}>
                <svg
                  viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                  style={{ width: "100%", height: 130, display: "block", overflow: "visible" }}
                  onMouseLeave={() => setHoverIndex(null)}
                >
                  <defs>
                    <linearGradient id={`gradient-${gradientId}`} x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor={strokeColor} />
                      <stop offset="100%" stopColor={strokeColor} />
                    </linearGradient>
                    <linearGradient id={`area-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={strokeColor} stopOpacity="0.2" />
                      <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
                    </linearGradient>
                  </defs>

                  <line x1={paddingX} y1={paddingY} x2={svgWidth - paddingX} y2={paddingY} stroke="#b2c8cd" strokeDasharray="3 3" />
                  <line x1={paddingX} y1={svgHeight / 2} x2={svgWidth - paddingX} y2={svgHeight / 2} stroke="#b2c8cd" strokeDasharray="3 3" />
                  <line x1={paddingX} y1={svgHeight - paddingY} x2={svgWidth - paddingX} y2={svgHeight - paddingY} stroke="#b2c8cd" strokeDasharray="3 3" />

                  <path d={areaPath} fill={`url(#area-${gradientId})`} />
                  <path
                    d={linePath}
                    fill="none"
                    stroke={`url(#gradient-${gradientId})`}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />

                  {points.map((pt, i) => (
                    <g key={i}>
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r="12"
                        fill="transparent"
                        style={{ cursor: "pointer" }}
                        onMouseEnter={() => setHoverIndex(i)}
                      />
                      {hoverIndex === i && (
                        <>
                          <line
                            x1={pt.x}
                            y1={paddingY}
                            x2={pt.x}
                            y2={svgHeight - paddingY}
                            stroke="#b2c8cd"
                            strokeWidth="1"
                            strokeDasharray="2 2"
                          />
                          <circle cx={pt.x} cy={pt.y} r="5" fill="#ffffff" stroke={strokeColor} strokeWidth="3" />
                        </>
                      )}
                    </g>
                  ))}

                  {result.outlier.isOutlier && points[points.length - 1] && (
                    <circle
                      cx={points[points.length - 1]!.x}
                      cy={points[points.length - 1]!.y}
                      r="6"
                      fill="#8aa2b2"
                      stroke="#ffffff"
                      strokeWidth="2"
                    />
                  )}
                </svg>

                {hoveredPoint && (
                  <div
                    style={{
                      position: "absolute",
                      top: 4,
                      left: `calc(${(hoveredPoint.x / svgWidth) * 100}% - 70px)`,
                      pointerEvents: "none",
                      background: "#ffffff",
                      border: "1px solid #b2c8cd",
                      borderRadius: 6,
                      padding: "4px 8px",
                      fontSize: 11,
                      color: "#101912",
                      boxShadow: "0 4px 12px rgba(16, 25, 18, 0.08)",
                      whiteSpace: "nowrap",
                      zIndex: 10,
                    }}
                  >
                    <div style={{ color: "#101912", fontWeight: 700 }}>{formatPrice(hoveredPoint.price)}</div>
                    {hoveredPoint.sample?.timestamp && (
                      <div style={{ color: "#8aa2b2", fontSize: 10 }}>
                        {new Date(hoveredPoint.sample.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
