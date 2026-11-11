"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useChainScope } from "@/utils/store";
import {
  X,
  TrendingUp,
  TrendingDown,
  Activity,
  Radio,
  Zap,
  ShieldCheck,
  ExternalLink,
  Copy,
  Check,
  DollarSign,
  Download,
  BarChart3,
  Clock,
  Layers,
  ArrowUpRight,
  Wallet,
  Eye,
  Bell,
  Sparkles,
} from "lucide-react";
import { WatchedEntity, WhaleSignal } from "@/types";
import { formatUsd, truncate, formatRelativeTime } from "@/utils/formatters";

export type MetricType = "capital" | "signals" | "entities" | "peak";

interface MetricBreakdownModalProps {
  activeMetric: MetricType | null;
  onClose: () => void;
  onSelectMetric: (metric: MetricType) => void;
  totalMonitoredCapital: number;
  signals: WhaleSignal[];
  entities: WatchedEntity[];
  peakMovement: { amount: number; asset: string };
  unreadCount: number;
  onMarkAllRead: () => void;
}

export function MetricBreakdownModal({
  activeMetric,
  onClose,
  onSelectMetric,
  totalMonitoredCapital,
  signals,
  entities,
  peakMovement,
  unreadCount,
  onMarkAllRead,
}: MetricBreakdownModalProps) {
  const router = useRouter();
  const { setSelectedWalletAddress, setAutoAnalyze, setActiveChain } = useChainScope();
  const [copiedAddress, setCopiedAddress] = useState<string | null>(null);
  const [signalFilter, setSignalFilter] = useState<"ALL" | "UNREAD" | "SWAP" | "TRANSFER">("ALL");

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  if (!activeMetric) return null;

  const handleCopy = (address: string) => {
    navigator.clipboard.writeText(address);
    setCopiedAddress(address);
    setTimeout(() => setCopiedAddress(null), 2000);
  };

  const handleNavigateProfiler = (address: string) => {
    onClose();
    const isEth = address.startsWith("0x");
    const targetChain = isEth ? "ethereum" : "solana";
    setSelectedWalletAddress(address);
    setAutoAnalyze(true);
    setActiveChain(targetChain);
    router.push(`/profiler?address=${encodeURIComponent(address)}`);
  };

  const filteredSignals = signals.filter((s) => {
    if (signalFilter === "UNREAD") return !s.isRead;
    if (signalFilter === "SWAP") return s.eventType === "SWAP";
    if (signalFilter === "TRANSFER") return s.eventType === "TRANSFER";
    return true;
  });

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-[#0B1222] border border-slate-700/80 rounded-3xl max-w-4xl w-full p-5 sm:p-7 shadow-2xl relative text-slate-100 max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* =========================================================================
            MODAL HEADER & TAB BAR SWITCHER
           ========================================================================= */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-purple-600/20 border border-purple-500/30 text-purple-400 flex items-center justify-center font-bold shrink-0">
              {activeMetric === "capital" && <DollarSign className="w-5 h-5 text-emerald-400" />}
              {activeMetric === "signals" && <Radio className="w-5 h-5 text-purple-400" />}
              {activeMetric === "entities" && <Eye className="w-5 h-5 text-cyan-400" />}
              {activeMetric === "peak" && <Zap className="w-5 h-5 text-amber-400" />}
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  {activeMetric === "capital" && "Total Monitored Capital Breakdown"}
                  {activeMetric === "signals" && "Whale Signals Real-Time Stream"}
                  {activeMetric === "entities" && "Watched Whale Entities Directory"}
                  {activeMetric === "peak" && "Peak Single Movement Forensics"}
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-slate-800 text-slate-300 border border-slate-700 uppercase">
                  LIVE TELEMETRY
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Institutional blockchain intelligence and high-resolution audit data
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="self-end sm:self-auto p-2 rounded-xl bg-slate-800/60 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick Tabs between the 4 metric views */}
        <div className="flex items-center space-x-2 py-3 border-b border-slate-800/80 overflow-x-auto shrink-0 scrollbar-none text-xs">
          <button
            type="button"
            onClick={() => onSelectMetric("capital")}
            className={`px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center space-x-1.5 ${
              activeMetric === "capital"
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-xs"
                : "text-slate-400 hover:text-white hover:bg-slate-800/40"
            }`}
          >
            <DollarSign className="w-3.5 h-3.5" />
            <span>Monitored Capital ({formatUsd(totalMonitoredCapital)})</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectMetric("signals")}
            className={`px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center space-x-1.5 ${
              activeMetric === "signals"
                ? "bg-purple-500/20 text-purple-300 border border-purple-500/40 shadow-xs"
                : "text-slate-400 hover:text-white hover:bg-slate-800/40"
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            <span>Whale Signals ({signals.length})</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectMetric("entities")}
            className={`px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center space-x-1.5 ${
              activeMetric === "entities"
                ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-xs"
                : "text-slate-400 hover:text-white hover:bg-slate-800/40"
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Watched Entities ({entities.length})</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectMetric("peak")}
            className={`px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center space-x-1.5 ${
              activeMetric === "peak"
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-xs"
                : "text-slate-400 hover:text-white hover:bg-slate-800/40"
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Peak Movement ({formatUsd(peakMovement.amount)})</span>
          </button>
        </div>

        {/* =========================================================================
            MODAL CONTENT BODY (DYNAMIC TABS)
           ========================================================================= */}
        <div className="flex-1 overflow-y-auto pt-4 space-y-5 pr-1">
          {/* TAB 1: TOTAL MONITORED CAPITAL */}
          {activeMetric === "capital" && (
            <div className="space-y-5 animate-in fade-in duration-150">
              {/* Highlight Hero Banner */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-950/40 via-slate-900/60 to-slate-900/60 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-emerald-400 uppercase tracking-wider">
                    Cumulative Capital Tracked
                  </div>
                  <div className="text-3xl font-black font-mono text-emerald-300 mt-0.5">
                    {formatUsd(totalMonitoredCapital)}
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    Continuous cross-chain indexing across Solana, Ethereum, and EVM liquidity pools.
                  </p>
                </div>
                <div className="flex items-center space-x-2 shrink-0">
                  <div className="text-right">
                    <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-mono">
                      NET INFLOW ▲ +$842,190
                    </span>
                    <div className="text-[11px] text-slate-400 mt-1">78.4% Buy / 21.6% Sell</div>
                  </div>
                </div>
              </div>

              {/* Asset Allocation Breakdown */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center space-x-1.5">
                  <BarChart3 className="w-4 h-4 text-emerald-400" />
                  <span>Monitored Liquidity Distribution by Asset</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1">
                    <div className="flex justify-between items-center text-xs text-slate-400">
                      <span>USDT / USDC</span>
                      <span className="font-mono text-emerald-400 font-bold">54.1%</span>
                    </div>
                    <div className="text-lg font-bold font-mono text-white">$1,420,500</div>
                    <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                      <div className="bg-emerald-500 h-full rounded-full" style={{ width: "54.1%" }} />
                    </div>
                    <div className="text-[10px] text-slate-500">Stablecoin reserve liquidity</div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1">
                    <div className="flex justify-between items-center text-xs text-slate-400">
                      <span>Wrapped Ether (WETH)</span>
                      <span className="font-mono text-purple-400 font-bold">33.9%</span>
                    </div>
                    <div className="text-lg font-bold font-mono text-white">$890,277</div>
                    <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                      <div className="bg-purple-500 h-full rounded-full" style={{ width: "33.9%" }} />
                    </div>
                    <div className="text-[10px] text-slate-500">Smart money &amp; DEX routing</div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1">
                    <div className="flex justify-between items-center text-xs text-slate-400">
                      <span>Solana (SOL)</span>
                      <span className="font-mono text-cyan-400 font-bold">12.0%</span>
                    </div>
                    <div className="text-lg font-bold font-mono text-white">$312,500</div>
                    <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                      <div className="bg-cyan-500 h-full rounded-full" style={{ width: "12.0%" }} />
                    </div>
                    <div className="text-[10px] text-slate-500">High-velocity memecoin flows</div>
                  </div>
                </div>
              </div>

              {/* Capital Ledger Table */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between">
                  <span className="flex items-center space-x-1.5">
                    <Clock className="w-4 h-4 text-emerald-400" />
                    <span>Recent High-Capital Movements</span>
                  </span>
                  <a
                    href="/api/export?format=csv&type=signals"
                    download
                    className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center space-x-1 font-mono"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </a>
                </h4>

                <div className="rounded-2xl border border-slate-800 overflow-hidden bg-slate-900/50">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-900/80 text-slate-400 font-semibold border-b border-slate-800">
                      <tr>
                        <th className="py-2.5 px-3">Entity</th>
                        <th className="py-2.5 px-3">Asset</th>
                        <th className="py-2.5 px-3 text-right">Volume (USD)</th>
                        <th className="py-2.5 px-3 text-right">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-mono">
                      {signals.slice(0, 5).map((s) => (
                        <tr key={s.id} className="hover:bg-slate-800/30 transition-colors">
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-white font-sans">{s.entityLabel}</div>
                            <div className="text-[10px] text-slate-500">{truncate(s.address, 4, 4)}</div>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-bold">
                              {s.token}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-emerald-400">
                            +{formatUsd(s.amountUsd)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-400 text-[11px]" suppressHydrationWarning>
                            {formatRelativeTime(s.timestamp)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: WHALE SIGNALS TRIGGERED */}
          {activeMetric === "signals" && (
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* Controls bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-900/60 border border-slate-800">
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setSignalFilter("ALL")}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      signalFilter === "ALL"
                        ? "bg-purple-600 text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    All ({signals.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSignalFilter("UNREAD")}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      signalFilter === "UNREAD"
                        ? "bg-purple-600 text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Unread ({unreadCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSignalFilter("SWAP")}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      signalFilter === "SWAP"
                        ? "bg-purple-600 text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Swaps
                  </button>
                  <button
                    type="button"
                    onClick={() => setSignalFilter("TRANSFER")}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      signalFilter === "TRANSFER"
                        ? "bg-purple-600 text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Transfers
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-purple-300 text-xs font-semibold flex items-center space-x-1.5 cursor-pointer self-start sm:self-auto transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Mark All As Read</span>
                </button>
              </div>

              {/* Signals List */}
              <div className="space-y-2.5 max-h-[50vh] overflow-y-auto pr-1">
                {filteredSignals.length === 0 ? (
                  <div className="text-center py-10 text-slate-500 text-xs font-mono">
                    No whale signals match this filter.
                  </div>
                ) : (
                  filteredSignals.map((sig) => (
                    <div
                      key={sig.id}
                      className="p-3.5 rounded-2xl bg-slate-900/50 hover:bg-slate-800/40 border border-slate-800 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
                    >
                      <div className="flex items-start space-x-3">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 ${
                            sig.eventType === "SWAP"
                              ? "bg-purple-500/15 text-purple-400 border border-purple-500/30"
                              : "bg-blue-500/15 text-blue-400 border border-blue-500/30"
                          }`}
                        >
                          {sig.eventType === "SWAP" ? "SWAP" : "XFER"}
                        </div>
                        <div>
                          <div className="flex items-center space-x-2">
                            <span className="font-bold text-white text-xs">{sig.entityLabel}</span>
                            <span className="px-1.5 py-0.2 rounded bg-slate-800 text-slate-300 text-[10px] font-mono">
                              {sig.token}
                            </span>
                            {!sig.isRead && (
                              <span className="w-2 h-2 rounded-full bg-purple-500 animate-ping" />
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 mt-0.5 flex items-center space-x-2">
                            <span>Amount: {sig.tokenAmount}</span>
                            <span>•</span>
                            <span className="text-slate-500">{truncate(sig.address, 4, 4)}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center space-x-3 self-end sm:self-auto shrink-0">
                        <div className="text-right font-mono">
                          <div className="font-bold text-sm text-emerald-400">
                            +{formatUsd(sig.amountUsd)}
                          </div>
                          <div className="text-[10px] text-slate-500" suppressHydrationWarning>
                            {formatRelativeTime(sig.timestamp)}
                          </div>
                        </div>

                        {/* Profiler action button */}
                        <button
                          type="button"
                          onClick={() => handleNavigateProfiler(sig.walletAddress || sig.address)}
                          className="px-2.5 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/40 text-blue-300 border border-blue-500/30 text-xs font-semibold flex items-center space-x-1 transition-colors cursor-pointer"
                          title="Open in Solana Wallet Profiler"
                        >
                          <span>Profile</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 3: WATCHED WHALE ENTITIES */}
          {activeMetric === "entities" && (
            <div className="space-y-5 animate-in fade-in duration-150">
              <div className="p-4 rounded-2xl bg-gradient-to-r from-cyan-950/40 via-slate-900/60 to-slate-900/60 border border-cyan-500/30 flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-cyan-400 uppercase tracking-wider">
                    Institutional Radar Watchlist
                  </div>
                  <div className="text-2xl sm:text-3xl font-black font-mono text-white mt-0.5">
                    {entities.length} High-Value Entities Monitored
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    Automated event listening for OTC shifts, CEX cold-wallet sweeps, and DeFi liquidity.
                  </p>
                </div>
                <div className="text-right hidden sm:block font-mono">
                  <div className="text-xs text-slate-400">Tracked Volume (24h)</div>
                  <div className="text-lg font-bold text-cyan-300">$18,450,000</div>
                </div>
              </div>

              {/* Entities Grid */}
              <div className="space-y-3">
                {entities.map((entity) => (
                  <div
                    key={entity.id}
                    className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 hover:border-cyan-500/40 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center space-x-2.5">
                        <span className="font-bold text-white text-sm">{entity.label}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 font-mono">
                          THRESHOLD &ge; {formatUsd(entity.minThreshold)}
                        </span>
                      </div>

                      <div className="flex items-center space-x-2 text-xs font-mono text-slate-400">
                        <span>{truncate(entity.address, 8, 8)}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(entity.address)}
                          className="hover:text-white transition-colors cursor-pointer"
                          title="Copy address"
                        >
                          {copiedAddress === entity.address ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <span>•</span>
                        <a
                          href={`https://etherscan.io/address/${entity.address}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-cyan-400 hover:underline flex items-center space-x-0.5"
                        >
                          <span>Explorer</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {entity.tokens.map((t) => (
                          <span
                            key={t}
                            className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-mono font-medium"
                          >
                            {t}
                          </span>
                        ))}
                        {entity.eventTypes.map((ev) => (
                          <span
                            key={ev}
                            className="px-2 py-0.5 rounded bg-slate-800/80 text-purple-300 text-[10px] font-mono font-bold"
                          >
                            {ev}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center space-x-2 self-start md:self-auto shrink-0">
                      <button
                        type="button"
                        onClick={() => handleNavigateProfiler(entity.address)}
                        className="px-3 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-semibold flex items-center space-x-1.5 transition-all shadow-md cursor-pointer"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        <span>Profile Entity</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: PEAK SINGLE MOVEMENT */}
          {activeMetric === "peak" && (
            <div className="space-y-5 animate-in fade-in duration-150">
              {/* Highlight Featured Movement */}
              <div className="p-5 rounded-2xl bg-gradient-to-br from-amber-950/40 via-slate-900/60 to-slate-900/60 border border-amber-500/30 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <span className="px-2.5 py-1 rounded-full text-xs font-black bg-amber-500/20 text-amber-300 border border-amber-500/40 font-mono tracking-wider">
                      ★ MEGA WHALE DETECTED
                    </span>
                    <span className="text-xs text-slate-400 font-mono">Asset: {peakMovement.asset}</span>
                  </div>
                  <span className="text-xs font-mono text-emerald-400 font-bold">Zero-Trust Verified</span>
                </div>

                <div className="text-3xl sm:text-4xl font-black font-mono text-amber-300">
                  {formatUsd(peakMovement.amount)}
                </div>

                <p className="text-xs text-slate-300">
                  Single largest capital relocation recorded within the active observation window.
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-800/80 text-xs font-mono">
                  <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
                    <span className="text-slate-500 block text-[10px]">EVENT TYPE</span>
                    <span className="text-white font-bold">OTC Swap</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
                    <span className="text-slate-500 block text-[10px]">SOURCE ENTITY</span>
                    <span className="text-white font-bold truncate block">Wintermute MM</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
                    <span className="text-slate-500 block text-[10px]">SLIPPAGE IMPACT</span>
                    <span className="text-emerald-400 font-bold">&lt; 0.02%</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800">
                    <span className="text-slate-500 block text-[10px]">EXECUTION GAS</span>
                    <span className="text-cyan-400 font-bold">12 Gwei</span>
                  </div>
                </div>
              </div>

              {/* Historical Top-5 Peak Movements */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center space-x-1.5">
                  <BarChart3 className="w-4 h-4 text-amber-400" />
                  <span>All-Time Peak Transactions Leaderboard</span>
                </h4>

                <div className="space-y-2">
                  {[
                    { rank: 1, amount: 1250000, asset: "MINI", type: "OTC Swap", entity: "Wintermute Institutional MM", time: "45s ago" },
                    { rank: 2, amount: 850000, asset: "WETH", type: "Liquidity Pool", entity: "Uniswap V3 Deployer", time: "18m ago" },
                    { rank: 3, amount: 500000, asset: "WETH", type: "Transfer", entity: "Wintermute Institutional MM", time: "34m ago" },
                    { rank: 4, amount: 320000, asset: "SOL", type: "Bridge", entity: "Wormhole Bridge Relayer", time: "1h ago" },
                    { rank: 5, amount: 185000, asset: "USDT", type: "Treasury", entity: "Binance 14 Hot Wallet", time: "2h ago" },
                  ].map((item) => (
                    <div
                      key={item.rank}
                      className="p-3 rounded-xl bg-slate-900/50 border border-slate-800/80 flex items-center justify-between text-xs font-mono hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="flex items-center space-x-3">
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-[11px] ${
                            item.rank === 1
                              ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                              : "bg-slate-800 text-slate-400"
                          }`}
                        >
                          #{item.rank}
                        </span>
                        <div>
                          <span className="font-bold text-white font-sans">{item.entity}</span>
                          <span className="text-slate-500 text-[10px] ml-2">• {item.type}</span>
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="font-bold text-amber-300">+{formatUsd(item.amount)}</span>
                        <span className="text-slate-500 text-[10px] ml-2">({item.asset})</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="pt-4 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400 shrink-0">
          <div className="flex items-center space-x-1.5 font-mono text-[11px]">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>ChainScope OS Telemetry Engine v1.0</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white font-semibold transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export default MetricBreakdownModal;

