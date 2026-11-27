"use client";

import React from "react";
import Link from "next/link";
import { Shield, Cpu } from "lucide-react";

export function Footer(): React.JSX.Element {
  return (
    <footer className="w-full bg-[#ffffff] border-t border-[#b2c8cd] px-4 sm:px-6 py-4 mt-auto text-xs text-[#8aa2b2]">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
        {/* Left: Platform Stack */}
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-1.5 font-mono text-[11px]">
            <span className="w-2 h-2 rounded-full bg-[#6b9e75]" />
            <span className="text-[#101912] font-semibold">CHAINSCOPE OS</span>
          </div>
          <span className="text-[#b2c8cd]">•</span>
          <span className="text-[#8aa2b2] font-mono text-[11px]">
            Next.js App Router • SQLite (node:sqlite) • In-Memory TTL Cache
          </span>
        </div>

        {/* Center: Active Capabilities */}
        <div className="flex items-center space-x-4 text-[11px] font-mono">
          <span className="flex items-center space-x-1 text-[#101912]">
            <Cpu className="w-3.5 h-3.5 text-[#6b9e75]" />
            <span>Solana &amp; Ethereum Mainnet</span>
          </span>
          <span className="flex items-center space-x-1 text-[#101912]">
            <Shield className="w-3.5 h-3.5 text-[#8aa2b2]" />
            <span>Zod Quarantine Gate</span>
          </span>
        </div>

        {/* Right: Quick Links */}
        <div className="flex items-center space-x-3 text-[#8aa2b2]">
          <Link href="/diagnostics" className="hover:text-[#6b9e75] transition-colors">
            Diagnostics
          </Link>
          <span className="text-[#b2c8cd]">|</span>
          <Link href="/testing-lab" className="hover:text-[#6b9e75] transition-colors">
            Verification
          </Link>
          <span className="text-[#b2c8cd]">|</span>
          <a
            href="/walletwatch-standalone.html"
            target="_blank"
            rel="noreferrer"
            className="hover:text-[#6b9e75] transition-colors"
          >
            Standalone Terminal
          </a>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
