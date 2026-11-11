"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  ShieldAlert,
  Radio,
  Terminal,
  Menu,
  X,
  BarChart3,
} from "lucide-react";
import { useChainScope } from "@/utils/store";

interface SidebarProps {
  currentModule?: "solana" | "ethereum" | "walletwatch" | "screener" | "testing-lab" | "profiler";
}

export function Sidebar({ currentModule }: SidebarProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState<boolean>(false);
  const { activeChain, setActiveChain } = useChainScope();

  const isWalletPerformance =
    currentModule === "profiler" ||
    currentModule === "solana" ||
    currentModule === "ethereum" ||
    pathname.startsWith("/profiler") ||
    pathname === "/solana" ||
    pathname === "/ethereum" ||
    pathname === "/leaderboard";

  const isWhaleRadar =
    currentModule === "walletwatch" ||
    pathname === "/" ||
    pathname === "/whale-radar" ||
    pathname === "/walletwatch";

  const isTestingLab =
    currentModule === "testing-lab" ||
    pathname.startsWith("/testing-lab") ||
    pathname === "/diagnostics";

  const isScreener =
    currentModule === "screener" ||
    pathname === "/contract-screener";

  return (
    <>
      {/* Mobile Top Bar with Hamburger */}
      <div className="lg:hidden flex items-center justify-between px-4 py-3 bg-[#0A0F1D] border-b border-slate-800/80 sticky top-0 z-50">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center font-bold text-white text-xs shadow-sm">
            CS
          </div>
          <div>
            <div className="font-bold text-sm text-white leading-tight">ChainScope OS</div>
            <div className="text-[10px] text-slate-400">Institutional Suite</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="p-2 rounded-lg bg-slate-800/60 text-slate-300 hover:text-white cursor-pointer"
          aria-label="Toggle navigation"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/60 z-40 backdrop-blur-xs"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 shrink-0 bg-[#0A0F1D] border-r border-slate-800/80 flex flex-col justify-between transition-transform duration-200 ease-in-out ${
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="flex flex-col flex-1 overflow-y-auto">
          {/* Header Brand */}
          <div className="p-5 flex items-center space-x-3.5 border-b border-slate-800/80">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-purple-600 flex items-center justify-center font-bold text-white text-base shadow-sm shrink-0">
              CS
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-base text-white tracking-tight leading-tight truncate">
                ChainScope <span className="text-purple-400">OS</span>
              </h1>
              <p className="text-xs text-slate-400 font-normal leading-tight truncate mt-0.5">
                Unified Intelligence Suite
              </p>
            </div>
          </div>

          {/* Core Modules Navigation */}
          <div className="px-3 pt-5 pb-2">
            <div className="px-3 pb-2 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Modules
            </div>

            <nav className="space-y-1.5">
              {/* Module 1: Whale Radar & Live Terminal */}
              <Link
                href="/whale-radar"
                onClick={() => setMobileOpen(false)}
                className={`group flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  isWhaleRadar
                    ? "bg-[#131d31] text-white shadow-xs border border-purple-500/20"
                    : "text-slate-400 hover:text-white hover:bg-slate-800/50"
                }`}
              >
                <Radio
                  className={`w-5 h-5 shrink-0 ${
                    isWhaleRadar ? "text-purple-400" : "text-slate-400 group-hover:text-white"
                  }`}
                />
                <span className="truncate">Whale Radar</span>
              </Link>

              {/* Module 2: Multi-Chain Wallet Performance Profiler */}
              <Link
                href="/profiler"
                onClick={() => setMobileOpen(false)}
                className={`group flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  isWalletPerformance
                    ? "bg-[#131d31] text-white shadow-xs border border-purple-500/20"
                    : "text-slate-400 hover:text-white hover:bg-slate-800/50"
                }`}
              >
                <Activity
                  className={`w-5 h-5 shrink-0 ${
                    isWalletPerformance ? "text-purple-400" : "text-slate-400 group-hover:text-white"
                  }`}
                />
                <span className="truncate">Wallet Profiler</span>
              </Link>

              {/* Sub-chain links */}
              {isWalletPerformance && (
                <div className="pl-9 pr-2 space-y-1 pt-1 animate-in fade-in duration-200">
                  <Link
                    href="/solana"
                    onClick={() => {
                      setActiveChain("solana");
                      setMobileOpen(false);
                    }}
                    className={`block px-3 py-1.5 text-xs rounded-lg transition-colors ${
                      pathname === "/solana"
                        ? "bg-blue-600/20 text-blue-300 font-bold border border-blue-500/30"
                        : "text-slate-400 hover:text-white hover:bg-slate-800/40"
                    }`}
                  >
                    • Solana Analytics
                  </Link>
                  <Link
                    href="/ethereum"
                    onClick={() => {
                      setActiveChain("ethereum");
                      setMobileOpen(false);
                    }}
                    className={`block px-3 py-1.5 text-xs rounded-lg transition-colors ${
                      pathname === "/ethereum"
                        ? "bg-blue-600/20 text-blue-300 font-bold border border-blue-500/30"
                        : "text-slate-400 hover:text-white hover:bg-slate-800/40"
                    }`}
                  >
                    • Ethereum Analytics
                  </Link>
                  <Link
                    href="/leaderboard"
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg transition-colors ${
                      pathname === "/leaderboard"
                        ? "bg-indigo-600/20 text-indigo-300 font-bold border border-indigo-500/30"
                        : "text-slate-400 hover:text-white hover:bg-slate-800/40"
                    }`}
                  >
                    <BarChart3 className="w-3 h-3 shrink-0" />
                    Volume Leaderboard
                  </Link>
                </div>
              )}

              {/* Module 3: Testing & Reliability Cyber Lab */}
              <Link
                href="/testing-lab"
                onClick={() => setMobileOpen(false)}
                className={`group flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  isTestingLab
                    ? "bg-[#131d31] text-white shadow-xs border border-purple-500/20"
                    : "text-slate-400 hover:text-white hover:bg-slate-800/50"
                }`}
              >
                <Terminal
                  className={`w-5 h-5 shrink-0 ${
                    isTestingLab ? "text-purple-400" : "text-slate-400 group-hover:text-white"
                  }`}
                />
                <span className="truncate">Reliability Lab</span>
              </Link>

              {/* Module 4: Contract Screener */}
              <Link
                href="/contract-screener"
                onClick={() => setMobileOpen(false)}
                className={`group flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  isScreener
                    ? "bg-[#131d31] text-white shadow-xs border border-purple-500/20"
                    : "text-slate-400 hover:text-white hover:bg-slate-800/50"
                }`}
              >
                <ShieldAlert
                  className={`w-5 h-5 shrink-0 ${
                    isScreener ? "text-purple-400" : "text-slate-400 group-hover:text-white"
                  }`}
                />
                <span className="truncate">Contract Screener</span>
              </Link>
            </nav>
          </div>

          {/* System Telemetry & Quick Diagnostics */}
          <div className="px-3 pt-4 pb-2 border-t border-slate-800/60 mt-auto">
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-xs">
              <div className="flex items-center justify-between text-slate-300 font-semibold mb-1">
                <span>Cluster Node</span>
                <span className="text-emerald-400 text-[10px] bg-emerald-500/10 px-1.5 py-0.5 rounded font-mono">
                  ACTIVE
                </span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono space-y-0.5">
                <div>Latency: 28ms</div>
                <div>Block Height: 304,812,094</div>
                <div>EVM Sanitizer: Ready</div>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

export default Sidebar;

