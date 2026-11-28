"use client";

import { Suspense } from "react";
import { Layout } from "@/components/layout/Layout";
import { ContractScreenerPlaceholder } from "@/components/ContractScreenerPlaceholder";

export default function ContractScreenerPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f6f9f6]" />}>
      <Layout currentModule="screener">
        <ContractScreenerPlaceholder />
      </Layout>
    </Suspense>
  );
}
