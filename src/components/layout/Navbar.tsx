"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Radio,
  Activity,
  Volume2,
  VolumeX,
  Play,
  Terminal,
  BarChart3,
  ShieldAlert,
} from "lucide-react";
import { useChainScope } from "@/utils/store";
import { playChime } from "@/utils/audio";
import { ActiveModuleType } from "@/types";
import { AnimatedBackground } from "@/components/motion-primitives/animated-background";
import { Magnetic } from "@/components/motion-primitives/magnetic";

export function Navbar(): React.JSX.Element {
  const pathname = usePathname();
  const router = useRouter();
  const {
    activeModule,
    setActiveModule,
    activeChain,
    setActiveChain,
    chimeEnabled,
    toggleChime,
    setSimModalOpen,
  } = useChainScope();

  const activeNavId =
    pathname === "/whale-radar" || (pathname === "/" && activeModule === "whale-radar")
      ? "whale-radar"
      : pathname.startsWith("/profiler") || pathname === "/solana" || pathname === "/ethereum" || (pathname === "/" && activeModule === "profiler")
      ? "profiler"
      : pathname === "/leaderboard"
      ? "leaderboard"
      : pathname.startsWith("/contract-screener") || (pathname === "/" && activeModule === "screener")
      ? "screener"
      : pathname.startsWith("/testing-lab") || pathname === "/diagnostics" || (pathname === "/" && activeModule === "testing-lab")
      ? "testing-lab"
      : activeModule;

  const handleModuleClick = (mod: ActiveModuleType, path: string) => {
    setActiveModule(mod);
    router.push(path);
  };

  const handleTestChime = () => {
    toggleChime();
    if (!chimeEnabled) {
      playChime(880, 0.15);
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-[#ffffff]/90 backdrop-blur-md border-b border-[#b2c8cd] px-4 sm:px-6 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
      {/* Left: Platform Identity & System Status */}
      <div className="flex items-center space-x-3.5">
        <Link href="/" className="flex items-center space-x-3 group cursor-pointer">
          <div className="w-9 h-9 rounded-xl bg-[#6b9e75] flex items-center justify-center font-bold text-[#ffffff] text-sm shadow-xs shrink-0">
            CS
          </div>
          <div className="min-w-0">
            <div className="flex items-center space-x-2">
              <span className="font-extrabold text-sm sm:text-base tracking-tight text-[#101912] leading-tight">
                ChainScope <span className="text-[#8aa2b2] font-normal">OS</span>
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#b2c8cd]/20 text-[#101912] border border-[#b2c8cd] font-mono uppercase tracking-wider">
                PROD UNIFIED
              </span>
            </div>
            <p className="text-[11px] text-[#8aa2b2] font-normal truncate mt-0.5">
              WhalePath Intelligence &amp; Reliability Platform
            </p>
          </div>
        </Link>
      </div>

      {/* Center: Module Navigation Pills */}
      <nav aria-label="Main Modules" className="flex items-center bg-[#f6f9f6] p-1 rounded-xl border border-[#b2c8cd] text-xs shadow-inner overflow-x-auto max-w-full">
        <AnimatedBackground
          defaultValue={activeNavId}
          className="rounded-lg bg-[#6b9e75] shadow-xs"
          transition={{
            type: "spring",
            bounce: 0,
            duration: 0.2,
          }}
        >
          {/* Module 1: Whale Radar */}
          <button
            type="button"
            data-id="whale-radar"
            onClick={() => handleModuleClick("whale-radar", "/whale-radar")}
            className="flex items-center space-x-2 px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap data-[checked=true]:text-[#ffffff] text-[#101912] hover:text-[#101912]"
          >
            <span className="flex items-center space-x-2">
              <Radio className="w-3.5 h-3.5 shrink-0" />
              <span>Whale Radar</span>
            </span>
          </button>

          {/* Module 2: Wallet Profiler */}
          <button
            type="button"
            data-id="profiler"
            onClick={() => handleModuleClick("profiler", "/profiler")}
            className="flex items-center space-x-2 px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap data-[checked=true]:text-[#ffffff] text-[#101912] hover:text-[#101912]"
          >
            <span className="flex items-center space-x-2">
              <Activity className="w-3.5 h-3.5 shrink-0" />
              <span>Wallet Profiler</span>
            </span>
          </button>

          {/* Module 2b: Volume Leaderboard */}
          <button
            type="button"
            data-id="leaderboard"
            onClick={() => router.push("/leaderboard")}
            className="flex items-center space-x-2 px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap data-[checked=true]:text-[#ffffff] text-[#101912] hover:text-[#101912]"
          >
            <span className="flex items-center space-x-2">
              <BarChart3 className="w-3.5 h-3.5 shrink-0" />
              <span>Leaderboard</span>
            </span>
          </button>

          {/* Module 2c: Contract Screener */}
          <button
            type="button"
            data-id="screener"
            onClick={() => handleModuleClick("screener", "/contract-screener")}
            className="flex items-center space-x-2 px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap data-[checked=true]:text-[#ffffff] text-[#101912] hover:text-[#101912]"
          >
            <span className="flex items-center space-x-2">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>Contract Screener</span>
            </span>
          </button>

          {/* Module 3: Testing & Reliability Lab */}
          <button
            type="button"
            data-id="testing-lab"
            onClick={() => handleModuleClick("testing-lab", "/testing-lab")}
            className="flex items-center space-x-2 px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap data-[checked=true]:text-[#ffffff] text-[#101912] hover:text-[#101912]"
          >
            <span className="flex items-center space-x-2">
              <Terminal className="w-3.5 h-3.5 shrink-0" />
              <span>Reliability Lab</span>
            </span>
          </button>
        </AnimatedBackground>
      </nav>

      {/* Right Controls: Chain Selector & Simulation */}
      <div className="flex items-center space-x-2.5 self-end md:self-auto">
        {/* Chain Selector */}
        <div className="flex items-center bg-[#f6f9f6] p-1 rounded-xl border border-[#b2c8cd] text-xs">
          <button
            type="button"
            onClick={() => setActiveChain("solana")}
            className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
              activeChain === "solana"
                ? "bg-[#6b9e75] text-[#ffffff] shadow-xs"
                : "text-[#101912] hover:bg-[#b2c8cd]/30"
            }`}
          >
            SOL
          </button>
          <button
            type="button"
            onClick={() => setActiveChain("ethereum")}
            className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
              activeChain === "ethereum"
                ? "bg-[#6b9e75] text-[#ffffff] shadow-xs"
                : "text-[#101912] hover:bg-[#b2c8cd]/30"
            }`}
          >
            ETH
          </button>
        </div>

        {/* Audio Alert Chime Toggle */}
        <button
          type="button"
          onClick={handleTestChime}
          title={chimeEnabled ? "Mute audio chimes" : "Enable audio chimes"}
          className={`p-2 rounded-xl border transition-all cursor-pointer ${
            chimeEnabled
              ? "bg-[#ffffff] border-[#6b9e75] text-[#6b9e75]"
              : "bg-[#f6f9f6] border-[#b2c8cd] text-[#8aa2b2] hover:text-[#101912]"
          }`}
        >
          {chimeEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
        </button>

        {/* Live Sync & Probe Trigger Button */}
        <Magnetic intensity={0.15}>
          <button
            type="button"
            onClick={() => setSimModalOpen(true)}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-[#6b9e75] hover:bg-[#6b9e75]/90 text-[#ffffff] font-semibold text-xs border border-[#6b9e75] shadow-xs transition-all cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Live Sync</span>
          </button>
        </Magnetic>
      </div>
    </header>
  );
}

export default Navbar;
