"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Search,
  RefreshCw,
  Trash2,
  Download,
  ExternalLink,
  Cpu,
  Coins,
  Users,
  BarChart3,
  Clock,
  CheckCircle2,
  HelpCircle,
  XCircle,
} from "lucide-react";
import { Sidebar } from "@/components/shared/Sidebar";
import {
  formatUsd,
  truncate,
  formatRelativeTime,
  isValidEthereumAddress,
  isValidSolanaAddress,
} from "@/utils/formatters";
import type {
  ContractAuditResult,
  ContractScanSummary,
  RiskVerdict,
  ScreenerChain,
  TriState,
} from "@/types/contract-screener";

interface ContractScreenerProps {
  hideSidebar?: boolean;
}

const ETH_PRESETS = [
  { label: "USDT", name: "Tether USD", address: "0xdac17f958d2ee523a2206206994597c13d831ec7" },
  { label: "UNI", name: "Uniswap", address: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984" },
  { label: "PEPE", name: "Pepe", address: "0x6982508145454Ce325dDbE47a25d4ec3d2311933" },
] as const;

const SOL_PRESETS = [
  { label: "USDC", name: "USD Coin", address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
  { label: "JUP", name: "Jupiter", address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" },
  { label: "BONK", name: "Bonk", address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" },
] as const;

function verdictStyle(verdict: RiskVerdict) {
  switch (verdict) {
    case "SAFE":
      return {
        label: "SAFE",
        bannerBg: "bg-[#6b9e75]/10 border-[#6b9e75]/40 text-[#101912]",
        pill: "bg-[#6b9e75] text-[#ffffff]",
        gaugeStroke: "#6b9e75",
        icon: ShieldCheck,
      };
    case "CAUTION":
      return {
        label: "CAUTION",
        bannerBg: "bg-[#f59e0b]/10 border-[#f59e0b]/40 text-[#101912]",
        pill: "bg-[#d97706] text-[#ffffff]",
        gaugeStroke: "#d97706",
        icon: AlertTriangle,
      };
    case "HIGH_RISK":
      return {
        label: "HIGH RISK",
        bannerBg: "bg-[#ea580c]/10 border-[#ea580c]/40 text-[#101912]",
        pill: "bg-[#ea580c] text-[#ffffff]",
        gaugeStroke: "#ea580c",
        icon: ShieldAlert,
      };
    case "CRITICAL_HONEYPOT":
      return {
        label: "CRITICAL HONEYPOT",
        bannerBg: "bg-[#fee2e2] border-[#ef4444] text-[#991b1b]",
        pill: "bg-[#dc2626] text-[#ffffff]",
        gaugeStroke: "#dc2626",
        icon: XCircle,
      };
  }
}

function renderTriStateCell(
  val: TriState,
  opts: { goodWhen?: boolean; positiveLabel?: string; negativeLabel?: string } = {}
) {
  if (val === "unknown") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#f6f9f6] border border-[#b2c8cd] text-[#8aa2b2] font-mono text-[11px]">
        <HelpCircle className="w-3 h-3" />
        Unknown
      </span>
    );
  }
  const goodWhen = opts.goodWhen ?? false;
  const isGood = val === goodWhen;
  const text = val ? (opts.positiveLabel ?? "Yes") : (opts.negativeLabel ?? "No");
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[11px] font-bold border ${
        isGood
          ? "bg-[#6b9e75]/15 border-[#6b9e75]/30 text-[#6b9e75]"
          : "bg-[#fee2e2] border-[#ef4444]/40 text-[#991b1b]"
      }`}
    >
      {text}
    </span>
  );
}

function formatAgeHours(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours)) return "Unknown";
  if (hours < 24) return `${hours.toFixed(1)}h`;
  const days = Math.floor(hours / 24);
  return `${days}d ${Math.round(hours % 24)}h`;
}

export function ContractScreener({ hideSidebar = false }: ContractScreenerProps = {}) {
  const [chain, setChain] = useState<ScreenerChain>("ethereum");
  const [address, setAddress] = useState<string>(ETH_PRESETS[0].address);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [audit, setAudit] = useState<ContractAuditResult | null>(null);

  const [history, setHistory] = useState<ContractScanSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await fetch("/api/screener/history?limit=25", { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as
        | { ok?: boolean; scans?: ContractScanSummary[]; message?: string }
        | null;
      if (!res.ok || !json?.ok || !Array.isArray(json.scans)) {
        throw new Error(json?.message ?? `History API HTTP ${res.status}`);
      }
      setHistory(json.scans);
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : "Failed to load SQLite scan history");
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const runAnalysis = useCallback(
    async (targetChain: ScreenerChain, targetAddress: string) => {
      const cleaned = targetAddress.trim();
      setError(null);

      if (!cleaned) {
        setError("Enter a contract or mint address to analyze.");
        return;
      }

      if (targetChain === "ethereum" && !isValidEthereumAddress(cleaned)) {
        setError("Ethereum Mainnet requires a valid 42-character 0x contract address.");
        return;
      }
      if (targetChain === "solana" && !isValidSolanaAddress(cleaned)) {
        setError("Solana Mainnet requires a valid 32–44 character Base58 mint address.");
        return;
      }

      setLoading(true);
      try {
        const res = await fetch("/api/screener/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chain: targetChain, address: cleaned }),
          cache: "no-store",
        });
        const json = (await res.json().catch(() => null)) as
          | { ok?: boolean; audit?: ContractAuditResult; message?: string; error?: string }
          | null;

        if (!res.ok || !json?.ok || !json.audit) {
          throw new Error(
            json?.message ?? json?.error ?? `Audit API failed (HTTP ${res.status})`
          );
        }

        setAudit(json.audit);
        await loadHistory();
      } catch (err) {
        setAudit(null);
        setError(err instanceof Error ? err.message : "Smart contract security audit failed");
      } finally {
        setLoading(false);
      }
    },
    [loadHistory]
  );

  const handleChainSwitch = (nextChain: ScreenerChain) => {
    setChain(nextChain);
    setAddress(nextChain === "ethereum" ? ETH_PRESETS[0].address : SOL_PRESETS[0].address);
    setError(null);
  };

  const handleDeleteHistoryItem = async (id: string) => {
    try {
      const res = await fetch(`/api/screener/history?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error(`Delete HTTP ${res.status}`);
      await loadHistory();
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : "Failed to delete scan record");
    }
  };

  const handleClearHistory = async () => {
    try {
      const res = await fetch("/api/screener/history", { method: "DELETE" });
      if (!res.ok) throw new Error(`Clear HTTP ${res.status}`);
      await loadHistory();
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : "Failed to clear scan history");
    }
  };

  const handleExportAuditJson = () => {
    if (!audit) return;
    const blob = new Blob([JSON.stringify(audit, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const sym = (audit.tokenSymbol ?? audit.address.slice(0, 8)).replace(/[^a-zA-Z0-9_-]/g, "");
    link.download = `contract_audit_${audit.chain}_${sym}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const presets = chain === "ethereum" ? ETH_PRESETS : SOL_PRESETS;
  const activeStyle = audit ? verdictStyle(audit.verdict) : null;
  const ActiveVerdictIcon = activeStyle?.icon ?? ShieldCheck;
  const explorerAddressUrl = audit
    ? audit.chain === "ethereum"
      ? `https://etherscan.io/address/${audit.address}`
      : `https://solscan.io/token/${audit.address}`
    : null;

  // Gauge geometry
  const gaugeRadius = 42;
  const gaugeCirc = 2 * Math.PI * gaugeRadius;
  const scorePct = audit ? Math.min(100, Math.max(0, audit.riskScore)) / 100 : 0;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#f6f9f6] text-[#101912]">
      {!hideSidebar && <Sidebar currentModule="screener" />}

      <div className="flex-1 flex flex-col min-w-0">
        {/* Sub-header */}
        <header className="bg-[#ffffff] border-b border-[#b2c8cd] px-4 sm:px-6 py-4">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-[#6b9e75] text-[#ffffff] flex items-center justify-center shadow-xs shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <h1 className="text-lg font-extrabold text-[#101912] tracking-tight">
                    Smart Contract &amp; Honeypot Screener
                  </h1>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30 font-mono uppercase">
                    DUAL-CHAIN LIVE
                  </span>
                </div>
                <p className="text-xs text-[#8aa2b2]">
                  Alchemy On-Chain Verification + GoPlus Security Telemetry + DexScreener Liquidity Context
                </p>
              </div>
            </div>

            {audit && (
              <button
                type="button"
                onClick={handleExportAuditJson}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#f6f9f6] hover:bg-[#b2c8cd]/20 border border-[#b2c8cd] text-[#101912] text-xs font-semibold cursor-pointer self-start sm:self-auto"
              >
                <Download className="w-3.5 h-3.5 text-[#6b9e75]" />
                <span>Export Audit JSON</span>
              </button>
            )}
          </div>
        </header>

        <main className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl w-full mx-auto">
          {/* Search & Presets Card */}
          <section className="bg-[#ffffff] border border-[#b2c8cd] rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center bg-[#f6f9f6] p-1 rounded-xl border border-[#b2c8cd] text-xs">
                <button
                  type="button"
                  onClick={() => handleChainSwitch("ethereum")}
                  className={`px-3.5 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                    chain === "ethereum"
                      ? "bg-[#6b9e75] text-[#ffffff] shadow-xs"
                      : "text-[#101912] hover:bg-[#b2c8cd]/20"
                  }`}
                >
                  Ethereum Mainnet
                </button>
                <button
                  type="button"
                  onClick={() => handleChainSwitch("solana")}
                  className={`px-3.5 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                    chain === "solana"
                      ? "bg-[#6b9e75] text-[#ffffff] shadow-xs"
                      : "text-[#101912] hover:bg-[#b2c8cd]/20"
                  }`}
                >
                  Solana Mainnet
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-[#8aa2b2] font-semibold mr-1">Mainnet Presets:</span>
                {presets.map((p) => (
                  <button
                    key={p.address}
                    type="button"
                    onClick={() => {
                      setAddress(p.address);
                      void runAnalysis(chain, p.address);
                    }}
                    className={`px-2.5 py-1 rounded-lg border font-mono text-[11px] font-bold transition-colors cursor-pointer ${
                      address.toLowerCase() === p.address.toLowerCase()
                        ? "bg-[#6b9e75] text-[#ffffff] border-[#6b9e75]"
                        : "bg-[#f6f9f6] text-[#101912] border-[#b2c8cd] hover:border-[#6b9e75]"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAnalysis(chain, address);
              }}
              className="flex flex-col sm:flex-row gap-3"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#8aa2b2] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder={
                    chain === "ethereum"
                      ? "Enter 0x... Ethereum token contract address"
                      : "Enter Base58 Solana SPL token / Token-2022 mint"
                  }
                  aria-label="Contract or token mint address"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] text-[#101912] placeholder-[#8aa2b2] font-mono text-xs focus:outline-none focus:border-[#6b9e75]"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2.5 rounded-xl bg-[#6b9e75] hover:bg-[#6b9e75]/90 text-[#ffffff] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-60 shrink-0"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
                <span>{loading ? "Auditing Contract..." : "Analyze Contract"}</span>
              </button>
            </form>

            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-2xl bg-[#fee2e2] border border-[#ef4444] text-[#991b1b] text-xs flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void runAnalysis(chain, address)}
                  className="px-3 py-1 rounded-lg bg-[#991b1b] text-white font-bold cursor-pointer shrink-0"
                >
                  Retry
                </button>
              </div>
            )}
          </section>

          {/* Loading Skeleton */}
          {loading && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
              <div className="lg:col-span-12 h-36 rounded-3xl bg-[#ffffff] border border-[#b2c8cd]" />
              <div className="lg:col-span-7 h-72 rounded-3xl bg-[#ffffff] border border-[#b2c8cd]" />
              <div className="lg:col-span-5 h-72 rounded-3xl bg-[#ffffff] border border-[#b2c8cd]" />
            </div>
          )}

          {/* Initial Empty State */}
          {!loading && !audit && !error && (
            <section className="bg-[#ffffff] border border-[#b2c8cd] rounded-3xl p-8 text-center space-y-3 shadow-xs">
              <div className="w-12 h-12 rounded-2xl bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30 flex items-center justify-center mx-auto">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <h2 className="text-base font-bold text-[#101912]">
                Ready for Live Multi-Source Security Verification
              </h2>
              <p className="text-xs text-[#8aa2b2] max-w-xl mx-auto leading-relaxed">
                Select Ethereum or Solana Mainnet, enter a deployed contract or mint address (or click any
                preset like USDT, UNI, PEPE, USDC, JUP, BONK), and run an audit combining Alchemy
                on-chain state, GoPlus security telemetry, and DexScreener liquidity depth.
              </p>
            </section>
          )}

          {/* Live Audit Result Workspace */}
          {!loading && audit && activeStyle && (
            <div className="space-y-6">
              {/* Verdict Banner + Gauge */}
              <section className={`rounded-3xl border p-5 sm:p-6 shadow-xs ${activeStyle.bannerBg}`}>
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                  <div className="flex items-start gap-4">
                    {/* 0-100 Risk Gauge */}
                    <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                      <svg className="w-24 h-24 -rotate-90" viewBox="0 0 100 100">
                        <circle
                          cx="50"
                          cy="50"
                          r={gaugeRadius}
                          stroke="#b2c8cd"
                          strokeOpacity="0.4"
                          strokeWidth="10"
                          fill="transparent"
                        />
                        <circle
                          cx="50"
                          cy="50"
                          r={gaugeRadius}
                          stroke={activeStyle.gaugeStroke}
                          strokeWidth="10"
                          strokeLinecap="round"
                          fill="transparent"
                          strokeDasharray={gaugeCirc}
                          strokeDashoffset={gaugeCirc * (1 - scorePct)}
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center font-mono">
                        <span className="text-xl font-black text-[#101912]">{audit.riskScore}</span>
                        <span className="text-[9px] font-bold text-[#8aa2b2]">/ 100</span>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold ${activeStyle.pill}`}>
                          <ActiveVerdictIcon className="w-3.5 h-3.5" />
                          <span>{activeStyle.label}</span>
                        </span>
                        <span className="text-base font-extrabold text-[#101912]">
                          {audit.tokenName ?? "Unknown Token"}{" "}
                          {audit.tokenSymbol ? `(${audit.tokenSymbol})` : ""}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#ffffff] border border-[#b2c8cd] font-mono text-[10px] font-bold uppercase text-[#101912]">
                          {audit.chain}
                        </span>
                      </div>

                      <p className="text-xs font-medium text-[#101912]/90">{audit.summary}</p>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#8aa2b2]">
                        <span>{audit.address}</span>
                        {explorerAddressUrl && (
                          <a
                            href={explorerAddressUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#6b9e75] hover:underline font-bold"
                          >
                            <span>Explorer ↗</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Live Sources Telemetry Pills */}
                  <div className="flex flex-col gap-1.5 text-[11px] font-mono shrink-0 bg-[#ffffff]/80 p-3 rounded-2xl border border-[#b2c8cd]">
                    <div className="flex justify-between gap-4">
                      <span className="text-[#8aa2b2]">Alchemy RPC:</span>
                      <span className="font-bold text-[#6b9e75] uppercase">{audit.sources.alchemy}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-[#8aa2b2]">GoPlus Security:</span>
                      <span
                        className={`font-bold uppercase ${
                          audit.sources.goplus === "indexed" ? "text-[#6b9e75]" : "text-[#d97706]"
                        }`}
                      >
                        {audit.sources.goplus}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-[#8aa2b2]">DexScreener:</span>
                      <span
                        className={`font-bold uppercase ${
                          audit.sources.dexscreener === "online" ? "text-[#6b9e75]" : "text-[#d97706]"
                        }`}
                      >
                        {audit.sources.dexscreener}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4 pt-1 border-t border-[#b2c8cd]/50">
                      <span className="text-[#8aa2b2]">Unknown Flags:</span>
                      <span className="font-bold text-[#101912]">{audit.unknownSignalsCount}</span>
                    </div>
                  </div>
                </div>
              </section>

              {audit.warnings.length > 0 && (
                <div className="p-4 rounded-2xl bg-[#fef3c7] border border-[#f59e0b]/60 text-[#92400e] text-xs space-y-1">
                  {audit.warnings.map((w, idx) => (
                    <div key={idx} className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Factor Breakdown + On-Chain Ground Truth + DEX Context */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left 7 cols: Itemized Risk Factor Breakdown & Permission Matrix */}
                <div className="lg:col-span-7 space-y-6">
                  {/* Factor Breakdown */}
                  <section className="bg-[#ffffff] border border-[#b2c8cd] rounded-3xl p-5 shadow-xs space-y-4">
                    <div className="flex items-center justify-between pb-3 border-b border-[#b2c8cd]">
                      <div className="flex items-center gap-2">
                        <BarChart3 className="w-4 h-4 text-[#6b9e75]" />
                        <h2 className="font-bold text-sm text-[#101912]">
                          Weighted Risk Factor Breakdown
                        </h2>
                      </div>
                      <span className="text-xs font-mono text-[#8aa2b2]">
                        {audit.factors.length} checks evaluated
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {audit.factors.map((f) => (
                        <div
                          key={f.id}
                          className={`p-3 rounded-2xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                            f.status === "triggered"
                              ? "bg-[#fee2e2]/40 border-[#ef4444]/40"
                              : f.status === "unknown"
                              ? "bg-[#fef3c7]/40 border-[#f59e0b]/40"
                              : "bg-[#f6f9f6] border-[#b2c8cd]"
                          }`}
                        >
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              {f.status === "triggered" ? (
                                <AlertTriangle className="w-3.5 h-3.5 text-[#dc2626] shrink-0" />
                              ) : f.status === "unknown" ? (
                                <HelpCircle className="w-3.5 h-3.5 text-[#d97706] shrink-0" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#6b9e75] shrink-0" />
                              )}
                              <span className="font-bold text-[#101912]">{f.label}</span>
                              <span className="px-1.5 py-0.5 rounded bg-[#ffffff] border border-[#b2c8cd] text-[10px] font-mono uppercase text-[#8aa2b2]">
                                {f.source}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#8aa2b2] pl-5">{f.detail}</p>
                          </div>

                          <div className="font-mono font-bold text-xs shrink-0 pl-5 sm:pl-0">
                            {f.status === "triggered" ? (
                              <span className="text-[#dc2626]">+{f.points} pts</span>
                            ) : f.status === "unknown" ? (
                              <span className="text-[#d97706]">Unknown</span>
                            ) : (
                              <span className="text-[#6b9e75]">0 pts</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* Tax & Permission Matrix */}
                  <section className="bg-[#ffffff] border border-[#b2c8cd] rounded-3xl p-5 shadow-xs space-y-4">
                    <div className="flex items-center justify-between pb-3 border-b border-[#b2c8cd]">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-[#6b9e75]" />
                        <h2 className="font-bold text-sm text-[#101912]">
                          Tax &amp; Permission Matrix
                        </h2>
                      </div>
                      <span className="text-[11px] font-mono text-[#8aa2b2]">
                        {audit.chain === "ethereum" ? "GoPlus EVM Security" : "Alchemy + GoPlus SPL"}
                      </span>
                    </div>

                    {audit.chain === "ethereum" ? (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] space-y-1">
                          <div className="text-[10px] uppercase text-[#8aa2b2] font-semibold">Buy Tax</div>
                          <div className="font-mono font-bold text-sm text-[#101912]">
                            {audit.security.buyTaxPct !== null ? `${audit.security.buyTaxPct.toFixed(2)}%` : "Unknown"}
                          </div>
                        </div>
                        <div className="p-3 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] space-y-1">
                          <div className="text-[10px] uppercase text-[#8aa2b2] font-semibold">Sell Tax</div>
                          <div className="font-mono font-bold text-sm text-[#101912]">
                            {audit.security.sellTaxPct !== null ? `${audit.security.sellTaxPct.toFixed(2)}%` : "Unknown"}
                          </div>
                        </div>
                        <div className="p-3 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] space-y-1">
                          <div className="text-[10px] uppercase text-[#8aa2b2] font-semibold">Honeypot</div>
                          <div>{renderTriStateCell(audit.security.isHoneypot, { goodWhen: false })}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] space-y-1">
                          <div className="text-[10px] uppercase text-[#8aa2b2] font-semibold">Open Source</div>
                          <div>{renderTriStateCell(audit.security.isOpenSource, { goodWhen: true })}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] space-y-1">
                          <div className="text-[10px] uppercase text-[#8aa2b2] font-semibold">Proxy</div>
                          <div>{renderTriStateCell(audit.security.isProxy, { goodWhen: false })}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] space-y-1">
                          <div className="text-[10px] uppercase text-[#8aa2b2] font-semibold">Pausable</div>
                          <div>{renderTriStateCell(audit.security.transferPausable, { goodWhen: false })}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] space-y-1">
                          <div className="text-[10px] uppercase text-[#8aa2b2] font-semibold">Blacklist</div>
                          <div>{renderTriStateCell(audit.security.isBlacklisted, { goodWhen: false })}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] space-y-1">
                          <div className="text-[10px] uppercase text-[#8aa2b2] font-semibold">Whitelist</div>
                          <div>{renderTriStateCell(audit.security.isWhitelisted, { goodWhen: false })}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] space-y-1">
                          <div className="text-[10px] uppercase text-[#8aa2b2] font-semibold">Hidden Owner</div>
                          <div>{renderTriStateCell(audit.security.hiddenOwner, { goodWhen: false })}</div>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] space-y-1">
                          <div className="text-[10px] uppercase text-[#8aa2b2] font-semibold">Mintable</div>
                          <div>{renderTriStateCell(audit.security.isMintable, { goodWhen: false })}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] space-y-1">
                          <div className="text-[10px] uppercase text-[#8aa2b2] font-semibold">Freezable</div>
                          <div>{renderTriStateCell(audit.security.isFreezable, { goodWhen: false })}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] space-y-1">
                          <div className="text-[10px] uppercase text-[#8aa2b2] font-semibold">Closable</div>
                          <div>{renderTriStateCell(audit.security.isClosable, { goodWhen: false })}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] space-y-1">
                          <div className="text-[10px] uppercase text-[#8aa2b2] font-semibold">Mutable Metadata</div>
                          <div>{renderTriStateCell(audit.security.isMetadataMutable, { goodWhen: false })}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] space-y-1">
                          <div className="text-[10px] uppercase text-[#8aa2b2] font-semibold">Non-Transferable</div>
                          <div>{renderTriStateCell(audit.security.nonTransferable, { goodWhen: false })}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] space-y-1">
                          <div className="text-[10px] uppercase text-[#8aa2b2] font-semibold">Holder Count</div>
                          <div className="font-mono font-bold text-sm text-[#101912]">
                            {audit.holderCount !== null ? audit.holderCount.toLocaleString() : "Unknown"}
                          </div>
                        </div>
                      </div>
                    )}
                  </section>
                </div>

                {/* Right 5 cols: On-Chain Ground Truth + DEX Pool + Top Holders */}
                <div className="lg:col-span-5 space-y-6">
                  {/* On-Chain Verification Card */}
                  <section className="bg-[#ffffff] border border-[#b2c8cd] rounded-3xl p-5 shadow-xs space-y-3">
                    <div className="flex items-center justify-between pb-3 border-b border-[#b2c8cd]">
                      <div className="flex items-center gap-2">
                        <Cpu className="w-4 h-4 text-[#6b9e75]" />
                        <h2 className="font-bold text-sm text-[#101912]">On-Chain Verification</h2>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-[#6b9e75]/15 text-[#6b9e75] text-[10px] font-mono font-bold">
                        VERIFIED CONTRACT
                      </span>
                    </div>

                    {audit.chain === "ethereum" ? (
                      <div className="space-y-2 text-xs font-mono">
                        <div className="flex justify-between">
                          <span className="text-[#8aa2b2]">RPC Check:</span>
                          <span className="font-bold text-[#6b9e75]">eth_getCode Verified</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#8aa2b2]">Deployed Bytecode:</span>
                          <span className="font-bold text-[#101912]">
                            {audit.onChain.bytecodeBytes?.toLocaleString() ?? 0} bytes
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#8aa2b2]">Verified Open Source:</span>
                          <span className="font-bold text-[#101912]">
                            {audit.security.isOpenSource === true
                              ? "Verified"
                              : audit.security.isOpenSource === false
                              ? "Unverified / Closed"
                              : "Unknown"}
                          </span>
                        </div>
                        {audit.holderCount !== null && (
                          <div className="flex justify-between">
                            <span className="text-[#8aa2b2]">Indexed Holders:</span>
                            <span className="font-bold text-[#101912]">
                              {audit.holderCount.toLocaleString()}
                            </span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2 text-xs font-mono">
                        <div className="flex justify-between">
                          <span className="text-[#8aa2b2]">Program:</span>
                          <span className="font-bold text-[#101912]">
                            {audit.onChain.programName ?? "SPL Token"}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#8aa2b2]">Live Supply:</span>
                          <span className="font-bold text-[#101912]">
                            {audit.onChain.supplyFormatted ?? "Unknown"}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#8aa2b2]">Decimals:</span>
                          <span className="font-bold text-[#101912]">
                            {audit.onChain.decimals ?? "Unknown"}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-[#8aa2b2]">Mint Authority:</span>
                          <span
                            className={`font-bold ${
                              audit.onChain.mintAuthority ? "text-[#d97706]" : "text-[#6b9e75]"
                            }`}
                          >
                            {audit.onChain.mintAuthority
                              ? truncate(audit.onChain.mintAuthority, 6, 4)
                              : "Revoked (null)"}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-[#8aa2b2]">Freeze Authority:</span>
                          <span
                            className={`font-bold ${
                              audit.onChain.freezeAuthority ? "text-[#d97706]" : "text-[#6b9e75]"
                            }`}
                          >
                            {audit.onChain.freezeAuthority
                              ? truncate(audit.onChain.freezeAuthority, 6, 4)
                              : "Revoked (null)"}
                          </span>
                        </div>
                      </div>
                    )}
                  </section>

                  {/* Live DEX Pool Card */}
                  <section className="bg-[#ffffff] border border-[#b2c8cd] rounded-3xl p-5 shadow-xs space-y-3">
                    <div className="flex items-center justify-between pb-3 border-b border-[#b2c8cd]">
                      <div className="flex items-center gap-2">
                        <Coins className="w-4 h-4 text-[#6b9e75]" />
                        <h2 className="font-bold text-sm text-[#101912]">Live DEX Liquidity Pool</h2>
                      </div>
                      <span className="text-[10px] font-mono text-[#8aa2b2]">DexScreener v1</span>
                    </div>

                    {!audit.marketData || !audit.marketData.topPool ? (
                      <div className="p-4 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] text-xs text-[#8aa2b2] text-center">
                        No active DexScreener market pool available for this address.
                      </div>
                    ) : (
                      <div className="space-y-3 text-xs">
                        <div className="grid grid-cols-2 gap-2.5 font-mono">
                          <div className="p-2.5 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd]">
                            <div className="text-[10px] text-[#8aa2b2] uppercase">Total Liquidity</div>
                            <div className="font-bold text-[#6b9e75] text-sm">
                              {formatUsd(audit.marketData.totalLiquidityUsd)}
                            </div>
                          </div>
                          <div className="p-2.5 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd]">
                            <div className="text-[10px] text-[#8aa2b2] uppercase">24h Volume</div>
                            <div className="font-bold text-[#101912] text-sm">
                              {formatUsd(audit.marketData.totalVolume24hUsd)}
                            </div>
                          </div>
                          <div className="p-2.5 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd]">
                            <div className="text-[10px] text-[#8aa2b2] uppercase">Top Pool Price</div>
                            <div className="font-bold text-[#101912]">
                              {(audit.marketData.topPoolPriceUsd ?? audit.marketData.topPool.priceUsd) !== null
                                ? `$${(audit.marketData.topPoolPriceUsd ?? audit.marketData.topPool.priceUsd)!.toLocaleString(
                                    undefined,
                                    {
                                      maximumFractionDigits: 6,
                                    }
                                  )}`
                                : "N/A"}
                            </div>
                          </div>
                          <div className="p-2.5 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd]">
                            <div className="text-[10px] text-[#8aa2b2] uppercase">Oldest Pair Age</div>
                            <div className="font-bold text-[#101912]">
                              {formatAgeHours(audit.marketData.pairAgeHours)}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-[#b2c8cd]/60 font-mono text-[11px]">
                          <span className="text-[#8aa2b2]">
                            Top Pool: <strong className="text-[#101912] uppercase">{audit.marketData.topPool.dexId}</strong>{" "}
                            ({audit.marketData.pairCount} pool{audit.marketData.pairCount === 1 ? "" : "s"})
                          </span>
                          <a
                            href={audit.marketData.topPool.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#6b9e75] hover:underline font-bold"
                          >
                            <span>DexScreener ↗</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                    )}
                  </section>

                  {/* Top Holders Concentration Table */}
                  <section className="bg-[#ffffff] border border-[#b2c8cd] rounded-3xl p-5 shadow-xs space-y-3">
                    <div className="flex items-center justify-between pb-3 border-b border-[#b2c8cd]">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-[#6b9e75]" />
                        <h2 className="font-bold text-sm text-[#101912]">Top Holders Concentration</h2>
                      </div>
                      <span className="font-mono text-xs font-bold text-[#101912]">
                        {audit.top10HolderConcentrationPct !== null
                          ? `${audit.top10HolderConcentrationPct.toFixed(1)}%`
                          : "Unknown"}
                      </span>
                    </div>

                    {audit.topHolders.length === 0 ? (
                      <div className="p-4 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] text-xs text-[#8aa2b2] text-center">
                        Top holder distribution unavailable from GoPlus for this token.
                      </div>
                    ) : (
                      <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                        {audit.topHolders.map((h, i) => (
                          <div
                            key={`${h.address}-${i}`}
                            className="p-2.5 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] flex items-center justify-between text-[11px] font-mono gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[#8aa2b2]">#{i + 1}</span>
                                <span className="font-bold text-[#101912]">
                                  {truncate(h.address, 6, 4)}
                                </span>
                                {h.isLocked && (
                                  <span className="px-1.5 py-0.2 rounded bg-[#6b9e75]/15 text-[#6b9e75] text-[9px] font-bold">
                                    LOCKED
                                  </span>
                                )}
                                {h.isContract && (
                                  <span className="px-1.5 py-0.2 rounded bg-[#b2c8cd]/30 text-[#101912] text-[9px] font-bold">
                                    CONTRACT
                                  </span>
                                )}
                              </div>
                              {h.tag && <div className="text-[10px] text-[#8aa2b2] truncate">{h.tag}</div>}
                            </div>
                            <span className="font-bold text-[#6b9e75] shrink-0">
                              {h.percent.toFixed(2)}%
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              </div>
            </div>
          )}

          {/* SQLite Recent Scan History Panel */}
          <section className="bg-[#ffffff] border border-[#b2c8cd] rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#b2c8cd]">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#6b9e75]" />
                <h2 className="font-bold text-sm text-[#101912]">
                  SQLite Scan History (contract_scans)
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-[#f6f9f6] border border-[#b2c8cd] font-mono text-[10px] font-bold text-[#101912]">
                  {history.length} saved
                </span>
              </div>

              {history.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleClearHistory()}
                  className="px-3 py-1 rounded-lg bg-[#f6f9f6] hover:bg-[#fee2e2] border border-[#b2c8cd] hover:border-[#ef4444] text-xs font-semibold text-[#101912] hover:text-[#991b1b] cursor-pointer transition-colors"
                >
                  Clear All History
                </button>
              )}
            </div>

            {historyError && (
              <div role="alert" className="p-3 rounded-xl bg-[#fee2e2] border border-[#ef4444] text-[#991b1b] text-xs flex justify-between items-center">
                <span>{historyError}</span>
                <button
                  type="button"
                  onClick={() => void loadHistory()}
                  className="px-2.5 py-1 rounded bg-[#991b1b] text-white font-bold cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            {historyLoading && history.length === 0 ? (
              <div className="py-6 text-center text-xs font-mono text-[#8aa2b2]">
                Loading persisted contract_scans from SQLite...
              </div>
            ) : history.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#8aa2b2]">
                No contract scans stored in SQLite yet. Analyze an Ethereum contract or Solana mint above.
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {history.map((item) => {
                  const style = verdictStyle(item.verdict);
                  return (
                    <div
                      key={item.id}
                      className="p-3 rounded-2xl bg-[#f6f9f6] border border-[#b2c8cd] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${style.pill}`}>
                            {style.label} ({item.riskScore})
                          </span>
                          <span className="font-bold text-[#101912]">
                            {item.tokenSymbol ?? "Unknown"} {item.tokenName ? `· ${item.tokenName}` : ""}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-[#ffffff] border border-[#b2c8cd] text-[10px] font-mono uppercase">
                            {item.chain}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-[#8aa2b2] flex items-center gap-2 truncate">
                          <span>{truncate(item.address, 8, 6)}</span>
                          <span>•</span>
                          <span suppressHydrationWarning>{formatRelativeTime(item.createdAt)}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {item.audit && (
                          <button
                            type="button"
                            onClick={() => {
                              setChain(item.chain);
                              setAddress(item.address);
                              setAudit(item.audit!);
                              setError(null);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#ffffff] hover:bg-[#b2c8cd]/20 border border-[#b2c8cd] text-[#101912] font-semibold cursor-pointer"
                          >
                            Load Saved
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setChain(item.chain);
                            setAddress(item.address);
                            void runAnalysis(item.chain, item.address);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#6b9e75]/15 hover:bg-[#6b9e75] text-[#6b9e75] hover:text-[#ffffff] border border-[#6b9e75]/30 font-semibold cursor-pointer"
                        >
                          Re-scan Live
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteHistoryItem(item.id)}
                          aria-label={`Delete scan ${item.address}`}
                          className="p-1.5 rounded-lg text-[#8aa2b2] hover:text-[#b91c1c] hover:bg-[#ffffff] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}

export default ContractScreener;
