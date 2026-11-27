"use client";

import { Suspense } from "react";
import { Layout } from "@/components/layout/Layout";
import { WalletProfiler } from "@/modules/module-b";

export default function EthereumPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f6f9f6]" />}>
      <Layout currentModule="ethereum">
        <WalletProfiler chain="ethereum" hideSidebar />
      </Layout>
    </Suspense>
  );
}

