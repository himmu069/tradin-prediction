"use client";

import { Suspense } from "react";
import { Layout } from "@/components/layout/Layout";
import { WalletProfiler } from "@/modules/module-b";
import { useChainScope } from "@/utils/store";

function ProfilerPageContent() {
  const { activeChain, setActiveChain } = useChainScope();

  return (
    <Layout currentModule={activeChain}>
      <WalletProfiler chain={activeChain} onChainChange={setActiveChain} hideSidebar />
    </Layout>
  );
}

export default function ProfilerPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#080D1A]" />}>
      <ProfilerPageContent />
    </Suspense>
  );
}

