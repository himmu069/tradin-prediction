"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useChainScope } from "@/utils/store";
import {
  Bell,
  Check,
  CheckCheck,
  Copy,
  X,
  ArrowUpRight,
  RefreshCw,
} from "lucide-react";
import { WhaleSignal } from "@/types";
import { formatUsd, truncate, formatRelativeTime } from "@/utils/formatters";

export interface UnreadSignalsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  signals?: WhaleSignal[];
  onMarkAllRead?: () => void | Promise<void>;
  onToggleSignalRead?: (id: string) => void | Promise<void>;
  onSignalsSynced?: (signals: WhaleSignal[], unreadCount: number) => void;
}

type FilterCategory = "All" | "Ethereum" | "Solana" | "DEX Swaps";

export function UnreadSignalsPanel({
  isOpen,
  onClose,
  signals: propSignals,
  onMarkAllRead,
  onToggleSignalRead,
  onSignalsSynced,
}: UnreadSignalsPanelProps) {
  const router = useRouter();
  const { setSelectedWalletAddress, setAutoAnalyze, setActiveChain, setUnreadSignalsCount } =
    useChainScope();
  const [activeFilter, setActiveFilter] = useState<FilterCategory>("All");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [liveSignals, setLiveSignals] = useState<WhaleSignal[]>(propSignals ?? []);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (propSignals) {
      setLiveSignals(propSignals);
    }
  }, [propSignals]);

  const fetchLiveTransfers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/transfers?limit=100", { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as
        | { ok?: boolean; signals?: WhaleSignal[]; unreadCount?: number; message?: string }
        | null;
      if (!res.ok || !json?.ok || !Array.isArray(json.signals)) {
        throw new Error(json?.message ?? `Failed to load alerts (HTTP ${res.status})`);
      }
      setLiveSignals(json.signals);
      const unread = json.unreadCount ?? json.signals.filter((s) => !s.isRead).length;
      setUnreadSignalsCount(unread);
      onSignalsSynced?.(json.signals, unread);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load SQLite alerts");
    } finally {
      setLoading(false);
    }
  }, [onSignalsSynced, setUnreadSignalsCount]);

  useEffect(() => {
    if (!isOpen) return;
    void fetchLiveTransfers();
  }, [isOpen, fetchLiveTransfers]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const timer = setTimeout(() => {
      document.addEventListener("mousedown", handleClickOutside);
    }, 10);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen, onClose]);

  const handleProfile = (targetAddress: string) => {
    onClose();
    const isEth = targetAddress.startsWith("0x");
    const targetChain = isEth ? "ethereum" : "solana";
    setSelectedWalletAddress(targetAddress);
    setAutoAnalyze(true);
    setActiveChain(targetChain);
    router.push(`/profiler?address=${encodeURIComponent(targetAddress)}`);
  };

  const handleMarkAll = async () => {
    if (onMarkAllRead) {
      await onMarkAllRead();
      return;
    }
    try {
      const res = await fetch("/api/transfers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAll: true, isRead: true }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await fetchLiveTransfers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to mark alerts read");
    }
  };

  const handleToggleSingle = async (signal: WhaleSignal) => {
    if (onToggleSignalRead) {
      await onToggleSignalRead(signal.id);
      return;
    }
    try {
      const res = await fetch("/api/transfers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: signal.id, isRead: !signal.isRead }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await fetchLiveTransfers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to toggle alert read status");
    }
  };

  if (!isOpen) return null;

  const handleCopy = (e: React.MouseEvent, text: string, id: string) => {
    e.stopPropagation();
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const signals = propSignals ?? liveSignals;
  const unreadCount = signals.filter((s) => !s.isRead).length;

  const filteredSignals = signals.filter((s) => {
    if (activeFilter === "All") return true;
    const isEth = s.chain === "ethereum" || s.address.startsWith("0x");
    if (activeFilter === "Ethereum") return isEth;
    if (activeFilter === "Solana") return !isEth;
    if (activeFilter === "DEX Swaps") return s.eventType === "SWAP";
    return true;
  });

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-[#101912]/20 backdrop-blur-[1px] sm:bg-transparent"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Whale Alert Signals"
        className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2.5 z-50 w-auto sm:w-[450px] max-w-[calc(100vw-1.5rem)] bg-[#ffffff] border border-[#b2c8cd] shadow-xl rounded-2xl p-4 text-[#101912] flex flex-col max-h-[85vh] sm:max-h-[580px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="pb-3 border-b border-[#b2c8cd] space-y-3 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <div className="w-7 h-7 rounded-lg bg-[#6b9e75]/15 border border-[#6b9e75]/30 text-[#6b9e75] flex items-center justify-center font-bold">
                <Bell className="w-3.5 h-3.5" />
              </div>
              <h3 className="text-sm font-bold text-[#101912] tracking-tight flex items-center gap-2">
                SQLite Alert Signals
                {unreadCount > 0 ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#6b9e75] text-[#ffffff]">
                    {unreadCount} New
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#f6f9f6] text-[#8aa2b2] border border-[#b2c8cd]">
                    All Read
                  </span>
                )}
              </h3>
            </div>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => void fetchLiveTransfers()}
                className="p-1 rounded-lg text-[#8aa2b2] hover:text-[#101912] hover:bg-[#b2c8cd]/20 transition-colors cursor-pointer"
                title="Refresh alerts from SQLite"
                aria-label="Refresh alerts"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkAll()}
                  className="px-2.5 py-1 rounded-lg bg-[#f6f9f6] hover:bg-[#b2c8cd]/20 text-[#6b9e75] border border-[#b2c8cd] text-[11px] font-semibold transition-all cursor-pointer flex items-center gap-1"
                >
                  <CheckCheck className="w-3 h-3 text-[#6b9e75]" />
                  <span>Mark all read</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-lg text-[#8aa2b2] hover:text-[#101912] hover:bg-[#b2c8cd]/20 transition-colors cursor-pointer"
                aria-label="Close unread signals panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pt-0.5 text-xs">
            {(["All", "Ethereum", "Solana", "DEX Swaps"] as FilterCategory[]).map(
              (category) => {
                const isActive = activeFilter === category;
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setActiveFilter(category)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                      isActive
                        ? "bg-[#6b9e75] text-[#ffffff]"
                        : "bg-[#f6f9f6] text-[#101912] border border-[#b2c8cd] hover:bg-[#b2c8cd]/20"
                    }`}
                  >
                    <span>{category}</span>
                  </button>
                );
              }
            )}
          </div>
        </div>

        {error && (
          <div role="alert" className="mt-2 p-2.5 rounded-xl bg-[#fee2e2] border border-[#ef4444] text-[#991b1b] text-xs flex items-center justify-between gap-2">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void fetchLiveTransfers()}
              className="px-2 py-1 rounded bg-[#991b1b] text-white font-semibold text-[11px] cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto pt-3 space-y-2 pr-0.5">
          {filteredSignals.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-xs font-semibold text-[#8aa2b2]">
                {loading ? "Loading SQLite alerts..." : `No persisted alerts under "${activeFilter}".`}
              </p>
            </div>
          ) : (
            filteredSignals.map((signal) => {
              const isCopied = copiedId === signal.id;
              return (
                <div
                  key={signal.id}
                  className={`relative rounded-xl p-3 border transition-all ${
                    !signal.isRead
                      ? "bg-[#f6f9f6] border-[#6b9e75] shadow-xs"
                      : "bg-[#ffffff] border-[#b2c8cd] opacity-75 hover:opacity-100"
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center space-x-1.5">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30">
                          {signal.eventType}
                        </span>
                        <span className="text-[10px] font-mono text-[#8aa2b2] truncate max-w-[130px]">
                          {signal.entityLabel}
                        </span>
                      </div>

                      <div className="text-right shrink-0 font-mono">
                        <span className="text-xs font-black text-[#6b9e75]">
                          {signal.amountUsd !== null ? `+${formatUsd(signal.amountUsd)}` : signal.tokenAmount}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-[#8aa2b2] font-mono pt-0.5">
                      <div className="flex items-center space-x-1.5">
                        <span>Src:</span>
                        <span className="text-[#101912] font-medium">
                          {truncate(signal.address, 4, 4)}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => handleCopy(e, signal.address, signal.id)}
                          className="p-1 rounded text-[#8aa2b2] hover:text-[#101912] cursor-pointer"
                        >
                          {isCopied ? <Check className="w-3 h-3 text-[#6b9e75]" /> : <Copy className="w-3 h-3" />}
                        </button>
                      </div>

                      <span className="text-[10px] text-[#8aa2b2] font-sans" suppressHydrationWarning>
                        {formatRelativeTime(signal.timestamp)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-[#b2c8cd]/40 text-[10px]">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleProfile(signal.walletAddress || signal.address);
                        }}
                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg bg-[#6b9e75]/15 hover:bg-[#6b9e75] text-[#6b9e75] hover:text-[#ffffff] border border-[#6b9e75]/30 text-[10px] font-semibold transition-all cursor-pointer"
                      >
                        <span>Profile ↗</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleSingle(signal)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium text-[#8aa2b2] hover:text-[#101912] cursor-pointer"
                      >
                        <Check className={`w-3 h-3 ${signal.isRead ? "text-[#6b9e75]" : "text-[#8aa2b2]"}`} />
                        <span>{!signal.isRead ? "Mark Read" : "Read"}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </>
  );
}

export default UnreadSignalsPanel;
