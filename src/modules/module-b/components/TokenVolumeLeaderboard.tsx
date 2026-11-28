"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import {
  BarChart3,
  Eye,
  TrendingUp,
  ChevronUp,
  ExternalLink,
  Activity,
  Layers,
  AlertCircle,
  RefreshCw,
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
import type { LeaderboardEntry } from "@/types/wallet-profiler";

interface LeaderboardApiResponse {
  ok: boolean;
  chain: string;
  source: string;
  totalVolume24hUsd: number;
  count: number;
  entries: LeaderboardEntry[];
  timestamp: number;
  error?: string;
}

function formatUsd(n: number): string {
  if (!Number.isFinite(n)) return "$0";
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  if (n === 0) return "$0";
  if (n < 0.01) return `$${n.toFixed(6)}`;
  if (n < 1) return `$${n.toFixed(4)}`;
  return `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

function formatShare(n: number): string {
  return n === 0 ? "0.0%" : `${n.toFixed(1)}%`;
}

function chainColor(chain: "solana" | "ethereum"): string {
  return chain === "solana" ? "#6b9e75" : "#8aa2b2";
}

function VolumeIntervalsChart({ asset }: { asset: LeaderboardEntry }) {
  const W = 480;
  const H = 220;
  const padX = 56;
  const padY = 20;
  const padBottom = 36;
  const intervals = [
    { label: "5m", volume: asset.volume5mUsd },
    { label: "1h", volume: asset.volume1hUsd },
    { label: "6h", volume: asset.volume6hUsd },
    { label: "24h", volume: asset.volume24hUsd },
  ];
  const maxVol = Math.max(...intervals.map((d) => d.volume), 1);
  const barW = Math.floor((W - padX * 2) / intervals.length) - 18;
  const accent = chainColor(asset.chain);

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full"
      style={{ maxHeight: 240 }}
      aria-label={`${asset.symbol} DexScreener volume intervals chart`}
    >
      {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
        const y = padY + (1 - frac) * (H - padY - padBottom);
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
            <text x={padX - 4} y={y + 4} textAnchor="end" fontSize="9" fill="#8aa2b2">
              {formatUsd(maxVol * frac)}
            </text>
          </g>
        );
      })}

      {intervals.map((d, i) => {
        const totalW = W - padX * 2;
        const slotW = totalW / intervals.length;
        const x = padX + i * slotW + (slotW - barW) / 2;
        const barH = (d.volume / maxVol) * (H - padY - padBottom);
        const y = padY + (H - padY - padBottom) - barH;

        return (
          <g key={d.label}>
            <rect
              x={x}
              y={padY}
              width={barW}
              height={H - padY - padBottom}
              rx="4"
              fill="#f6f9f6"
            />
            <rect
              x={x}
              y={barH > 0 ? y : H - padBottom}
              width={barW}
              height={barH > 0 ? barH : 0}
              rx="4"
              fill={accent}
            />
            <text
              x={x + barW / 2}
              y={H - padBottom + 14}
              textAnchor="middle"
              fontSize="10"
              fill="#101912"
            >
              {d.label}
            </text>
            <title>{`${d.label}: ${formatUsd(d.volume)}`}</title>
          </g>
        );
      })}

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

function DonutRing({ asset }: { asset: LeaderboardEntry }) {
  const r = 36;
  const cx = 48;
  const cy = 48;
  const strokeW = 10;
  const circ = 2 * Math.PI * r;
  const filled = (Math.min(100, asset.volumeSharePct) / 100) * circ;
  const accent = chainColor(asset.chain);

  return (
    <svg width={96} height={96} viewBox="0 0 96 96" className="shrink-0">
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="#f6f9f6" strokeWidth={strokeW} />
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke={accent}
        strokeWidth={strokeW}
        strokeDasharray={`${filled} ${circ - filled}`}
        strokeDashoffset={circ / 4}
        strokeLinecap="round"
      />
      <text x={cx} y={cy - 4} textAnchor="middle" fontSize="11" fontWeight="bold" fill="#101912">
        {formatShare(asset.volumeSharePct)}
      </text>
      <text x={cx} y={cy + 10} textAnchor="middle" fontSize="8" fill="#8aa2b2">
        24h Share
      </text>
    </svg>
  );
}

function ChartModalContent({
  asset,
  allEntries,
  onSelectAsset,
}: {
  asset: LeaderboardEntry;
  allEntries: LeaderboardEntry[];
  onSelectAsset?: (asset: LeaderboardEntry) => void;
}) {
  return (
    <div className="relative w-full max-w-2xl bg-[#ffffff] border border-[#b2c8cd] rounded-3xl shadow-xl overflow-hidden">
      <div className="flex items-center justify-between px-6 py-4 border-b border-[#b2c8cd] bg-[#f6f9f6]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30">
            {asset.symbol.slice(0, 3)}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <MorphingDialogTitle className="font-bold text-[#101912] text-base">
                {asset.symbol}
              </MorphingDialogTitle>
              <MorphingDialogSubtitle className="text-[#8aa2b2] text-xs">
                &mdash; {asset.name} ({asset.chain})
              </MorphingDialogSubtitle>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30">
                {asset.dexId}
              </span>
            </div>
            <p className="text-xs text-[#8aa2b2]">
              Live DexScreener Pair: {asset.pairAddress.slice(0, 8)}...{asset.pairAddress.slice(-6)}
            </p>
          </div>
        </div>
        <MorphingDialogClose className="p-2 rounded-xl text-[#8aa2b2] hover:text-[#101912] hover:bg-[#b2c8cd]/20 transition-colors cursor-pointer" />
      </div>

      <div className="grid grid-cols-3 divide-x divide-[#b2c8cd] border-b border-[#b2c8cd] bg-[#ffffff]">
        {[
          { label: "Live Price", value: formatUsd(asset.priceUsd) },
          { label: "24h Volume", value: formatUsd(asset.volume24hUsd) },
          { label: "Pool Liquidity", value: formatUsd(asset.liquidityUsd) },
        ].map((s) => (
          <div key={s.label} className="px-5 py-3 text-center">
            <div className="text-[11px] text-[#8aa2b2] font-medium mb-0.5">{s.label}</div>
            <div className="text-sm font-bold text-[#101912] font-mono">{s.value}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-4 p-6 bg-[#ffffff]">
        <div className="flex-1 w-full">
          <VolumeIntervalsChart asset={asset} />
        </div>
        <div className="flex flex-col items-center gap-1 shrink-0">
          <DonutRing asset={asset} />
          <span className="text-[11px] text-[#8aa2b2]">Volume Share</span>
          <span className="text-[10px] text-[#8aa2b2] font-mono">
            24h Txns: {asset.buys24h}B / {asset.sells24h}S
          </span>
        </div>
      </div>

      {onSelectAsset && (
        <div className="border-t border-[#b2c8cd] px-6 py-3 bg-[#ffffff]">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-[#8aa2b2] font-medium shrink-0">Switch token:</span>
            {allEntries.map((a) => (
              <button
                type="button"
                key={`${a.chain}-${a.tokenAddress}`}
                onClick={() => onSelectAsset(a)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                  a.tokenAddress === asset.tokenAddress && a.chain === asset.chain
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

      <div className="border-t border-[#b2c8cd] px-6 py-3 flex items-center justify-between bg-[#f6f9f6] flex-wrap gap-2">
        <div className="flex items-center gap-2 text-xs text-[#8aa2b2]">
          <Activity className="w-3.5 h-3.5" />
          <span>
            Rank #{asset.rank} · {asset.txCount24h.toLocaleString()} txns (24h) ·{" "}
            {formatShare(asset.volumeSharePct)} share
          </span>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={asset.dexUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#6b9e75]/15 border border-[#6b9e75]/30 text-[#6b9e75] text-xs font-semibold hover:bg-[#6b9e75] hover:text-[#ffffff] transition-colors"
          >
            <ExternalLink className="w-3 h-3" />
            DexScreener
          </a>
          <MorphingDialogClose className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#ffffff] border border-[#b2c8cd] hover:bg-[#b2c8cd]/20 text-[#101912] text-xs font-semibold transition-colors cursor-pointer">
            <Layers className="w-3.5 h-3.5" />
            Close
          </MorphingDialogClose>
        </div>
      </div>
    </div>
  );
}

function ChartModal({
  asset,
  allEntries,
  onClose,
  onSelectAsset,
}: {
  asset: LeaderboardEntry;
  allEntries: LeaderboardEntry[];
  onClose: () => void;
  onSelectAsset: (asset: LeaderboardEntry) => void;
}) {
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
      <ChartModalContent
        asset={asset}
        allEntries={allEntries}
        onSelectAsset={onSelectAsset}
      />
    </div>
  );
}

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

export function TokenVolumeLeaderboard() {
  const [chainFilter, setChainFilter] = useState<"all" | "solana" | "ethereum">("all");
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [totalVolume, setTotalVolume] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<LeaderboardEntry | null>(null);
  const [isChartVisible, setIsChartVisible] = useState(false);

  const loadLeaderboard = useCallback(async (targetChain: "all" | "solana" | "ethereum") => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/leaderboard?chain=${targetChain}`, {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => null)) as LeaderboardApiResponse | null;
      if (!res.ok || !json || !json.ok) {
        throw new Error(
          json?.error ?? `Leaderboard API returned HTTP ${res.status}`
        );
      }
      setEntries(json.entries ?? []);
      setTotalVolume(json.totalVolume24hUsd ?? 0);
    } catch (err) {
      setEntries([]);
      setTotalVolume(0);
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load live DexScreener leaderboard."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLeaderboard(chainFilter);
  }, [chainFilter, loadLeaderboard]);

  const openChart = useCallback((asset: LeaderboardEntry) => {
    setSelectedAsset(asset);
    setIsChartVisible(true);
  }, []);

  const closeChart = useCallback(() => {
    setIsChartVisible(false);
    setTimeout(() => setSelectedAsset(null), 200);
  }, []);

  const handleSelectAsset = useCallback((asset: LeaderboardEntry) => {
    setSelectedAsset(asset);
  }, []);

  return (
    <>
      <div className="rounded-3xl bg-[#ffffff] border border-[#b2c8cd] shadow-xs overflow-hidden">
        {/* Card Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-[#b2c8cd] bg-[#f6f9f6]">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-[#6b9e75]/15 border border-[#6b9e75]/30">
              <BarChart3 className="w-4 h-4 text-[#6b9e75]" />
            </div>
            <div>
              <h2 className="text-xs font-bold text-[#101912] tracking-widest uppercase">
                Live Token Volume Leaderboard (DexScreener)
              </h2>
              <p className="text-[11px] text-[#8aa2b2] mt-0.5">
                {loading ? (
                  "Fetching live DexScreener pools..."
                ) : error ? (
                  "DexScreener feed unavailable"
                ) : (
                  <>
                    24h Total:{" "}
                    <span className="text-[#6b9e75] font-semibold">
                      {formatUsd(totalVolume)}
                    </span>{" "}
                    · {entries.length} unique tokens · Powered by DexScreener Live API
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center bg-[#ffffff] border border-[#b2c8cd] rounded-xl p-1 text-xs">
              {(["all", "solana", "ethereum"] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setChainFilter(c)}
                  className={`px-2.5 py-1 rounded-lg font-semibold capitalize transition-colors cursor-pointer ${
                    chainFilter === c
                      ? "bg-[#6b9e75] text-[#ffffff]"
                      : "text-[#101912] hover:bg-[#b2c8cd]/20"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            {entries.length > 0 && (
              <button
                type="button"
                onClick={() => openChart(selectedAsset ?? entries[0]!)}
                className="hidden sm:flex items-center gap-1.5 text-xs font-semibold text-[#6b9e75] hover:underline transition-colors cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Inspect Pair
              </button>
            )}
          </div>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="p-6 space-y-3">
            {[...Array(5)].map((_, i) => (
              <div
                key={i}
                className="h-12 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd]/60 animate-pulse"
              />
            ))}
          </div>
        )}

        {/* Error State with Retry */}
        {!loading && error && (
          <div role="alert" className="p-6">
            <div className="p-4 rounded-2xl bg-[#fee2e2] border border-[#ef4444] text-[#991b1b] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Failed to load live DexScreener leaderboard</div>
                  <div className="text-xs mt-0.5">{error}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void loadLeaderboard(chainFilter)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#991b1b] text-[#ffffff] text-xs font-bold hover:opacity-90 cursor-pointer self-start sm:self-auto"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            </div>
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && entries.length === 0 && (
          <div className="p-8 text-center text-xs text-[#8aa2b2]">
            No liquid DexScreener pools returned for the selected chain.
          </div>
        )}

        {/* Live Data Table */}
        {!loading && !error && entries.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#b2c8cd] text-[#8aa2b2] font-semibold uppercase tracking-widest text-[10px]">
                    <th className="py-3 px-4 sm:px-5 w-10">#</th>
                    <th className="py-3 px-2">Asset / Pool</th>
                    <th className="py-3 px-3 text-right">Price</th>
                    <th className="py-3 px-3 text-right">24h Change</th>
                    <th className="py-3 px-3 text-right">24h Volume</th>
                    <th className="py-3 px-3 text-right hidden md:table-cell">Liquidity</th>
                    <th className="py-3 px-3 text-right">Share</th>
                    <th className="py-3 px-3 text-center">View</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#b2c8cd]/40">
                  {entries.map((asset) => {
                    const isActive =
                      selectedAsset?.tokenAddress === asset.tokenAddress &&
                      selectedAsset?.chain === asset.chain &&
                      isChartVisible;
                    const accent = chainColor(asset.chain);
                    const isPositive = asset.priceChange24h >= 0;

                    return (
                      <tr
                        key={`${asset.chain}-${asset.tokenAddress}`}
                        className={`transition-colors ${
                          isActive ? "bg-[#f6f9f6]" : "hover:bg-[#f6f9f6]"
                        }`}
                      >
                        <td className="py-3.5 px-4 sm:px-5">
                          <RankBadge rank={asset.rank} />
                        </td>

                        <td className="py-3.5 px-2">
                          <div className="flex items-center gap-2.5">
                            <div
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ background: accent }}
                            />
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-[#101912] text-sm">
                                  {asset.symbol}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-[#f6f9f6] border border-[#b2c8cd] text-[9px] font-mono uppercase text-[#8aa2b2]">
                                  {asset.chain === "solana" ? "SOL" : "ETH"} · {asset.dexId}
                                </span>
                              </div>
                              <span className="text-[#8aa2b2] text-[11px] hidden sm:inline">
                                {asset.name}
                              </span>
                            </div>
                            {isActive && (
                              <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30">
                                <ChevronUp className="w-2.5 h-2.5" />
                                Viewing
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono font-semibold text-[#101912]">
                          {formatUsd(asset.priceUsd)}
                        </td>

                        <td
                          className={`py-3.5 px-3 text-right font-mono font-semibold ${
                            isPositive ? "text-[#6b9e75]" : "text-[#8aa2b2]"
                          }`}
                        >
                          {isPositive ? "+" : ""}
                          {asset.priceChange24h.toFixed(2)}%
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono font-bold text-[#6b9e75]">
                          {formatUsd(asset.volume24hUsd)}
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono text-[#101912] hidden md:table-cell">
                          {formatUsd(asset.liquidityUsd)}
                        </td>

                        <td className="py-3.5 px-3 text-right">
                          <div className="flex flex-col items-end gap-1">
                            <span className="font-semibold font-mono text-[#101912]">
                              {formatShare(asset.volumeSharePct)}
                            </span>
                            <div className="w-14 h-1 rounded-full bg-[#f6f9f6] border border-[#b2c8cd] overflow-hidden hidden sm:block">
                              <div
                                className="h-full rounded-full transition-all duration-500"
                                style={{
                                  width: `${Math.min(100, asset.volumeSharePct)}%`,
                                  background: accent,
                                }}
                              />
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 text-center">
                          <MorphingDialog
                            transition={{
                              type: "spring",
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
                                  allEntries={entries}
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

            <div className="sm:hidden border-t border-[#b2c8cd] px-5 py-3 flex items-center justify-between">
              <span className="text-xs text-[#8aa2b2]">
                {selectedAsset ? `Viewing: ${selectedAsset.symbol}` : "Select an asset"}
              </span>
              <button
                type="button"
                onClick={() => openChart(selectedAsset ?? entries[0]!)}
                className="flex items-center gap-1 text-xs font-semibold text-[#6b9e75]"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                Open Chart
              </button>
            </div>
          </>
        )}
      </div>

      {isChartVisible && selectedAsset && (
        <ChartModal
          asset={selectedAsset}
          allEntries={entries}
          onClose={closeChart}
          onSelectAsset={handleSelectAsset}
        />
      )}
    </>
  );
}

export default TokenVolumeLeaderboard;
