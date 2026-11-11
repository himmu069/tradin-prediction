"use client";

import { Suspense } from "react";
import { Layout } from "@/components/layout/Layout";
import { WalletProfiler } from "@/modules/module-b";
import { WalletWatchDashboard } from "@/modules/module-c";
import { TestingErrorTerminal } from "@/modules/module-a";
import { useChainScope } from "@/utils/store";

function UnifiedDashboardContent() {
  const { activeModule, activeChain, setActiveChain } = useChainScope();

  return (
    <Layout currentModule={activeModule === "profiler" ? activeChain : activeModule === "testing-lab" ? "testing-lab" : "walletwatch"}>
      {activeModule === "whale-radar" && <WalletWatchDashboard hideSidebar />}
      {activeModule === "profiler" && (
        <WalletProfiler chain={activeChain} onChainChange={setActiveChain} hideSidebar />
      )}
      {activeModule === "testing-lab" && <TestingErrorTerminal hideHeader />}
      {activeModule === "screener" && <WalletWatchDashboard hideSidebar />}
    </Layout>
  );
}

export default function RootPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#080D1A] flex items-center justify-center font-mono text-purple-400">Loading ChainScope OS...</div>}>
      <UnifiedDashboardContent />
    </Suspense>
  );
}

