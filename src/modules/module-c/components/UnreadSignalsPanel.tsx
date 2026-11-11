"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useChainScope } from "@/utils/store";
import {
  Bell,
  Check,
  CheckCheck,
  ExternalLink,
  Copy,
  X,
  Filter,
  Flame,
  Zap,
  TrendingUp,
  ArrowUpRight,
  ShieldAlert,
} from "lucide-react";
import { WhaleSignal } from "@/types";
import { formatUsd, truncate, formatRelativeTime } from "@/utils/formatters";

export interface UnreadSignalsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  signals: WhaleSignal[];
  onMarkAllRead: () => void;
  onToggleSignalRead: (id: string) => void;
}

type FilterCategory = "All" | "Accumulation" | "DEX Swaps" | "CEX Outflow";

export function UnreadSignalsPanel({
  isOpen,
  onClose,
  signals,
  onMarkAllRead,
  onToggleSignalRead,
}: UnreadSignalsPanelProps) {
  const router = useRouter();
  const { setSelectedWalletAddress, setAutoAnalyze, setActiveChain } = useChainScope();
  const [activeFilter, setActiveFilter] = useState<FilterCategory>("All");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const handleProfile = (targetAddress: string) => {
    onClose();
    const isEth = targetAddress.startsWith("0x");
    const targetChain = isEth ? "ethereum" : "solana";
    setSelectedWalletAddress(targetAddress);
    setAutoAnalyze(true);
    setActiveChain(targetChain);
    router.push(`/profiler?address=${encodeURIComponent(targetAddress)}`);
  };

  // Close on Escape key press
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    // Delay slightly to prevent the toggle button click from immediately triggering outside click
    const timer = setTimeout(() => {
      document.addEventListener("mousedown", handleClickOutside);
    }, 10);

    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopy = (e: React.MouseEvent, text: string, id: string) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const unreadCount = signals.filter((s) => !s.isRead).length;

  // Filter signals based on active chip
  const filteredSignals = signals.filter((s) => {
    if (activeFilter === "All") return true;
    if (activeFilter === "Accumulation") {
      return (
        s.category === "Accumulation" ||
        s.severityTag === "Aggressive Inflow" ||
        s.severityTag === "Liquidity Add" ||
        s.eventType === "POOL"
      );
    }
    if (activeFilter === "DEX Swaps") {
      return (
        s.category === "DEX Swaps" ||
        s.severityTag === "DEX Swap" ||
        s.eventType === "SWAP"
      );
    }
    if (activeFilter === "CEX Outflow") {
      return (
        s.category === "CEX Outflow" ||
        s.severityTag === "CEX Outflow" ||
        (s.eventType === "TRANSFER" && s.entityLabel.includes("Binance")) ||
        s.entityLabel.includes("Kraken")
      );
    }
    return true;
  });

  // Severity Tag styling helper
  const getSeverityBadge = (tag?: string, eventType?: string) => {
    const label = tag || eventType || "Signal";
    if (label.includes("Mega Whale") || label.includes("Mega")) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black tracking-wide bg-amber-500/20 text-amber-300 border border-amber-500/40 uppercase">
          <Zap className="w-2.5 h-2.5 text-amber-400 fill-amber-400" />
          {label}
        </span>
      );
    }
    if (label.includes("Inflow") || label.includes("Accumulation")) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 uppercase">
          <TrendingUp className="w-2.5 h-2.5 text-emerald-400" />
          {label}
        </span>
      );
    }
    if (label.includes("Swap")) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 uppercase">
          {label}
        </span>
      );
    }
    if (label.includes("Liquidity") || label.includes("POOL")) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide bg-purple-500/20 text-purple-300 border border-purple-500/40 uppercase">
          {label}
        </span>
      );
    }
    if (label.includes("Outflow") || label.includes("CEX")) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide bg-orange-500/20 text-orange-300 border border-orange-500/40 uppercase">
          <Flame className="w-2.5 h-2.5 text-orange-400" />
          {label}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">
        {label}
      </span>
    );
  };

  // Helper for Explorer URL
  const getExplorerLink = (signal: WhaleSignal) => {
    if (signal.explorerUrl) return signal.explorerUrl;
    const isSol = !signal.address.startsWith("0x");
    if (isSol) {
      return `https://solscan.io/tx/${signal.txHash}`;
    }
    return `https://etherscan.io/tx/${signal.txHash}`;
  };

  return (
    <>
      {/* Invisible overlay for mobile click-away guarantee */}
      <div
        className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] sm:bg-transparent"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Popover / Side-Sheet Panel */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Whale Alert Signals"
        className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2.5 z-50 w-auto sm:w-[450px] max-w-[calc(100vw-1.5rem)] bg-slate-950/95 border border-amber-500/30 shadow-2xl rounded-2xl p-4 text-white backdrop-blur-md animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[85vh] sm:max-h-[580px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* =====================================================================
            1. HEADER BAR
           ===================================================================== */}
        <div className="pb-3 border-b border-slate-800/80 space-y-3 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <div className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center font-bold">
                <Bell className="w-3.5 h-3.5" />
              </div>
              <h3 className="text-sm font-bold text-white tracking-tight flex items-center gap-2">
                Whale Alert Signals
                {unreadCount > 0 ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500 text-black shadow-xs">
                    {unreadCount} New
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-800 text-slate-400">
                    All Read
                  </span>
                )}
              </h3>
            </div>

            <div className="flex items-center space-x-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-amber-300 hover:text-amber-200 border border-amber-500/30 hover:border-amber-500/50 text-[11px] font-semibold transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                  title="Mark all signals as read"
                >
                  <CheckCheck className="w-3 h-3 text-amber-400" />
                  <span>Mark all read</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
                aria-label="Close unread signals panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Quick Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pt-0.5 text-xs">
            {(["All", "Accumulation", "DEX Swaps", "CEX Outflow"] as FilterCategory[]).map(
              (category) => {
                const isActive = activeFilter === category;
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setActiveFilter(category)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                      isActive
                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/50 shadow-xs"
                        : "bg-slate-900/80 text-slate-400 hover:text-slate-200 hover:bg-slate-800 border border-slate-800"
                    }`}
                  >
                    <span>{category}</span>
                  </button>
                );
              }
            )}
          </div>
        </div>

        {/* =====================================================================
            2. SIGNAL ITEMS FEED
           ===================================================================== */}
        <div className="flex-1 overflow-y-auto pt-3 space-y-2 pr-0.5 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent">
          {filteredSignals.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <div className="w-10 h-10 mx-auto rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-500">
                <Check className="w-5 h-5" />
              </div>
              <p className="text-xs font-semibold text-slate-300">
                No active signals under &quot;{activeFilter}&quot;
              </p>
              <p className="text-[11px] text-slate-500">
                All high-value alerts in this category have been processed.
              </p>
            </div>
          ) : (
            filteredSignals.map((signal) => {
              const isSolana = !signal.address.startsWith("0x");
              const isCopied = copiedId === signal.id;
              const explorerUrl = getExplorerLink(signal);

              return (
                <div
                  key={signal.id}
                  className={`relative group rounded-xl p-3 border transition-all ${
                    !signal.isRead
                      ? "bg-slate-900/80 border-slate-700/80 hover:bg-slate-800/80 hover:border-amber-500/40 shadow-sm"
                      : "bg-slate-900/30 border-slate-800/60 opacity-60 hover:opacity-100 hover:bg-slate-900/60"
                  }`}
                >
                  {/* Left Unread Indicator Bar */}
                  {!signal.isRead && (
                    <div className="absolute left-0 top-3 bottom-3 w-1 bg-amber-400 rounded-r-full shadow-[0_0_8px_rgba(251,191,36,0.6)]" />
                  )}

                  <div className="pl-1.5 space-y-2">
                    {/* Top Row: Severity Tag + Token & USD Value */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center space-x-1.5 flex-wrap gap-y-1">
                        {getSeverityBadge(signal.severityTag, signal.eventType)}
                        <span className="text-[10px] font-mono text-slate-400 truncate max-w-[130px]">
                          {signal.entityLabel}
                        </span>
                      </div>

                      <div className="text-right shrink-0 font-mono">
                        <span className="text-xs font-black text-emerald-400">
                          {formatUsd(signal.amountUsd)}
                        </span>
                        <div className="text-[10px] text-slate-400">
                          {signal.tokenAmount}
                        </div>
                      </div>
                    </div>

                    {/* Middle Row: Shortened Address + Copy Button */}
                    <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono pt-0.5">
                      <div className="flex items-center space-x-1.5">
                        <span className="text-slate-500">Src:</span>
                        <span className="text-slate-300 font-medium">
                          {truncate(signal.address, 4, 4)}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => handleCopy(e, signal.address, signal.id)}
                          className="p-1 rounded text-slate-500 hover:text-amber-400 hover:bg-slate-800 transition-colors cursor-pointer"
                          title="Copy full wallet address"
                        >
                          {isCopied ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                        {isSolana && (
                          <span className="px-1 py-0.2 rounded text-[9px] bg-purple-500/20 text-purple-300 border border-purple-500/30">
                            SOL
                          </span>
                        )}
                      </div>

                      {/* Timestamp */}
                      <span className="text-[10px] text-slate-500 font-sans" suppressHydrationWarning>
                        {formatRelativeTime(signal.timestamp)}
                      </span>
                    </div>

                    {/* Bottom Action Bar: Direct Explorer Link + Profile Button + Toggle Read Checkmark */}
                    <div className="flex items-center justify-between pt-1 border-t border-slate-800/60 text-[10px]">
                      <a
                        href={explorerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-cyan-400 hover:text-cyan-300 hover:underline transition-colors"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span>
                          {isSolana ? "Solscan" : "Etherscan"}
                        </span>
                        <ExternalLink className="w-3 h-3" />
                      </a>

                      <div className="flex items-center space-x-1.5">
                        {/* Cross-Module Navigation: Profile Button */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleProfile(signal.walletAddress || signal.address);
                          }}
                          className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg bg-blue-600/20 hover:bg-blue-600 text-blue-300 hover:text-white border border-blue-500/30 text-[10px] font-semibold transition-all cursor-pointer active:scale-95 shadow-xs"
                          title="Open in Solana Wallet Profiler"
                        >
                          <span>Profile ↗</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onToggleSignalRead(signal.id)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium transition-all cursor-pointer ${
                            !signal.isRead
                              ? "bg-slate-800 hover:bg-emerald-500/20 text-slate-400 hover:text-emerald-300 border border-slate-700/80 hover:border-emerald-500/40"
                              : "text-slate-500 hover:text-amber-300"
                          }`}
                          title={
                            !signal.isRead ? "Mark as read" : "Mark as unread"
                          }
                        >
                          <Check
                            className={`w-3 h-3 ${
                              signal.isRead ? "text-emerald-400" : "text-slate-500"
                            }`}
                          />
                          <span>{!signal.isRead ? "Dismiss" : "Read"}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* =====================================================================
            3. FOOTER
           ===================================================================== */}
        <div className="pt-3 mt-1 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400 shrink-0">
          <div className="flex items-center space-x-1.5 font-mono text-[10px]">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
            <span>Live Radar Polling</span>
          </div>

          <span className="text-[10px] text-slate-500">
            {signals.length} alerts captured
          </span>
        </div>
      </div>
    </>
  );
}

