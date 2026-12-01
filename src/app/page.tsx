"use client";

import { Suspense } from "react";
import { Layout } from "@/components/layout/Layout";
import { WalletProfiler } from "@/modules/module-b";
import { WalletWatchDashboard } from "@/modules/module-c";
import { TestingErrorTerminal } from "@/modules/module-a";
import { ContractScreener } from "@/modules/module-2";
import { useChainScope } from "@/utils/store";
import { TransitionPanel } from "@/components/motion-primitives/transition-panel";

const MODULE_ORDER = ["whale-radar", "profiler", "testing-lab", "screener"] as const;

function UnifiedDashboardContent() {
  const { activeModule, activeChain, setActiveChain } = useChainScope();
  const activeIndex = Math.max(0, MODULE_ORDER.indexOf(activeModule as (typeof MODULE_ORDER)[number]));

  const currentLayoutModule =
    activeModule === "profiler"
      ? activeChain
      : activeModule === "testing-lab"
      ? "testing-lab"
      : activeModule === "screener"
      ? "screener"
      : "walletwatch";

  return (
    <Layout currentModule={currentLayoutModule}>
      <TransitionPanel
        activeIndex={activeIndex}
        transition={{ duration: 0.18, ease: "easeInOut" }}
        variants={{
          enter: { opacity: 0, y: 4 },
          center: { opacity: 1, y: 0 },
          exit: { opacity: 0, y: -4 },
        }}
      >
        <WalletWatchDashboard hideSidebar />
        <WalletProfiler chain={activeChain} onChainChange={setActiveChain} hideSidebar />
        <TestingErrorTerminal hideHeader />
        <ContractScreener hideSidebar />
      </TransitionPanel>
    </Layout>
  );
}

export default function RootPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f6f9f6] flex items-center justify-center font-mono text-[#6b9e75]">Loading ChainScope OS...</div>}>
      <UnifiedDashboardContent />
    </Suspense>
  );
}
