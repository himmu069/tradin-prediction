"use client";

import { Suspense } from "react";
import { Layout } from "@/components/layout/Layout";
import { WalletWatchDashboard } from "@/modules/module-c";

export default function WalletWatchPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f6f9f6]" />}>
      <Layout currentModule="walletwatch">
        <WalletWatchDashboard hideSidebar />
      </Layout>
    </Suspense>
  );
}

