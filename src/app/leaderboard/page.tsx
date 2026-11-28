"use client";

import { Suspense } from "react";
import { Layout } from "@/components/layout/Layout";
import { TokenVolumeLeaderboard } from "@/modules/module-b";

function LeaderboardPageContent() {
  return (
    <Layout currentModule="profiler">
      <div className="min-h-screen flex flex-col bg-transparent text-[#101912]">
        <header className="border-b border-[#b2c8cd] bg-[#ffffff]/90 backdrop-blur-xl sticky top-0 z-30 px-4 sm:px-8 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="p-2 rounded-xl flex items-center justify-center shrink-0 bg-[#f6f9f6] text-[#6b9e75] border border-[#b2c8cd]">
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="18" y1="20" x2="18" y2="10" />
                <line x1="12" y1="20" x2="12" y2="4" />
                <line x1="6" y1="20" x2="6" y2="14" />
              </svg>
            </div>
            <div className="flex items-center space-x-2 text-xs sm:text-sm min-w-0">
              <span className="text-[#8aa2b2] shrink-0">Modules</span>
              <span className="text-[#b2c8cd] shrink-0">/</span>
              <span className="text-[#8aa2b2] shrink-0">Wallet Profiler</span>
              <span className="text-[#b2c8cd] shrink-0">/</span>
              <span className="font-bold text-[#101912] truncate">
                Token Volume Leaderboard
              </span>
            </div>
          </div>

          <div className="hidden sm:flex items-center space-x-2 px-3 py-1 rounded-full text-xs font-medium border border-[#6b9e75]/40 bg-[#6b9e75]/10 text-[#6b9e75] shrink-0">
            <span className="w-2 h-2 rounded-full bg-[#6b9e75]" />
            <span>DexScreener Live Feed</span>
          </div>
        </header>

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#101912]">
              Token Asset{" "}
              <span className="text-[#6b9e75]">Volume Leaderboard</span>
            </h1>
            <p className="text-sm text-[#8aa2b2]">
              Live Solana &amp; Ethereum pool rankings from DexScreener. Click{" "}
              <strong className="text-[#101912]">View</strong> on any token to inspect
              liquidity and interval volumes.
            </p>
          </div>

          <TokenVolumeLeaderboard />
        </main>

        <footer className="border-t border-[#b2c8cd] bg-[#ffffff] py-6 text-center text-xs text-[#8aa2b2]">
          <div className="max-w-5xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
            <span>
              ChainScope • Intelligent Blockchain Trading and Wallet Analytics Platform
            </span>
            <span>Powered by DexScreener Live Pair API</span>
          </div>
        </footer>
      </div>
    </Layout>
  );
}

export default function LeaderboardPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f6f9f6]" />}>
      <LeaderboardPageContent />
    </Suspense>
  );
}
