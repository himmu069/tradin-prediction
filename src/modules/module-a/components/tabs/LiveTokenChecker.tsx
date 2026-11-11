import React, { useState, useEffect, useCallback, useId } from 'react';
import { Btn } from '../Btn';
import { HonestBadge } from '../HonestBadge';
import { cyberCard, cyberTitle, statBox } from '../cyberStyles';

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
  anomalyStatus?: 'NORMAL' | 'ELEVATED' | 'VOLATILE';
  killSwitchActive: boolean;
  outlier: {
    isOutlier: boolean;
    zScore?: number;
    threshold?: number;
    status?: string;
  };
}

export const TOKEN_CONFIGS = [
  { symbol: 'BTC', label: 'BTC (Bitcoin)', pair: 'BTCUSDT', geckoId: 'bitcoin' },
  { symbol: 'ETH', label: 'ETH (Ethereum)', pair: 'ETHUSDT', geckoId: 'ethereum' },
  { symbol: 'SOL', label: 'SOL (Solana)', pair: 'SOLUSDT', geckoId: 'solana' },
  { symbol: 'BNB', label: 'BNB (BNB Chain)', pair: 'BNBUSDT', geckoId: 'binancecoin' },
] as const;

export type SupportedTokenSymbol = (typeof TOKEN_CONFIGS)[number]['symbol'];

export function LiveTokenChecker({ apiUrl }: LiveTokenCheckerProps): React.JSX.Element {
  const [symbol, setSymbol] = useState<SupportedTokenSymbol>('SOL');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<CheckLiveResponse | null>(null);
  const [history, setHistory] = useState<HistorySample[]>([]);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const gradientId = useId();

  const fetchTokenData = useCallback(async (targetSymbol: SupportedTokenSymbol) => {
    setLoading(true);
    try {
      const [liveRes, histRes] = await Promise.all([
        fetch(`${apiUrl}/api/volatility/check-live?symbol=${targetSymbol}`, { method: 'POST' }),
        fetch(`${apiUrl}/api/token/history?symbol=${targetSymbol}`),
      ]);

      if (liveRes.ok) {
        const liveData = (await liveRes.json()) as CheckLiveResponse;
        setResult(liveData);
      }
      if (histRes.ok) {
        const histData = (await histRes.json()) as { samples?: HistorySample[] };
        if (Array.isArray(histData.samples) && histData.samples.length > 0) {
          setHistory(histData.samples);
        }
      }
    } catch {
      // Fallback defaults in case of network throttle
    } finally {
      setLoading(false);
    }
  }, [apiUrl]);

  // Initial load on mount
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

  // Chart coordinate space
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

  const linePath = points.length > 0 ? `M ${points.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' L ')}` : '';
  const areaPath = points.length > 0 ? `${linePath} L ${svgWidth - paddingX},${svgHeight} L ${paddingX},${svgHeight} Z` : '';

  // Trend color determination
  const isPositiveTrend = prices.length > 1 ? prices[prices.length - 1]! >= prices[0]! : true;
  const strokeColor = isPositiveTrend ? '#34d399' : '#f43f5e';
  const startGradientColor = isPositiveTrend ? '#10b981' : '#f43f5e';
  const endGradientColor = isPositiveTrend ? '#06b6d4' : '#8b5cf6';

  const hoveredPoint = hoverIndex !== null && points[hoverIndex] ? points[hoverIndex] : null;

  const formatPrice = (val?: number): string => {
    if (val === undefined || isNaN(val)) return '$0.00';
    if (val >= 1000) {
      return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    return `$${val.toFixed(2)}`;
  };

  const getAnomalyBadge = () => {
    if (!result) return null;
    const status = result.anomalyStatus ?? (result.outlier.isOutlier ? 'VOLATILE' : 'NORMAL');
    if (status === 'NORMAL') {
      return <span style={{ color: '#34d399', fontWeight: 800 }}>NORMAL</span>;
    }
    if (status === 'ELEVATED') {
      return <span style={{ color: '#fbbf24', fontWeight: 800 }}>ELEVATED</span>;
    }
    return <span style={{ color: '#f87171', fontWeight: 800 }}>VOLATILE</span>;
  };

  return (
    <section style={cyberCard}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div style={cyberTitle}>LIVE TOKEN VOLATILITY AUDIT & SAMPLER</div>
        <HonestBadge type="LIVE" source="Binance Spot Klines + Volatility Engine" />
      </div>

      {/* Token Selector & Trigger Bar */}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
        <label htmlFor="token-symbol-select" style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>
          ASSET PAIR:
        </label>
        <select
          id="token-symbol-select"
          value={symbol}
          onChange={(e) => handleSymbolChange(e.target.value as SupportedTokenSymbol)}
          style={{
            background: '#0a0515',
            border: '1px solid #36225e',
            borderRadius: 6,
            color: '#ffffff',
            padding: '8px 14px',
            fontSize: 13,
            fontWeight: 700,
            minHeight: 44,
            cursor: 'pointer',
          }}
          aria-label="Select token asset for volatility audit"
        >
          {TOKEN_CONFIGS.map((t) => (
            <option key={t.symbol} value={t.symbol} style={{ background: '#1c1236' }}>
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
          <span style={{ fontSize: 11, color: '#94a3b8', marginLeft: 'auto' }}>
            24h Spread: <strong style={{ color: result.spread24h > 3.0 ? '#fbbf24' : '#38bdf8' }}>{result.spread24h.toFixed(2)}%</strong>
          </span>
        )}
      </div>

      {/* Metrics Row */}
      {result && (
        <div style={{ opacity: loading ? 0.6 : 1, transition: 'opacity 0.2s ease' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, marginBottom: 14 }}>
            <div style={statBox}>
              <span style={{ color: '#94a3b8', fontSize: 11 }}>Live Price ({symbol})</span>
              <span style={{ fontSize: 18, fontWeight: 800, color: '#38bdf8' }}>
                {formatPrice(result.price)}
              </span>
            </div>

            <div style={statBox}>
              <span style={{ color: '#94a3b8', fontSize: 11 }}>Pool Liquidity</span>
              <span style={{ fontSize: 18, fontWeight: 800, color: '#c084fc' }}>
                ${Math.round(result.liquidity).toLocaleString()}
              </span>
            </div>

            <div style={statBox}>
              <span style={{ color: '#94a3b8', fontSize: 11 }}>Price Impact</span>
              <span style={{ fontSize: 18, fontWeight: 800, color: result.priceImpactPercent > 0.05 ? '#fbbf24' : '#34d399' }}>
                {result.priceImpactPercent.toFixed(3)}%
              </span>
            </div>

            <div style={statBox}>
              <span style={{ color: '#94a3b8', fontSize: 11 }}>Anomaly Status</span>
              <span style={{ fontSize: 18 }}>
                {getAnomalyBadge()}
              </span>
            </div>
          </div>

          {/* Interactive Rolling History Sparkline / Chart */}
          {prices.length > 1 && (
            <div
              style={{
                background: '#090514',
                border: '1px solid #281a49',
                borderRadius: 8,
                padding: '14px 16px',
                position: 'relative',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                <div style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600 }}>
                  240-Sample Rolling History (24 points - Last 24 Hours)
                </div>
                <div style={{ display: 'flex', gap: 12, fontSize: 11 }}>
                  <span style={{ color: '#64748b' }}>
                    Low: <strong style={{ color: '#e2e8f0' }}>{formatPrice(minPrice)}</strong>
                  </span>
                  <span style={{ color: '#64748b' }}>
                    High: <strong style={{ color: '#e2e8f0' }}>{formatPrice(maxPrice)}</strong>
                  </span>
                  <span style={{ color: isPositiveTrend ? '#34d399' : '#f87171', fontWeight: 700 }}>
                    {isPositiveTrend ? '▲ Bullish' : '▼ Bearish'} Trajectory
                  </span>
                </div>
              </div>

              {/* Responsive SVG Chart */}
              <div style={{ width: '100%', position: 'relative', overflow: 'hidden' }}>
                <svg
                  viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                  style={{ width: '100%', height: 130, display: 'block', overflow: 'visible' }}
                  onMouseLeave={() => setHoverIndex(null)}
                >
                  <defs>
                    <linearGradient id={`gradient-${gradientId}`} x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor={startGradientColor} />
                      <stop offset="100%" stopColor={endGradientColor} />
                    </linearGradient>
                    <linearGradient id={`area-${gradientId}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={strokeColor} stopOpacity="0.25" />
                      <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
                    </linearGradient>
                  </defs>

                  {/* Horizontal Guideline Grids */}
                  <line x1={paddingX} y1={paddingY} x2={svgWidth - paddingX} y2={paddingY} stroke="#1f143d" strokeDasharray="3 3" />
                  <line x1={paddingX} y1={svgHeight / 2} x2={svgWidth - paddingX} y2={svgHeight / 2} stroke="#1f143d" strokeDasharray="3 3" />
                  <line x1={paddingX} y1={svgHeight - paddingY} x2={svgWidth - paddingX} y2={svgHeight - paddingY} stroke="#1f143d" strokeDasharray="3 3" />

                  {/* Shaded Area Under Curve */}
                  <path d={areaPath} fill={`url(#area-${gradientId})`} />

                  {/* Main Price Trend Stroke */}
                  <path
                    d={linePath}
                    fill="none"
                    stroke={`url(#gradient-${gradientId})`}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />

                  {/* Interactive Points and Hover Circles */}
                  {points.map((pt, i) => (
                    <g key={i}>
                      {/* Invisible wider target for comfortable hover */}
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r="12"
                        fill="transparent"
                        style={{ cursor: 'pointer' }}
                        onMouseEnter={() => setHoverIndex(i)}
                      />
                      {hoverIndex === i && (
                        <>
                          <line
                            x1={pt.x}
                            y1={paddingY}
                            x2={pt.x}
                            y2={svgHeight - paddingY}
                            stroke="#8b5cf6"
                            strokeWidth="1"
                            strokeDasharray="2 2"
                          />
                          <circle cx={pt.x} cy={pt.y} r="5" fill="#ffffff" stroke={strokeColor} strokeWidth="3" />
                        </>
                      )}
                    </g>
                  ))}

                  {/* Outlier Alert Indicator Point if Active */}
                  {result.outlier.isOutlier && points[points.length - 1] && (
                    <circle
                      cx={points[points.length - 1]!.x}
                      cy={points[points.length - 1]!.y}
                      r="6"
                      fill="#ef4444"
                      stroke="#ffffff"
                      strokeWidth="2"
                    />
                  )}
                </svg>

                {/* Floating Tooltip Pill */}
                {hoveredPoint && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 4,
                      left: `calc(${(hoveredPoint.x / svgWidth) * 100}% - 70px)`,
                      pointerEvents: 'none',
                      background: '#1c1236',
                      border: '1px solid #7c3aed',
                      borderRadius: 6,
                      padding: '4px 8px',
                      fontSize: 11,
                      color: '#ffffff',
                      boxShadow: '0 4px 12px rgba(0, 0, 0, 0.6)',
                      whiteSpace: 'nowrap',
                      zIndex: 10,
                    }}
                  >
                    <div style={{ color: '#c4b5fd', fontWeight: 700 }}>{formatPrice(hoveredPoint.price)}</div>
                    {hoveredPoint.sample?.timestamp && (
                      <div style={{ color: '#94a3b8', fontSize: 10 }}>
                        {new Date(hoveredPoint.sample.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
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
