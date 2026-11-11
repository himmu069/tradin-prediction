"use client";

import React from "react";
import Link from "next/link";
import { Terminal, Shield, Cpu, Activity } from "lucide-react";

export function Footer(): React.JSX.Element {
  return (
    <footer className="w-full bg-[#070B16] border-t border-slate-800/80 px-4 sm:px-6 py-4 mt-auto text-xs text-slate-400">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
        {/* Left: System Health & Uptime */}
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-1.5 font-mono text-[11px]">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-slate-200 font-semibold">SYSTEMS NORMAL</span>
          </div>
          <span className="text-slate-600">•</span>
          <span className="text-slate-400 font-mono text-[11px]">Node v26.4 • Next.js App Router • SQLite / Redis Sync</span>
        </div>

        {/* Center: Active Capabilities */}
        <div className="flex items-center space-x-4 text-[11px] font-mono">
          <span className="flex items-center space-x-1 text-slate-300">
            <Cpu className="w-3.5 h-3.5 text-blue-400" />
            <span>Solana RPC &amp; Ethers v6</span>
          </span>
          <span className="flex items-center space-x-1 text-slate-300">
            <Shield className="w-3.5 h-3.5 text-purple-400" />
            <span>Zero-Trust Block Sanitizer</span>
          </span>
        </div>

        {/* Right: Quick Links */}
        <div className="flex items-center space-x-3 text-slate-400">
          <Link href="/diagnostics" className="hover:text-purple-300 transition-colors">
            Diagnostics
          </Link>
          <span className="text-slate-700">|</span>
          <Link href="/testing-lab" className="hover:text-purple-300 transition-colors">
            Verification
          </Link>
          <span className="text-slate-700">|</span>
          <a
            href="/walletwatch-standalone.html"
            target="_blank"
            rel="noreferrer"
            className="hover:text-purple-300 transition-colors"
          >
            Standalone Terminal
          </a>
        </div>
      </div>
    </footer>
  );
}

export default Footer;

