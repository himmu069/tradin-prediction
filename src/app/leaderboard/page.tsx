"use client";

import { Suspense } from "react";
import { Layout } from "@/components/layout/Layout";
import { TokenVolumeLeaderboard } from "@/modules/module-b";

function LeaderboardPageContent() {
  return (
    <Layout currentModule="profiler">
      <div className="min-h-screen flex flex-col bg-[#080D1A] text-slate-100">
        {/* Page Header */}
        <header className="border-b border-slate-800/80 bg-[#0A0F1D]/80 backdrop-blur-xl sticky top-0 z-30 px-4 sm:px-8 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="p-2 rounded-xl flex items-center justify-center shrink-0 bg-indigo-500/10 text-indigo-400 border border-indigo-500/30">
              {/* BarChart icon inline */}
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="20" x2="18" y2="10" />
                <line x1="12" y1="20" x2="12" y2="4" />
                <line x1="6" y1="20" x2="6" y2="14" />
              </svg>
            </div>
            <div className="flex items-center space-x-2 text-xs sm:text-sm min-w-0">
              <span className="text-slate-400 shrink-0">Modules</span>
              <span className="text-slate-600 shrink-0">/</span>
              <span className="text-slate-400 shrink-0">Wallet Profiler</span>
              <span className="text-slate-600 shrink-0">/</span>
              <span className="font-bold text-white truncate">Token Volume Leaderboard</span>
            </div>
          </div>

          {/* Live status badge */}
          <div className="hidden sm:flex items-center space-x-2 px-3 py-1 rounded-full text-xs font-medium border border-emerald-500/30 bg-emerald-950/40 text-emerald-300 shrink-0">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span>Live Volume Data</span>
          </div>
        </header>

        {/* Main content */}
        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
          {/* Page title */}
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Token Asset{" "}
              <span className="bg-gradient-to-r from-indigo-400 via-purple-300 to-cyan-400 bg-clip-text text-transparent">
                Volume Leaderboard
              </span>
            </h1>
            <p className="text-sm text-slate-400">
              Ranked breakdown of on-chain token transfer volumes. Click <strong className="text-slate-200">View</strong> on any asset to open its interactive chart.
            </p>
          </div>

          {/* The leaderboard */}
          <TokenVolumeLeaderboard />
        </main>

        {/* Footer */}
        <footer className="border-t border-slate-800/80 bg-[#0A0F1D] py-6 text-center text-xs text-slate-400">
          <div className="max-w-5xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
            <span>ChainScope • Intelligent Blockchain Trading and Wallet Analytics Platform</span>
            <span>Powered by Alchemy Mainnet JSON-RPC</span>
          </div>
        </footer>
      </div>
    </Layout>
  );
}

export default function LeaderboardPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#080D1A]" />}>
      <LeaderboardPageContent />
    </Suspense>
  );
}

