"use client";

import { Suspense } from "react";
import { Layout } from "@/components/layout/Layout";
import { TestingErrorTerminal } from "@/modules/module-a";

export default function DiagnosticsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f6f9f6]" />}>
      <Layout currentModule="testing-lab">
        <TestingErrorTerminal initialTab="verification" hideHeader />
      </Layout>
    </Suspense>
  );
}

