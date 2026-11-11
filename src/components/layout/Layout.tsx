"use client";

import React from "react";
import { GlobalLiveTicker } from "./GlobalLiveTicker";
import { Navbar } from "./Navbar";
import { Sidebar } from "./Sidebar";
import { Footer } from "./Footer";
import { SimulationModal } from "../modals/SimulationModal";

interface LayoutProps {
  children: React.ReactNode;
  hideSidebar?: boolean;
  hideTicker?: boolean;
  currentModule?: "solana" | "ethereum" | "walletwatch" | "screener" | "testing-lab" | "profiler";
}

export function Layout({
  children,
  hideSidebar = false,
  hideTicker = false,
  currentModule,
}: LayoutProps): React.JSX.Element {
  return (
    <div className="min-h-screen bg-[#080D1A] text-slate-100 flex flex-col selection:bg-purple-600/30 selection:text-purple-200">
      {/* Global Live Market Ticker */}
      {!hideTicker && <GlobalLiveTicker />}

      {/* Unified Executive Navigation Bar */}
      <Navbar />

      {/* Main Workspace Frame: Sidebar + Content */}
      <div className="flex-1 flex flex-col lg:flex-row w-full min-w-0">
        {!hideSidebar && <Sidebar currentModule={currentModule} />}
        <main className="flex-1 w-full min-w-0 overflow-x-hidden">
          {children}
        </main>
      </div>

      {/* Unified Footer */}
      <Footer />

      {/* Global Simulation Modal */}
      <SimulationModal />
    </div>
  );
}

export default Layout;

