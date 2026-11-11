import type { Metadata } from "next";
import "@/styles/globals.css";
import { ChainScopeProvider } from "@/utils/store";

export const metadata: Metadata = {
  title: "ChainScope OS | Unified Blockchain Intelligence & Reliability Platform",
  description:
    "Institutional multi-module cryptocurrency intelligence platform. Real-time wallet performance profiling, whale radar & alert engine, and full-spectrum testing and reliability verification suites.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark h-full antialiased">
      <body className="min-h-full flex flex-col font-sans bg-[#080D1A] text-slate-100">
        <ChainScopeProvider>
          {children}
        </ChainScopeProvider>
      </body>
    </html>
  );
}

