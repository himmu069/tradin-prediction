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
import { useNetworkStats } from "@/utils/useNetworkStats";
import { AnimatedBackground } from "@/components/motion-primitives/animated-background";

interface SidebarProps {
  currentModule?: "solana" | "ethereum" | "walletwatch" | "screener" | "testing-lab" | "profiler";
}

export function Sidebar({ currentModule }: SidebarProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState<boolean>(false);
  const { setActiveChain } = useChainScope();
  const { stats: networkStats, loading: networkLoading } = useNetworkStats();

  const ethGasText =
    networkStats?.ethereum.status === "online" && networkStats.ethereum.gasGwei !== null
      ? `${networkStats.ethereum.gasGwei} Gwei`
      : networkLoading
      ? "Probing..."
      : "Unavailable";

  const ethBlockText =
    networkStats?.ethereum.status === "online" && networkStats.ethereum.blockNumber !== null
      ? `#${networkStats.ethereum.blockNumber.toLocaleString()}`
      : networkLoading
      ? "Probing..."
      : "Unavailable";

  const solTpsText =
    networkStats?.solana.status === "online" && networkStats.solana.tps !== null
      ? `${networkStats.solana.tps.toLocaleString()} TPS`
      : networkLoading
      ? "Probing..."
      : "Unavailable";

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

  const activeSidebarId = isWhaleRadar
    ? "whale-radar"
    : isWalletPerformance
    ? "profiler"
    : isTestingLab
    ? "testing-lab"
    : isScreener
    ? "screener"
    : "whale-radar";

  return (
    <>
      {/* Mobile Top Bar with Hamburger */}
      <div className="lg:hidden flex items-center justify-between px-4 py-3 bg-[#ffffff] border-b border-[#b2c8cd] sticky top-0 z-50">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 rounded-lg bg-[#6b9e75] flex items-center justify-center font-bold text-[#ffffff] text-xs shadow-xs">
            CS
          </div>
          <div>
            <div className="font-bold text-sm text-[#101912] leading-tight">ChainScope OS</div>
            <div className="text-[10px] text-[#8aa2b2]">Institutional Suite</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="p-2 rounded-lg bg-[#f6f9f6] text-[#101912] border border-[#b2c8cd] hover:bg-[#b2c8cd]/20 cursor-pointer"
          aria-label="Toggle navigation"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-[#101912]/40 z-40 backdrop-blur-xs"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 shrink-0 bg-[#ffffff]/95 backdrop-blur-md border-r border-[#b2c8cd] flex flex-col justify-between transition-transform duration-200 ease-in-out ${
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="flex flex-col flex-1 overflow-y-auto">
          {/* Header Brand */}
          <div className="p-5 flex items-center space-x-3.5 border-b border-[#b2c8cd]">
            <div className="w-10 h-10 rounded-xl bg-[#6b9e75] flex items-center justify-center font-bold text-[#ffffff] text-base shadow-xs shrink-0">
              CS
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-base text-[#101912] tracking-tight leading-tight truncate">
                ChainScope <span className="text-[#8aa2b2]">OS</span>
              </h1>
              <p className="text-xs text-[#8aa2b2] font-normal leading-tight truncate mt-0.5">
                Unified Intelligence Suite
              </p>
            </div>
          </div>

          {/* Core Modules Navigation */}
          <div className="px-3 pt-5 pb-2">
            <div className="px-3 pb-2 text-[11px] font-bold text-[#8aa2b2] uppercase tracking-wider">
              Modules
            </div>

            <nav className="space-y-1.5 flex flex-col">
              <AnimatedBackground
                defaultValue={activeSidebarId}
                className="rounded-xl bg-[#6b9e75] shadow-xs"
                transition={{
                  type: "spring",
                  bounce: 0,
                  duration: 0.2,
                }}
              >
                {/* Module 1: Whale Radar & Live Terminal */}
                <Link
                  data-id="whale-radar"
                  href="/whale-radar"
                  onClick={() => setMobileOpen(false)}
                  className="group flex items-center w-full px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors data-[checked=true]:text-[#ffffff] text-[#101912] hover:bg-[#b2c8cd]/20"
                >
                  <span className="flex items-center space-x-3 w-full">
                    <Radio className="w-5 h-5 shrink-0" />
                    <span className="truncate">Whale Radar</span>
                  </span>
                </Link>

                {/* Module 2: Multi-Chain Wallet Performance Profiler */}
                <Link
                  data-id="profiler"
                  href="/profiler"
                  onClick={() => setMobileOpen(false)}
                  className="group flex items-center w-full px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors data-[checked=true]:text-[#ffffff] text-[#101912] hover:bg-[#b2c8cd]/20"
                >
                  <span className="flex items-center space-x-3 w-full">
                    <Activity className="w-5 h-5 shrink-0" />
                    <span className="truncate">Wallet Profiler</span>
                  </span>
                </Link>

                {/* Module 3: Testing & Reliability Cyber Lab */}
                <Link
                  data-id="testing-lab"
                  href="/testing-lab"
                  onClick={() => setMobileOpen(false)}
                  className="group flex items-center w-full px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors data-[checked=true]:text-[#ffffff] text-[#101912] hover:bg-[#b2c8cd]/20"
                >
                  <span className="flex items-center space-x-3 w-full">
                    <Terminal className="w-5 h-5 shrink-0" />
                    <span className="truncate">Reliability Lab</span>
                  </span>
                </Link>

                {/* Module 4: Contract Screener */}
                <Link
                  data-id="screener"
                  href="/contract-screener"
                  onClick={() => setMobileOpen(false)}
                  className="group flex items-center w-full px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors data-[checked=true]:text-[#ffffff] text-[#101912] hover:bg-[#b2c8cd]/20"
                >
                  <span className="flex items-center space-x-3 w-full">
                    <ShieldAlert className="w-5 h-5 shrink-0" />
                    <span className="truncate">Contract Screener</span>
                  </span>
                </Link>
              </AnimatedBackground>

              {/* Sub-chain links */}
              {isWalletPerformance && (
                <div className="pl-9 pr-2 space-y-1 pt-1">
                  <Link
                    href="/solana"
                    onClick={() => {
                      setActiveChain("solana");
                      setMobileOpen(false);
                    }}
                    className={`block px-3 py-1.5 text-xs rounded-lg transition-colors ${
                      pathname === "/solana"
                        ? "bg-[#b2c8cd]/40 text-[#101912] font-bold border border-[#b2c8cd]"
                        : "text-[#101912] hover:bg-[#b2c8cd]/20"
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
                        ? "bg-[#b2c8cd]/40 text-[#101912] font-bold border border-[#b2c8cd]"
                        : "text-[#101912] hover:bg-[#b2c8cd]/20"
                    }`}
                  >
                    • Ethereum Analytics
                  </Link>
                  <Link
                    href="/leaderboard"
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg transition-colors ${
                      pathname === "/leaderboard"
                        ? "bg-[#b2c8cd]/40 text-[#101912] font-bold border border-[#b2c8cd]"
                        : "text-[#101912] hover:bg-[#b2c8cd]/20"
                    }`}
                  >
                    <BarChart3 className="w-3 h-3 shrink-0" />
                    Volume Leaderboard
                  </Link>
                </div>
              )}
            </nav>
          </div>

          {/* Honest Runtime Scope & Diagnostics Link */}
          <div className="px-3 pt-4 pb-2 border-t border-[#b2c8cd] mt-auto">
            <div className="p-3 rounded-xl bg-[#f6f9f6] border border-[#b2c8cd] text-xs space-y-1.5">
              <div className="flex items-center justify-between text-[#101912] font-semibold">
                <span>Runtime Scope</span>
                <Link
                  href="/diagnostics"
                  onClick={() => setMobileOpen(false)}
                  className="text-[#6b9e75] text-[10px] hover:underline font-mono font-bold"
                >
                  Live Probes &rarr;
                </Link>
              </div>
              <div className="text-[11px] text-[#8aa2b2] font-mono space-y-0.5">
                <div className="flex justify-between">
                  <span>ETH Gas:</span>
                  <span className={ethGasText === "Unavailable" ? "text-[#b91c1c] font-semibold" : "text-[#101912] font-semibold"}>
                    {ethGasText}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>ETH Block:</span>
                  <span className={ethBlockText === "Unavailable" ? "text-[#b91c1c] font-semibold" : "text-[#101912] font-semibold"}>
                    {ethBlockText}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>SOL Throughput:</span>
                  <span className={solTpsText === "Unavailable" ? "text-[#b91c1c] font-semibold" : "text-[#101912] font-semibold"}>
                    {solTpsText}
                  </span>
                </div>
                <div className="pt-1 border-t border-[#b2c8cd]/50 text-[10px]">
                  Store: SQLite (node:sqlite)
                </div>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

export default Sidebar;
