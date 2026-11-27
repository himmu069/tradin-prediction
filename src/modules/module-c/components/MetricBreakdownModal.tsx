"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "motion/react";
import { useChainScope } from "@/utils/store";
import {
  X,
  TrendingUp,
  Activity,
  Radio,
  Zap,
  DollarSign,
  Download,
  BarChart3,
  Clock,
  Layers,
  ArrowUpRight,
  Eye,
  Check,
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
  const [signalFilter, setSignalFilter] = useState<"ALL" | "UNREAD" | "SWAP" | "TRANSFER">("ALL");

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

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
    <AnimatePresence>
      {activeMetric && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 bg-[#101912]/50 backdrop-blur-xs"
          />
          <motion.div
            layoutId={`dialog-metric-${activeMetric}`}
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 300, damping: 26 }}
            className="bg-[#ffffff] border border-[#b2c8cd] rounded-3xl max-w-4xl w-full p-5 sm:p-7 shadow-xl relative text-[#101912] max-h-[90vh] flex flex-col overflow-hidden z-10"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#b2c8cd] shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-[#6b9e75]/15 border border-[#6b9e75]/30 text-[#6b9e75] flex items-center justify-center font-bold shrink-0">
              {activeMetric === "capital" && <DollarSign className="w-5 h-5 text-[#6b9e75]" />}
              {activeMetric === "signals" && <Radio className="w-5 h-5 text-[#6b9e75]" />}
              {activeMetric === "entities" && <Eye className="w-5 h-5 text-[#6b9e75]" />}
              {activeMetric === "peak" && <Zap className="w-5 h-5 text-[#6b9e75]" />}
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base sm:text-lg font-bold text-[#101912] tracking-tight">
                  {activeMetric === "capital" && "Total Monitored Capital Breakdown"}
                  {activeMetric === "signals" && "Whale Signals Real-Time Stream"}
                  {activeMetric === "entities" && "Watched Whale Entities Directory"}
                  {activeMetric === "peak" && "Peak Single Movement Forensics"}
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#b2c8cd]/20 text-[#101912] border border-[#b2c8cd] uppercase">
                  LIVE TELEMETRY
                </span>
              </div>
              <p className="text-xs text-[#8aa2b2]">
                Institutional blockchain intelligence and high-resolution audit data
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="self-end sm:self-auto p-2 rounded-xl bg-[#f6f9f6] hover:bg-[#b2c8cd]/20 border border-[#b2c8cd] text-[#8aa2b2] hover:text-[#101912] transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick Tabs between the 4 metric views */}
        <div className="flex items-center space-x-2 py-3 border-b border-[#b2c8cd] overflow-x-auto shrink-0 scrollbar-none text-xs">
          <button
            type="button"
            onClick={() => onSelectMetric("capital")}
            className={`px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center space-x-1.5 ${
              activeMetric === "capital"
                ? "bg-[#6b9e75] text-[#ffffff] shadow-xs"
                : "text-[#101912] hover:bg-[#b2c8cd]/20"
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
                ? "bg-[#6b9e75] text-[#ffffff] shadow-xs"
                : "text-[#101912] hover:bg-[#b2c8cd]/20"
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
                ? "bg-[#6b9e75] text-[#ffffff] shadow-xs"
                : "text-[#101912] hover:bg-[#b2c8cd]/20"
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
                ? "bg-[#6b9e75] text-[#ffffff] shadow-xs"
                : "text-[#101912] hover:bg-[#b2c8cd]/20"
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Peak Movement ({formatUsd(peakMovement.amount)})</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto pt-4 space-y-5 pr-1">
          {/* TAB 1: TOTAL MONITORED CAPITAL */}
          {activeMetric === "capital" && (
            <div className="space-y-5">
              <div className="p-4 rounded-2xl bg-[#f6f9f6] border border-[#b2c8cd] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-[#6b9e75] uppercase tracking-wider">
                    Cumulative Capital Tracked
                  </div>
                  <div className="text-3xl font-black font-mono text-[#101912] mt-0.5">
                    {formatUsd(totalMonitoredCapital)}
                  </div>
                  <p className="text-xs text-[#8aa2b2] mt-1">
                    Continuous cross-chain indexing across Solana, Ethereum, and EVM liquidity pools.
                  </p>
                </div>
                <div className="flex items-center space-x-2 shrink-0">
                  <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30 font-mono">
                    NET INFLOW ▲ +$842,190
                  </span>
                </div>
              </div>

              {/* Asset Allocation Breakdown */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-[#101912] uppercase tracking-wider flex items-center space-x-1.5">
                  <BarChart3 className="w-4 h-4 text-[#6b9e75]" />
                  <span>Monitored Liquidity Distribution by Asset</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] space-y-1">
                    <div className="flex justify-between items-center text-xs text-[#8aa2b2]">
                      <span>USDT / USDC</span>
                      <span className="font-mono text-[#6b9e75] font-bold">54.1%</span>
                    </div>
                    <div className="text-lg font-bold font-mono text-[#101912]">$1,420,500</div>
                    <div className="w-full bg-[#b2c8cd]/40 h-1.5 rounded-full overflow-hidden">
                      <div className="bg-[#6b9e75] h-full rounded-full" style={{ width: "54.1%" }} />
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] space-y-1">
                    <div className="flex justify-between items-center text-xs text-[#8aa2b2]">
                      <span>Wrapped Ether (WETH)</span>
                      <span className="font-mono text-[#6b9e75] font-bold">33.9%</span>
                    </div>
                    <div className="text-lg font-bold font-mono text-[#101912]">$890,277</div>
                    <div className="w-full bg-[#b2c8cd]/40 h-1.5 rounded-full overflow-hidden">
                      <div className="bg-[#6b9e75] h-full rounded-full" style={{ width: "33.9%" }} />
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] space-y-1">
                    <div className="flex justify-between items-center text-xs text-[#8aa2b2]">
                      <span>Solana (SOL)</span>
                      <span className="font-mono text-[#6b9e75] font-bold">12.0%</span>
                    </div>
                    <div className="text-lg font-bold font-mono text-[#101912]">$312,500</div>
                    <div className="w-full bg-[#b2c8cd]/40 h-1.5 rounded-full overflow-hidden">
                      <div className="bg-[#6b9e75] h-full rounded-full" style={{ width: "12.0%" }} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Capital Ledger Table */}
              <div className="space-y-3">
                <div className="rounded-2xl border border-[#b2c8cd] overflow-hidden bg-[#ffffff]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#f6f9f6] text-[#8aa2b2] font-semibold border-b border-[#b2c8cd]">
                      <tr>
                        <th className="py-2.5 px-3">Entity</th>
                        <th className="py-2.5 px-3">Asset</th>
                        <th className="py-2.5 px-3 text-right">Volume (USD)</th>
                        <th className="py-2.5 px-3 text-right">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#b2c8cd]/40 font-mono">
                      {signals.slice(0, 5).map((s) => (
                        <tr key={s.id} className="hover:bg-[#f6f9f6] transition-colors">
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-[#101912] font-sans">{s.entityLabel}</div>
                            <div className="text-[10px] text-[#8aa2b2]">{truncate(s.address, 4, 4)}</div>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="px-1.5 py-0.5 rounded bg-[#f6f9f6] border border-[#b2c8cd] text-[#101912] text-[10px] font-bold">
                              {s.token}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-[#6b9e75]">
                            +{formatUsd(s.amountUsd)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-[#8aa2b2] text-[11px]" suppressHydrationWarning>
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
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#f6f9f6] border border-[#b2c8cd]">
                <div className="flex items-center space-x-2">
                  {(["ALL", "UNREAD", "SWAP", "TRANSFER"] as const).map((filter) => (
                    <button
                      key={filter}
                      type="button"
                      onClick={() => setSignalFilter(filter)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                        signalFilter === filter
                          ? "bg-[#6b9e75] text-[#ffffff]"
                          : "text-[#101912] hover:bg-[#b2c8cd]/20"
                      }`}
                    >
                      {filter}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="px-3 py-1.5 rounded-xl bg-[#ffffff] hover:bg-[#b2c8cd]/20 border border-[#b2c8cd] text-[#101912] text-xs font-semibold flex items-center space-x-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5 text-[#6b9e75]" />
                  <span>Mark All As Read</span>
                </button>
              </div>

              {/* Signals List */}
              <div className="space-y-2.5 max-h-[50vh] overflow-y-auto pr-1">
                {filteredSignals.length === 0 ? (
                  <div className="text-center py-10 text-[#8aa2b2] text-xs font-mono">
                    No whale signals match this filter.
                  </div>
                ) : (
                  filteredSignals.map((sig) => (
                    <div
                      key={sig.id}
                      className="p-3.5 rounded-2xl bg-[#ffffff] hover:bg-[#f6f9f6] border border-[#b2c8cd] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start space-x-3">
                        <div className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30">
                          {sig.eventType === "SWAP" ? "SWAP" : "XFER"}
                        </div>
                        <div>
                          <div className="flex items-center space-x-2">
                            <span className="font-bold text-[#101912] text-xs">{sig.entityLabel}</span>
                            <span className="px-1.5 py-0.2 rounded bg-[#f6f9f6] border border-[#b2c8cd] text-[#101912] text-[10px] font-mono">
                              {sig.token}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-[#8aa2b2] mt-0.5 flex items-center space-x-2">
                            <span>Amount: {sig.tokenAmount}</span>
                            <span>•</span>
                            <span>{truncate(sig.address, 4, 4)}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center space-x-3 self-end sm:self-auto shrink-0">
                        <div className="text-right font-mono">
                          <div className="font-bold text-sm text-[#6b9e75]">
                            +{formatUsd(sig.amountUsd)}
                          </div>
                          <div className="text-[10px] text-[#8aa2b2]" suppressHydrationWarning>
                            {formatRelativeTime(sig.timestamp)}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleNavigateProfiler(sig.walletAddress || sig.address)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#6b9e75]/15 hover:bg-[#6b9e75] text-[#6b9e75] hover:text-[#ffffff] border border-[#6b9e75]/30 text-xs font-semibold flex items-center space-x-1 transition-colors cursor-pointer"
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
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[#f6f9f6] border border-[#b2c8cd] flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-[#6b9e75] uppercase tracking-wider">
                    Institutional Radar Watchlist
                  </div>
                  <div className="text-2xl font-black font-mono text-[#101912] mt-0.5">
                    {entities.length} High-Value Entities Monitored
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                {entities.map((entity) => (
                  <div
                    key={entity.id}
                    className="p-4 rounded-2xl bg-[#ffffff] border border-[#b2c8cd] hover:border-[#6b9e75] transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2.5">
                        <span className="font-bold text-[#101912] text-sm">{entity.label}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30 font-mono">
                          THRESHOLD &ge; {formatUsd(entity.minThreshold)}
                        </span>
                      </div>
                      <div className="text-xs font-mono text-[#8aa2b2]">
                        {truncate(entity.address, 8, 8)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: PEAK MOVEMENT */}
          {activeMetric === "peak" && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[#f6f9f6] border border-[#b2c8cd]">
                <div className="text-xs font-semibold text-[#6b9e75] uppercase tracking-wider">
                  Peak Single Movement
                </div>
                <div className="text-3xl font-black font-mono text-[#101912] mt-0.5">
                  {formatUsd(peakMovement.amount)}
                </div>
                <p className="text-xs text-[#8aa2b2] mt-1">
                  Single largest transfer detected in the current monitoring window ({peakMovement.asset}).
                </p>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  )}
</AnimatePresence>
  );
}

export default MetricBreakdownModal;
