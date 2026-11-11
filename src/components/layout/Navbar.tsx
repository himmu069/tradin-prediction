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
} from "lucide-react";
import { useChainScope } from "@/utils/store";
import { playChime } from "@/utils/audio";
import { ActiveModuleType, ChainType } from "@/types";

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
    <header className="sticky top-0 z-40 bg-[#0A0F1D]/95 backdrop-blur-xl border-b border-slate-800/80 px-4 sm:px-6 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-md">
      {/* Left: Platform Identity & System Status */}
      <div className="flex items-center space-x-3.5">
        <Link href="/" className="flex items-center space-x-3 group cursor-pointer">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-purple-600 flex items-center justify-center font-black text-white text-sm shadow-md shadow-purple-600/20 group-hover:scale-105 transition-transform shrink-0">
            CS
          </div>
          <div className="min-w-0">
            <div className="flex items-center space-x-2">
              <span className="font-extrabold text-sm sm:text-base tracking-tight text-white leading-tight">
                ChainScope <span className="text-purple-400 font-normal">OS</span>
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/15 text-purple-300 border border-purple-500/30 font-mono uppercase tracking-wider">
                PROD UNIFIED
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-normal truncate mt-0.5">
              WhalePath Intelligence &amp; Reliability Platform
            </p>
          </div>
        </Link>
      </div>

      {/* Center: Module Navigation Pills */}
      <nav aria-label="Main Modules" className="flex items-center bg-slate-900/90 p-1 rounded-xl border border-slate-800 text-xs shadow-inner overflow-x-auto max-w-full">
        {/* Module 1: Whale Radar */}
        <button
          type="button"
          onClick={() => handleModuleClick("whale-radar", "/whale-radar")}
          className={`flex items-center space-x-2 px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap ${
            pathname === "/whale-radar" || (pathname === "/" && activeModule === "whale-radar")
              ? "bg-purple-600 text-white shadow-md shadow-purple-600/30"
              : "text-slate-400 hover:text-white hover:bg-slate-800/60"
          }`}
        >
          <Radio className="w-3.5 h-3.5 shrink-0" />
          <span>Whale Radar</span>
        </button>

        {/* Module 2: Wallet Profiler */}
        <button
          type="button"
          onClick={() => handleModuleClick("profiler", "/profiler")}
          className={`flex items-center space-x-2 px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap ${
            pathname.startsWith("/profiler") || pathname === "/solana" || pathname === "/ethereum" || (pathname === "/" && activeModule === "profiler")
              ? "bg-purple-600 text-white shadow-md shadow-purple-600/30"
              : "text-slate-400 hover:text-white hover:bg-slate-800/60"
          }`}
        >
          <Activity className="w-3.5 h-3.5 shrink-0" />
          <span>Wallet Profiler</span>
        </button>

        {/* Module 2b: Volume Leaderboard */}
        <button
          type="button"
          onClick={() => router.push("/leaderboard")}
          className={`flex items-center space-x-2 px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap ${
            pathname === "/leaderboard"
              ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/30"
              : "text-slate-400 hover:text-white hover:bg-slate-800/60"
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5 shrink-0" />
          <span>Leaderboard</span>
        </button>

        {/* Module 3: Testing & Reliability Lab */}
        <button
          type="button"
          onClick={() => handleModuleClick("testing-lab", "/testing-lab")}
          className={`flex items-center space-x-2 px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap ${
            pathname.startsWith("/testing-lab") || pathname === "/diagnostics" || (pathname === "/" && activeModule === "testing-lab")
              ? "bg-purple-600 text-white shadow-md shadow-purple-600/30"
              : "text-slate-400 hover:text-white hover:bg-slate-800/60"
          }`}
        >
          <Terminal className="w-3.5 h-3.5 shrink-0" />
          <span>Reliability Lab</span>
        </button>
      </nav>

      {/* Right Controls: Chain Selector & Simulation */}
      <div className="flex items-center space-x-2.5 self-end md:self-auto">
        {/* Chain Selector */}
        <div className="flex items-center bg-slate-900/90 p-1 rounded-xl border border-slate-800 text-xs">
          <button
            type="button"
            onClick={() => setActiveChain("solana")}
            className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
              activeChain === "solana"
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-400 hover:text-white"
            }`}
          >
            SOL
          </button>
          <button
            type="button"
            onClick={() => setActiveChain("ethereum")}
            className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
              activeChain === "ethereum"
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-400 hover:text-white"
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
              ? "bg-slate-800/80 border-slate-700 text-purple-400 hover:text-purple-300"
              : "bg-slate-900/50 border-slate-800 text-slate-500 hover:text-slate-400"
          }`}
        >
          {chimeEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
        </button>

        {/* Live Simulation Button */}
        <button
          type="button"
          onClick={() => setSimModalOpen(true)}
          className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-semibold text-xs shadow-md shadow-purple-600/20 transition-all cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>Simulate</span>
        </button>
      </div>
    </header>
  );
}

export default Navbar;

