import type { Metadata } from "next";
import { Moderustic } from "next/font/google";
import "@/styles/globals.css";
import { ChainScopeProvider } from "@/utils/store";

const moderustic = Moderustic({
  subsets: ["latin"],
  variable: "--font-moderustic",
  display: "swap",
});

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
    <html lang="en" className={`${moderustic.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans bg-[#f6f9f6] text-[#101912]">
        <ChainScopeProvider>
          {children}
        </ChainScopeProvider>
      </body>
    </html>
  );
}
