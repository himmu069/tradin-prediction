"use client";

import { Suspense } from "react";
import { Layout } from "@/components/layout/Layout";
import { WalletProfiler } from "@/modules/module-b";

export default function SolanaPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f6f9f6]" />}>
      <Layout currentModule="solana">
        <WalletProfiler chain="solana" hideSidebar />
      </Layout>
    </Suspense>
  );
}

