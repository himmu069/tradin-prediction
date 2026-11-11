"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import {
  BarChart3,
  X,
  Eye,
  TrendingUp,
  ChevronUp,
  ExternalLink,
  Activity,
  Layers,
} from "lucide-react";

// ─── Data ────────────────────────────────────────────────────────────────────

interface AssetRow {
  rank: number;
  symbol: string;
  name: string;
  count: number;
  totalAmount: number;
  share: number;
  color: string; // chart accent colour per asset
  history: { label: string; volume: number }[]; // 7-point historical series
}

const ASSETS: AssetRow[] = [
  {
    rank: 1,
    symbol: "WETH",
    name: "Wrapped Ether",
    count: 4,
    totalAmount: 960_000,
    share: 41.8,
    color: "#6366F1",
    history: [
      { label: "Mon", volume: 110_000 },
      { label: "Tue", volume: 145_000 },
      { label: "Wed", volume: 200_000 },
      { label: "Thu", volume: 175_000 },
      { label: "Fri", volume: 220_000 },
      { label: "Sat", volume: 60_000 },
      { label: "Sun", volume: 50_000 },
    ],
  },
  {
    rank: 2,
    symbol: "USDC",
    name: "USD Coin",
    count: 9,
    totalAmount: 780_000,
    share: 33.9,
    color: "#2563EB",
    history: [
      { label: "Mon", volume: 90_000 },
      { label: "Tue", volume: 130_000 },
      { label: "Wed", volume: 160_000 },
      { label: "Thu", volume: 95_000 },
      { label: "Fri", volume: 185_000 },
      { label: "Sat", volume: 70_000 },
      { label: "Sun", volume: 50_000 },
    ],
  },
  {
    rank: 3,
    symbol: "USDT",
    name: "Tether USD",
    count: 4,
    totalAmount: 325_276,
    share: 14.2,
    color: "#10B981",
    history: [
      { label: "Mon", volume: 40_000 },
      { label: "Tue", volume: 55_000 },
      { label: "Wed", volume: 80_000 },
      { label: "Thu", volume: 65_000 },
      { label: "Fri", volume: 55_276 },
      { label: "Sat", volume: 20_000 },
      { label: "Sun", volume: 10_000 },
    ],
  },
  {
    rank: 4,
    symbol: "ETH",
    name: "Ether",
    count: 2,
    totalAmount: 268_000,
    share: 9.1,
    color: "#0EA5E9",
    history: [
      { label: "Mon", volume: 30_000 },
      { label: "Tue", volume: 48_000 },
      { label: "Wed", volume: 70_000 },
      { label: "Thu", volume: 55_000 },
      { label: "Fri", volume: 45_000 },
      { label: "Sat", volume: 12_000 },
      { label: "Sun", volume: 8_000 },
    ],
  },
  {
    rank: 5,
    symbol: "USD",
    name: "US Dollar",
    count: 1,
    totalAmount: 25_000,
    share: 1.1,
    color: "#F59E0B",
    history: [
      { label: "Mon", volume: 5_000 },
      { label: "Tue", volume: 8_000 },
      { label: "Wed", volume: 7_000 },
      { label: "Thu", volume: 3_000 },
      { label: "Fri", volume: 2_000 },
      { label: "Sat", volume: 0 },
      { label: "Sun", volume: 0 },
    ],
  },
  {
    rank: 6,
    symbol: "MINI",
    name: "Mini Token",
    count: 6,
    totalAmount: 1,
    share: 0.0,
    color: "#EC4899",
    history: [
      { label: "Mon", volume: 0 },
      { label: "Tue", volume: 1 },
      { label: "Wed", volume: 0 },
      { label: "Thu", volume: 0 },
      { label: "Fri", volume: 0 },
      { label: "Sat", volume: 0 },
      { label: "Sun", volume: 0 },
    ],
  },
  {
    rank: 7,
    symbol: "ME",
    name: "Magic Eden",
    count: 7,
    totalAmount: 0,
    share: 0.0,
    color: "#A78BFA",
    history: [
      { label: "Mon", volume: 0 },
      { label: "Tue", volume: 0 },
      { label: "Wed", volume: 0 },
      { label: "Thu", volume: 0 },
      { label: "Fri", volume: 0 },
      { label: "Sat", volume: 0 },
      { label: "Sun", volume: 0 },
    ],
  },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatUsd(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  if (n === 0) return "$0";
  if (n < 1) return `$${n.toFixed(2)}`;
  return `$${n.toLocaleString()}`;
}

function formatShare(n: number): string {
  return n === 0 ? "0.0%" : `${n.toFixed(1)}%`;
}

// ─── Sparkline (pure SVG, no dependency) ─────────────────────────────────────

function Sparkline({ data, color }: { data: number[]; color: string }) {
  const W = 80,
    H = 28,
    pad = 2;
  const max = Math.max(...data, 1);
  const pts = data.map((v, i) => {
    const x = pad + (i / (data.length - 1)) * (W - pad * 2);
    const y = H - pad - ((v / max) * (H - pad * 2));
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="shrink-0">
      <polyline
        points={pts.join(" ")}
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.85}
      />
      {/* Gradient fill */}
      <defs>
        <linearGradient id={`sg-${color.replace("#", "")}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.25" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon
        points={`${pts[0]} ${pts.join(" ")} ${(W - pad).toFixed(1)},${H} ${pad},${H}`}
        fill={`url(#sg-${color.replace("#", "")})`}
      />
    </svg>
  );
}

// ─── Bar Chart (pure SVG) ─────────────────────────────────────────────────────

function BarChartView({ asset }: { asset: AssetRow }) {
  const W = 480,
    H = 220,
    padX = 48,
    padY = 20,
    padBottom = 36;
  const data = asset.history;
  const maxVol = Math.max(...data.map((d) => d.volume), 1);
  const barW = Math.floor((W - padX * 2) / data.length) - 6;

  // Animated bars via CSS animation
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full"
      style={{ maxHeight: 240 }}
      aria-label={`${asset.symbol} volume bar chart`}
    >
      {/* Y-axis grid lines */}
      {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
        const y = padY + (1 - frac) * (H - padY - padBottom);
        const label = formatUsd(maxVol * frac);
        return (
          <g key={frac}>
            <line
              x1={padX}
              y1={y}
              x2={W - 8}
              y2={y}
              stroke="#1E293B"
              strokeWidth="1"
            />
            <text
              x={padX - 4}
              y={y + 4}
              textAnchor="end"
              fontSize="9"
              fill="#64748B"
            >
              {label}
            </text>
          </g>
        );
      })}

      {/* Bars */}
      {data.map((d, i) => {
        const totalW = W - padX * 2;
        const slotW = totalW / data.length;
        const x = padX + i * slotW + (slotW - barW) / 2;
        const barH = ((d.volume / maxVol) * (H - padY - padBottom));
        const y = padY + (H - padY - padBottom) - barH;

        return (
          <g key={d.label}>
            {/* Background track */}
            <rect
              x={x}
              y={padY}
              width={barW}
              height={H - padY - padBottom}
              rx="3"
              fill="#0F172A"
              opacity={0.6}
            />
            {/* Value bar */}
            <rect
              x={x}
              y={barH > 0 ? y : H - padBottom}
              width={barW}
              height={barH > 0 ? barH : 0}
              rx="3"
              fill={asset.color}
              opacity={0.85}
              style={{
                transformOrigin: `${x + barW / 2}px ${H - padBottom}px`,
              }}
            />
            {/* Day label */}
            <text
              x={x + barW / 2}
              y={H - padBottom + 14}
              textAnchor="middle"
              fontSize="10"
              fill="#94A3B8"
            >
              {d.label}
            </text>
            {/* Value on hover via title */}
            {d.volume > 0 && (
              <title>{`${d.label}: ${formatUsd(d.volume)}`}</title>
            )}
          </g>
        );
      })}

      {/* X-axis line */}
      <line
        x1={padX}
        y1={H - padBottom}
        x2={W - 8}
        y2={H - padBottom}
        stroke="#1E293B"
        strokeWidth="1"
      />
    </svg>
  );
}

// ─── Donut Share Ring ─────────────────────────────────────────────────────────

function DonutRing({ asset }: { asset: AssetRow }) {
  const r = 36,
    cx = 48,
    cy = 48,
    strokeW = 10;
  const circ = 2 * Math.PI * r;
  const filled = (asset.share / 100) * circ;

  return (
    <svg width={96} height={96} viewBox="0 0 96 96" className="shrink-0">
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="#1E293B" strokeWidth={strokeW} />
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke={asset.color}
        strokeWidth={strokeW}
        strokeDasharray={`${filled} ${circ - filled}`}
        strokeDashoffset={circ / 4}
        strokeLinecap="round"
        style={{ transition: "stroke-dasharray 0.6s ease" }}
      />
      <text x={cx} y={cy - 4} textAnchor="middle" fontSize="11" fontWeight="bold" fill="white">
        {formatShare(asset.share)}
      </text>
      <text x={cx} y={cy + 10} textAnchor="middle" fontSize="8" fill="#64748B">
        Share
      </text>
    </svg>
  );
}

// ─── Chart Modal ──────────────────────────────────────────────────────────────

interface ChartModalProps {
  asset: AssetRow;
  onClose: () => void;
  onSelectAsset: (asset: AssetRow) => void;
}

function ChartModal({ asset, onClose, onSelectAsset }: ChartModalProps) {
  // Close on backdrop click
  const backdropRef = useRef<HTMLDivElement>(null);
  const handleBackdrop = useCallback(
    (e: React.MouseEvent) => {
      if (e.target === backdropRef.current) onClose();
    },
    [onClose]
  );

  // Close on Escape key
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const totalWeekly = asset.history.reduce((s, d) => s + d.volume, 0);
  const peakDay = asset.history.reduce((a, b) => (b.volume > a.volume ? b : a));
  const avgDaily = totalWeekly / asset.history.length;

  return (
    <div
      ref={backdropRef}
      onClick={handleBackdrop}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in duration-150"
    >
      <div
        className="relative w-full max-w-2xl bg-[#0A0F1D] border border-slate-800 rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
        aria-label={`${asset.symbol} Volume Chart`}
      >
        {/* Modal header */}
        <div
          className="flex items-center justify-between px-6 py-4 border-b border-slate-800"
          style={{ background: `${asset.color}10` }}
        >
          <div className="flex items-center gap-3">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm"
              style={{ background: `${asset.color}22`, color: asset.color }}
            >
              {asset.symbol.slice(0, 2)}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-white text-base">{asset.symbol}</span>
                <span className="text-slate-400 text-xs">— {asset.name}</span>
                {/* Active indicator */}
                <span
                  className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                  style={{ background: `${asset.color}22`, color: asset.color }}
                >
                  <span className="w-1.5 h-1.5 rounded-full inline-block animate-pulse" style={{ background: asset.color }} />
                  Viewing
                </span>
              </div>
              <p className="text-xs text-slate-400">7-Day Volume Distribution</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close chart"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary stats strip */}
        <div className="grid grid-cols-3 divide-x divide-slate-800 border-b border-slate-800">
          {[
            { label: "Total (7d)", value: formatUsd(totalWeekly) },
            { label: "Peak Day", value: `${peakDay.label}: ${formatUsd(peakDay.volume)}` },
            { label: "Avg / Day", value: formatUsd(avgDaily) },
          ].map((s) => (
            <div key={s.label} className="px-5 py-3 text-center">
              <div className="text-[11px] text-slate-400 font-medium mb-0.5">{s.label}</div>
              <div className="text-sm font-bold text-white">{s.value}</div>
            </div>
          ))}
        </div>

        {/* Bar chart + donut */}
        <div className="flex flex-col sm:flex-row items-center gap-4 p-6">
          <div className="flex-1 w-full">
            <BarChartView asset={asset} />
          </div>
          <div className="flex flex-col items-center gap-1 shrink-0">
            <DonutRing asset={asset} />
            <span className="text-[11px] text-slate-400">Market Share</span>
          </div>
        </div>

        {/* Asset switcher */}
        <div className="border-t border-slate-800 px-6 py-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-slate-400 font-medium shrink-0">Switch asset:</span>
            {ASSETS.map((a) => (
              <button
                key={a.symbol}
                onClick={() => onSelectAsset(a)}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all"
                style={
                  a.symbol === asset.symbol
                    ? { background: `${a.color}30`, color: a.color, border: `1px solid ${a.color}50` }
                    : { background: "transparent", color: "#64748B", border: "1px solid #1E293B" }
                }
              >
                {a.symbol}
              </button>
            ))}
          </div>
        </div>

        {/* Footer actions */}
        <div className="border-t border-slate-800 px-6 py-3 flex items-center justify-between bg-[#080D1A]">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Activity className="w-3.5 h-3.5" />
            <span>Rank #{asset.rank} · {asset.count} transfers · {formatShare(asset.share)} of total volume</span>
          </div>
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors"
          >
            <Layers className="w-3.5 h-3.5" />
            Back to Leaderboard
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Rank Badge ───────────────────────────────────────────────────────────────

function RankBadge({ rank }: { rank: number }) {
  const gold = rank === 1;
  const silver = rank === 2;
  const bronze = rank === 3;
  const cls = gold
    ? "text-amber-400 bg-amber-400/10 border-amber-400/30"
    : silver
    ? "text-slate-300 bg-slate-300/10 border-slate-500/30"
    : bronze
    ? "text-orange-400 bg-orange-400/10 border-orange-400/30"
    : "text-slate-500 bg-slate-800/60 border-slate-700/40";
  return (
    <span
      className={`inline-flex items-center justify-center w-7 h-7 rounded-lg text-xs font-bold border ${cls}`}
    >
      {rank}
    </span>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function TokenVolumeLeaderboard() {
  const [selectedAsset, setSelectedAsset] = useState<AssetRow | null>(null);
  const [isChartVisible, setIsChartVisible] = useState(false);

  const openChart = useCallback((asset: AssetRow) => {
    setSelectedAsset(asset);
    setIsChartVisible(true);
  }, []);

  const closeChart = useCallback(() => {
    setIsChartVisible(false);
    // Keep selectedAsset so the closing animation sees the right data
    setTimeout(() => setSelectedAsset(null), 200);
  }, []);

  const handleSelectAsset = useCallback((asset: AssetRow) => {
    setSelectedAsset(asset);
  }, []);

  const totalVolume = ASSETS.reduce((s, a) => s + a.totalAmount, 0);

  return (
    <>
      {/* ── Leaderboard Card ── */}
      <div className="rounded-3xl bg-[#0F172A]/80 border border-slate-800 shadow-2xl backdrop-blur-xl overflow-hidden">
        {/* Card Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-800 bg-[#080D1A]/60">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-indigo-500/10 border border-indigo-500/20">
              <BarChart3 className="w-4 h-4 text-indigo-400" />
            </div>
            <div>
              <h2 className="text-xs font-bold text-white tracking-widest uppercase">
                Token Asset Volume Leaderboard
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Total:{" "}
                <span className="text-emerald-400 font-semibold">
                  {formatUsd(totalVolume)}
                </span>{" "}
                · {ASSETS.length} assets
              </p>
            </div>
          </div>

          {/* Click to Open Chart */}
          <button
            onClick={() => openChart(selectedAsset ?? ASSETS[0])}
            className="hidden sm:flex items-center gap-1.5 text-xs font-semibold text-sky-400 hover:text-sky-300 hover:underline transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Click to Open Chart
          </button>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800/80 text-slate-500 font-semibold uppercase tracking-widest text-[10px]">
                <th className="py-3 px-4 sm:px-5 w-10">#</th>
                <th className="py-3 px-2">Asset</th>
                <th className="py-3 px-3 text-center">Count</th>
                <th className="py-3 px-3 text-right">Total Amount</th>
                <th className="py-3 px-3 text-right hidden md:table-cell">Trend</th>
                <th className="py-3 px-3 text-right">Share</th>
                <th className="py-3 px-3 text-center">View</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {ASSETS.map((asset) => {
                const isActive = selectedAsset?.symbol === asset.symbol && isChartVisible;
                return (
                  <tr
                    key={asset.symbol}
                    className={`group transition-colors ${
                      isActive
                        ? "bg-slate-800/40"
                        : "hover:bg-slate-800/20"
                    }`}
                  >
                    {/* Rank */}
                    <td className="py-3.5 px-4 sm:px-5">
                      <RankBadge rank={asset.rank} />
                    </td>

                    {/* Asset name */}
                    <td className="py-3.5 px-2">
                      <div className="flex items-center gap-2.5">
                        {/* Color dot */}
                        <div
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: asset.color }}
                        />
                        <div>
                          <span className="font-bold text-white text-sm">{asset.symbol}</span>
                          <span className="text-slate-500 text-[11px] ml-1.5 hidden sm:inline">
                            {asset.name}
                          </span>
                        </div>
                        {/* Active badge */}
                        {isActive && (
                          <span
                            className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold"
                            style={{ background: `${asset.color}22`, color: asset.color }}
                          >
                            <ChevronUp className="w-2.5 h-2.5" />
                            Viewing
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Count */}
                    <td className="py-3.5 px-3 text-center text-slate-300 font-mono font-semibold">
                      {asset.count}
                    </td>

                    {/* Total Amount */}
                    <td className="py-3.5 px-3 text-right font-mono font-bold" style={{ color: "#00E699" }}>
                      {formatUsd(asset.totalAmount)}
                    </td>

                    {/* Sparkline Trend */}
                    <td className="py-3.5 px-3 text-right hidden md:table-cell">
                      <Sparkline data={asset.history.map((h) => h.volume)} color={asset.color} />
                    </td>

                    {/* Share */}
                    <td className="py-3.5 px-3 text-right">
                      <div className="flex flex-col items-end gap-1">
                        <span className="font-semibold font-mono" style={{ color: "#C084FC" }}>
                          {formatShare(asset.share)}
                        </span>
                        {/* Mini progress bar */}
                        <div className="w-14 h-1 rounded-full bg-slate-800 overflow-hidden hidden sm:block">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${asset.share}%`,
                              background: asset.color,
                            }}
                          />
                        </div>
                      </div>
                    </td>

                    {/* View Button */}
                    <td className="py-3.5 px-3 text-center">
                      <button
                        onClick={() => openChart(asset)}
                        aria-label={`View ${asset.symbol} chart`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold border transition-all duration-150 active:scale-95"
                        style={{
                          color: isActive ? "#fff" : "#0EA5E9",
                          borderColor: isActive ? asset.color : "#0EA5E950",
                          background: isActive ? asset.color : "#0EA5E908",
                        }}
                      >
                        {isActive ? (
                          <TrendingUp className="w-3 h-3" />
                        ) : (
                          <Eye className="w-3 h-3" />
                        )}
                        {isActive ? "Live" : "View"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile "Open Chart" footer strip */}
        <div className="sm:hidden border-t border-slate-800 px-5 py-3 flex items-center justify-between">
          <span className="text-xs text-slate-400">
            {selectedAsset ? `Viewing: ${selectedAsset.symbol}` : "Select an asset"}
          </span>
          <button
            onClick={() => openChart(selectedAsset ?? ASSETS[0])}
            className="flex items-center gap-1 text-xs font-semibold text-sky-400"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Open Chart
          </button>
        </div>
      </div>

      {/* ── Chart Modal ── */}
      {isChartVisible && selectedAsset && (
        <ChartModal
          asset={selectedAsset}
          onClose={closeChart}
          onSelectAsset={handleSelectAsset}
        />
      )}
    </>
  );
}

