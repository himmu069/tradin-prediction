"use client";

import React from "react";
import Link from "next/link";
import { ShieldAlert, Radio, Activity, ArrowRight } from "lucide-react";

export function ContractScreenerPlaceholder(): React.JSX.Element {
  return (
    <div className="min-h-[70vh] flex items-center justify-center p-6">
      <div className="max-w-xl w-full bg-[#ffffff] border border-[#b2c8cd] rounded-3xl p-8 shadow-xs space-y-5 text-center">
        <div className="w-12 h-12 rounded-2xl bg-[#6b9e75]/15 border border-[#6b9e75]/30 text-[#6b9e75] flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <span className="inline-block px-3 py-1 rounded-full bg-[#f6f9f6] border border-[#b2c8cd] text-[#8aa2b2] font-mono text-[11px] font-bold uppercase tracking-wider">
            Roadmap Module
          </span>
          <h1 className="text-xl font-extrabold text-[#101912] tracking-tight">
            Phase 2 — Module 2: Smart Contract &amp; Honeypot Screener (Coming Next)
          </h1>
          <p className="text-sm text-[#8aa2b2] leading-relaxed">
            This route previously duplicated Whale Radar. Dedicated on-chain EVM &amp; SPL bytecode,
            mint authority, and honeypot verification will be delivered in Phase 2.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            href="/whale-radar"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#6b9e75] hover:bg-[#6b9e75]/90 text-[#ffffff] text-xs font-bold transition-colors"
          >
            <Radio className="w-4 h-4" />
            <span>Open Live Whale Radar</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link
            href="/profiler"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#f6f9f6] hover:bg-[#b2c8cd]/20 border border-[#b2c8cd] text-[#101912] text-xs font-bold transition-colors"
          >
            <Activity className="w-4 h-4 text-[#6b9e75]" />
            <span>Open Wallet Profiler</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
