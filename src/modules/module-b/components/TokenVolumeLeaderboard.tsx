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
import {
  MorphingDialog,
  MorphingDialogTrigger,
  MorphingDialogContainer,
  MorphingDialogContent,
  MorphingDialogClose,
  MorphingDialogTitle,
  MorphingDialogSubtitle,
} from "@/components/motion-primitives/morphing-dialog";

// ─── Data ────────────────────────────────────────────────────────────────────

interface AssetRow {
  rank: number;
  symbol: string;
  name: string;
  count: number;
  totalAmount: number;
  share: number;
  color: string;
  history: { label: string; volume: number }[];
}

const ASSETS: AssetRow[] = [
  {
    rank: 1,
    symbol: "WETH",
    name: "Wrapped Ether",
    count: 4,
    totalAmount: 960_000,
    share: 41.8,
    color: "#6b9e75",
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
    color: "#8aa2b2",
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
    color: "#6b9e75",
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
    color: "#8aa2b2",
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
    symbol: "SOL",
    name: "Solana",
    count: 1,
    totalAmount: 25_000,
    share: 1.1,
    color: "#b2c8cd",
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
    color: "#8aa2b2",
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
    color: "#b2c8cd",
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

// ─── Sparkline (pure SVG, light palette) ─────────────────────────────────────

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

// ─── Bar Chart (pure SVG, light palette) ─────────────────────────────────────

function BarChartView({ asset }: { asset: AssetRow }) {
  const W = 480,
    H = 220,
    padX = 48,
    padY = 20,
    padBottom = 36;
  const data = asset.history;
  const maxVol = Math.max(...data.map((d) => d.volume), 1);
  const barW = Math.floor((W - padX * 2) / data.length) - 6;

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
              stroke="#b2c8cd"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
            <text
              x={padX - 4}
              y={y + 4}
              textAnchor="end"
              fontSize="9"
              fill="#8aa2b2"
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
              fill="#f6f9f6"
            />
            {/* Value bar */}
            <rect
              x={x}
              y={barH > 0 ? y : H - padBottom}
              width={barW}
              height={barH > 0 ? barH : 0}
              rx="3"
              fill={asset.color}
            />
            {/* Day label */}
            <text
              x={x + barW / 2}
              y={H - padBottom + 14}
              textAnchor="middle"
              fontSize="10"
              fill="#101912"
            >
              {d.label}
            </text>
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
        stroke="#b2c8cd"
        strokeWidth="1"
      />
    </svg>
  );
}

// ─── Donut Share Ring (pure SVG, light palette) ──────────────────────────────

function DonutRing({ asset }: { asset: AssetRow }) {
  const r = 36,
    cx = 48,
    cy = 48,
    strokeW = 10;
  const circ = 2 * Math.PI * r;
  const filled = (asset.share / 100) * circ;

  return (
    <svg width={96} height={96} viewBox="0 0 96 96" className="shrink-0">
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="#f6f9f6" strokeWidth={strokeW} />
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
      />
      <text x={cx} y={cy - 4} textAnchor="middle" fontSize="11" fontWeight="bold" fill="#101912">
        {formatShare(asset.share)}
      </text>
      <text x={cx} y={cy + 10} textAnchor="middle" fontSize="8" fill="#8aa2b2">
        Share
      </text>
    </svg>
  );
}

// ─── Chart Modal & Morphing Content ──────────────────────────────────────────

interface ChartModalProps {
  asset: AssetRow;
  onClose: () => void;
  onSelectAsset: (asset: AssetRow) => void;
}

function ChartModalContent({
  asset,
  onClose,
  onSelectAsset,
}: {
  asset: AssetRow;
  onClose?: () => void;
  onSelectAsset?: (asset: AssetRow) => void;
}) {
  const totalWeekly = asset.history.reduce((s, d) => s + d.volume, 0);
  const peakDay = asset.history.reduce((a, b) => (b.volume > a.volume ? b : a));
  const avgDaily = totalWeekly / asset.history.length;

  return (
    <div className="relative w-full max-w-2xl bg-[#ffffff] border border-[#b2c8cd] rounded-3xl shadow-xl overflow-hidden">
      {/* Modal header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-[#b2c8cd] bg-[#f6f9f6]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30">
            {asset.symbol.slice(0, 2)}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <MorphingDialogTitle className="font-bold text-[#101912] text-base">{asset.symbol}</MorphingDialogTitle>
              <MorphingDialogSubtitle className="text-[#8aa2b2] text-xs">&mdash; {asset.name}</MorphingDialogSubtitle>
              <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30">
                Viewing
              </span>
            </div>
            <p className="text-xs text-[#8aa2b2]">7-Day Volume Distribution</p>
          </div>
        </div>
        <MorphingDialogClose className="p-2 rounded-xl text-[#8aa2b2] hover:text-[#101912] hover:bg-[#b2c8cd]/20 transition-colors cursor-pointer" />
      </div>

      {/* Summary stats strip */}
      <div className="grid grid-cols-3 divide-x divide-[#b2c8cd] border-b border-[#b2c8cd] bg-[#ffffff]">
        {[
          { label: "Total (7d)", value: formatUsd(totalWeekly) },
          { label: "Peak Day", value: `${peakDay.label}: ${formatUsd(peakDay.volume)}` },
          { label: "Avg / Day", value: formatUsd(avgDaily) },
        ].map((s) => (
          <div key={s.label} className="px-5 py-3 text-center">
            <div className="text-[11px] text-[#8aa2b2] font-medium mb-0.5">{s.label}</div>
            <div className="text-sm font-bold text-[#101912]">{s.value}</div>
          </div>
        ))}
      </div>

      {/* Bar chart + donut */}
      <div className="flex flex-col sm:flex-row items-center gap-4 p-6 bg-[#ffffff]">
        <div className="flex-1 w-full">
          <BarChartView asset={asset} />
        </div>
        <div className="flex flex-col items-center gap-1 shrink-0">
          <DonutRing asset={asset} />
          <span className="text-[11px] text-[#8aa2b2]">Market Share</span>
        </div>
      </div>

      {/* Asset switcher */}
      {onSelectAsset && (
        <div className="border-t border-[#b2c8cd] px-6 py-3 bg-[#ffffff]">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-[#8aa2b2] font-medium shrink-0">Switch asset:</span>
            {ASSETS.map((a) => (
              <button
                type="button"
                key={a.symbol}
                onClick={() => onSelectAsset(a)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                  a.symbol === asset.symbol
                    ? "bg-[#6b9e75] text-[#ffffff]"
                    : "bg-[#f6f9f6] text-[#101912] border border-[#b2c8cd] hover:bg-[#b2c8cd]/20"
                }`}
              >
                {a.symbol}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Footer actions */}
      <div className="border-t border-[#b2c8cd] px-6 py-3 flex items-center justify-between bg-[#f6f9f6]">
        <div className="flex items-center gap-2 text-xs text-[#8aa2b2]">
          <Activity className="w-3.5 h-3.5" />
          <span>Rank #{asset.rank} · {asset.count} transfers · {formatShare(asset.share)} of total volume</span>
        </div>
        <MorphingDialogClose className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#ffffff] border border-[#b2c8cd] hover:bg-[#b2c8cd]/20 text-[#101912] text-xs font-semibold transition-colors cursor-pointer">
          <Layers className="w-3.5 h-3.5" />
          Back to Leaderboard
        </MorphingDialogClose>
      </div>
    </div>
  );
}

function ChartModal({ asset, onClose, onSelectAsset }: ChartModalProps) {
  const backdropRef = useRef<HTMLDivElement>(null);
  const handleBackdrop = useCallback(
    (e: React.MouseEvent) => {
      if (e.target === backdropRef.current) onClose();
    },
    [onClose]
  );

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  return (
    <div
      ref={backdropRef}
      onClick={handleBackdrop}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#101912]/50 backdrop-blur-xs p-4"
    >
      <ChartModalContent asset={asset} onClose={onClose} onSelectAsset={onSelectAsset} />
    </div>
  );
}

// ─── Rank Badge ───────────────────────────────────────────────────────────────

function RankBadge({ rank }: { rank: number }) {
  const gold = rank === 1;
  const silver = rank === 2;
  const bronze = rank === 3;
  const cls = gold
    ? "text-[#6b9e75] bg-[#6b9e75]/10 border-[#6b9e75]/30 font-bold"
    : silver
    ? "text-[#101912] bg-[#b2c8cd]/20 border-[#b2c8cd] font-bold"
    : bronze
    ? "text-[#8aa2b2] bg-[#8aa2b2]/10 border-[#8aa2b2]/30 font-bold"
    : "text-[#8aa2b2] bg-[#f6f9f6] border-[#b2c8cd]";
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
    setTimeout(() => setSelectedAsset(null), 200);
  }, []);

  const handleSelectAsset = useCallback((asset: AssetRow) => {
    setSelectedAsset(asset);
  }, []);

  const totalVolume = ASSETS.reduce((s, a) => s + a.totalAmount, 0);

  return (
    <>
      {/* Leaderboard Card */}
      <div className="rounded-3xl bg-[#ffffff] border border-[#b2c8cd] shadow-xs overflow-hidden">
        {/* Card Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[#b2c8cd] bg-[#f6f9f6]">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-[#6b9e75]/15 border border-[#6b9e75]/30">
              <BarChart3 className="w-4 h-4 text-[#6b9e75]" />
            </div>
            <div>
              <h2 className="text-xs font-bold text-[#101912] tracking-widest uppercase">
                Token Asset Volume Leaderboard
              </h2>
              <p className="text-[11px] text-[#8aa2b2] mt-0.5">
                Total:{" "}
                <span className="text-[#6b9e75] font-semibold">
                  {formatUsd(totalVolume)}
                </span>{" "}
                · {ASSETS.length} assets
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openChart(selectedAsset ?? ASSETS[0])}
            className="hidden sm:flex items-center gap-1.5 text-xs font-semibold text-[#6b9e75] hover:underline transition-colors cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Click to Open Chart
          </button>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#b2c8cd] text-[#8aa2b2] font-semibold uppercase tracking-widest text-[10px]">
                <th className="py-3 px-4 sm:px-5 w-10">#</th>
                <th className="py-3 px-2">Asset</th>
                <th className="py-3 px-3 text-center">Count</th>
                <th className="py-3 px-3 text-right">Total Amount</th>
                <th className="py-3 px-3 text-right hidden md:table-cell">Trend</th>
                <th className="py-3 px-3 text-right">Share</th>
                <th className="py-3 px-3 text-center">View</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#b2c8cd]/40">
              {ASSETS.map((asset) => {
                const isActive = selectedAsset?.symbol === asset.symbol && isChartVisible;
                return (
                  <tr
                    key={asset.symbol}
                    className={`transition-colors ${
                      isActive
                        ? "bg-[#f6f9f6]"
                        : "hover:bg-[#f6f9f6]"
                    }`}
                  >
                    {/* Rank */}
                    <td className="py-3.5 px-4 sm:px-5">
                      <RankBadge rank={asset.rank} />
                    </td>

                    {/* Asset name */}
                    <td className="py-3.5 px-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: asset.color }}
                        />
                        <div>
                          <span className="font-bold text-[#101912] text-sm">{asset.symbol}</span>
                          <span className="text-[#8aa2b2] text-[11px] ml-1.5 hidden sm:inline">
                            {asset.name}
                          </span>
                        </div>
                        {isActive && (
                          <span
                            className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30"
                          >
                            <ChevronUp className="w-2.5 h-2.5" />
                            Viewing
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Count */}
                    <td className="py-3.5 px-3 text-center text-[#101912] font-mono font-semibold">
                      {asset.count}
                    </td>

                    {/* Total Amount */}
                    <td className="py-3.5 px-3 text-right font-mono font-bold text-[#6b9e75]">
                      {formatUsd(asset.totalAmount)}
                    </td>

                    {/* Sparkline Trend */}
                    <td className="py-3.5 px-3 text-right hidden md:table-cell">
                      <Sparkline data={asset.history.map((h) => h.volume)} color={asset.color} />
                    </td>

                    {/* Share */}
                    <td className="py-3.5 px-3 text-right">
                      <div className="flex flex-col items-end gap-1">
                        <span className="font-semibold font-mono text-[#101912]">
                          {formatShare(asset.share)}
                        </span>
                        <div className="w-14 h-1 rounded-full bg-[#f6f9f6] border border-[#b2c8cd] overflow-hidden hidden sm:block">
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

                    {/* View Button with MorphingDialog */}
                    <td className="py-3.5 px-3 text-center">
                      <MorphingDialog
                        transition={{
                          type: 'spring',
                          stiffness: 280,
                          damping: 24,
                        }}
                      >
                        <MorphingDialogTrigger
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                            isActive
                              ? "bg-[#6b9e75] text-[#ffffff] border-[#6b9e75]"
                              : "bg-[#6b9e75]/10 text-[#6b9e75] border-[#6b9e75]/30 hover:bg-[#6b9e75] hover:text-[#ffffff]"
                          }`}
                        >
                          {isActive ? (
                            <TrendingUp className="w-3 h-3" />
                          ) : (
                            <Eye className="w-3 h-3" />
                          )}
                          <span>{isActive ? "Live" : "View"}</span>
                        </MorphingDialogTrigger>
                        <MorphingDialogContainer>
                          <MorphingDialogContent className="relative w-full max-w-2xl bg-[#ffffff] border border-[#b2c8cd] rounded-3xl shadow-xl overflow-hidden p-0">
                            <ChartModalContent
                              asset={asset}
                              onSelectAsset={handleSelectAsset}
                            />
                          </MorphingDialogContent>
                        </MorphingDialogContainer>
                      </MorphingDialog>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile footer */}
        <div className="sm:hidden border-t border-[#b2c8cd] px-5 py-3 flex items-center justify-between">
          <span className="text-xs text-[#8aa2b2]">
            {selectedAsset ? `Viewing: ${selectedAsset.symbol}` : "Select an asset"}
          </span>
          <button
            type="button"
            onClick={() => openChart(selectedAsset ?? ASSETS[0])}
            className="flex items-center gap-1 text-xs font-semibold text-[#6b9e75]"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Open Chart
          </button>
        </div>
      </div>

      {/* Chart Modal */}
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

export default TokenVolumeLeaderboard;
