"use client";

import { useState, useCallback, useMemo, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { useChainScope } from "@/utils/store";
import { AnimatedNumber } from "@/components/motion-primitives/animated-number";
import { Spotlight } from "@/components/motion-primitives/spotlight";
import { SlidingNumber } from "@/components/motion-primitives/sliding-number";
import { TextScramble } from "@/components/motion-primitives/text-scramble";
import { Magnetic } from "@/components/motion-primitives/magnetic";
import { isValidSolanaAddress, isValidEthereumAddress } from "@/utils/formatters";
import { analyzeWalletTransactions } from "@/lib/wallet-analytics";
import {
  Search,
  Wallet,
  TrendingUp,
  TrendingDown,
  ExternalLink,
  Copy,
  Check,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  Sparkles,
  Activity,
  Filter,
  ShieldCheck,
  Zap,
  Flame,
  Bot,
  Coins,
  Gauge,
  Timer,
  ChevronLeft,
  ChevronRight,
  Download,
  ArrowUpDown,
  Layers,
} from "lucide-react";
import Link from "next/link";
import { Sidebar } from "@/components/shared/Sidebar";
import {
  PersonaTag,
  WalletProfileData,
  SortField,
  SortOrder,
  TimeFrame,
} from "@/types";
import {
  truncate,
  formatRelativeTime,
  formatTokenAmount,
  SAMPLE_WALLETS_SOL,
  SAMPLE_WALLETS_ETH,
  PAGE_SIZE,
  TIME_FRAME_OPTIONS,
} from "@/lib";
import { TokenVolumeLeaderboard } from "./TokenVolumeLeaderboard";

function formatCrypto(amount: number, symbol: string): string {
  const prefix = amount > 0 ? "+" : "";
  return `${prefix}${amount.toFixed(4)} ${symbol}`;
}

function getPersonaBadge(persona: PersonaTag) {
  switch (persona) {
    case "Consistent Scalper":
      return {
        label: "Consistent Scalper",
        icon: Zap,
        badgeStyle: "bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30",
      };
    case "Windfall Winner":
      return {
        label: "Windfall Winner",
        icon: Flame,
        badgeStyle: "bg-[#8aa2b2]/20 text-[#101912] border border-[#8aa2b2]/40",
      };
    case "DEX Arbitrage / Bot":
      return {
        label: "DEX Arbitrage / Bot",
        icon: Bot,
        badgeStyle: "bg-[#b2c8cd]/30 text-[#101912] border border-[#b2c8cd]",
      };
    case "Degen Trader":
      return {
        label: "Degen Trader",
        icon: TrendingDown,
        badgeStyle: "bg-[#8aa2b2]/20 text-[#101912] border border-[#8aa2b2]/40",
      };
    case "Whale / Diamond Hands":
      return {
        label: "Whale / Diamond Hands",
        icon: Wallet,
        badgeStyle: "bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30",
      };
    default:
      return {
        label: "Standard Wallet",
        icon: Coins,
        badgeStyle: "bg-[#f6f9f6] text-[#101912] border border-[#b2c8cd]",
      };
  }
}

interface WalletProfilerProps {
  chain: "solana" | "ethereum";
  hideSidebar?: boolean;
  onChainChange?: (chain: "solana" | "ethereum") => void;
}

export function WalletProfiler({
  chain,
  hideSidebar = false,
  onChainChange,
}: WalletProfilerProps) {
  const isSolana = chain === "solana";
  const currencySymbol = isSolana ? "SOL" : "ETH";
  const sampleWallets = isSolana ? SAMPLE_WALLETS_SOL : SAMPLE_WALLETS_ETH;
  const explorerName = isSolana ? "Solscan" : "Etherscan";
  const explorerUrl = isSolana ? "https://solscan.io" : "https://etherscan.io";

  const [addressInput, setAddressInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<WalletProfileData | null>(null);
  const [copiedSig, setCopiedSig] = useState<string | null>(null);
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<"all" | "wins" | "losses" | "neutral">("all");
  const [sortField, setSortField] = useState<SortField>("date");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [timeFrame, setTimeFrame] = useState<TimeFrame>("all");
  const [showModal, setShowModal] = useState(false);
  const [clientNowMs, setClientNowMs] = useState<number>(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setClientNowMs(Date.now());
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const handleAnalyze = useCallback(
    async (targetAddress: string) => {
      const cleaned = targetAddress.trim();
      if (!cleaned) {
        setError(`Please enter a ${isSolana ? "Solana" : "Ethereum"} wallet address.`);
        return;
      }

      setLoading(true);
      setError(null);
      setCurrentPage(1);
      setTimeFrame("all");

      const endpoint = isSolana
        ? `/api/wallet/${encodeURIComponent(cleaned)}`
        : `/api/wallet/ethereum/${encodeURIComponent(cleaned)}`;

      try {
        const response = await fetch(endpoint, { cache: "no-store" });
        const contentType = response.headers.get("content-type");

        if (!response.ok) {
          const errorText = await response.text();
          let parsedError = "";
          try {
            const parsed = JSON.parse(errorText) as { error?: string; message?: string };
            parsedError = parsed.error || parsed.message || "";
          } catch {
            // non-JSON response
          }
          throw new Error(
            parsedError || `API error (${response.status}): ${errorText.slice(0, 150)}`
          );
        }

        if (!contentType || !contentType.includes("application/json")) {
          throw new Error(
            "Received non-JSON response from server. Check API route routing."
          );
        }

        const result = (await response.json()) as WalletProfileData;
        setData(result);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "An unexpected error occurred.";
        setError(msg);
        setData(null);
      } finally {
        setLoading(false);
      }
    },
    [isSolana]
  );

  const searchParams = useSearchParams();
  const {
    selectedWalletAddress,
    setSelectedWalletAddress,
    autoAnalyze,
    setAutoAnalyze,
  } = useChainScope();
  const processedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const queryAddress = searchParams?.get("address") || selectedWalletAddress;

    if (queryAddress && queryAddress.trim()) {
      const trimmed = queryAddress.trim();
      const isSol = isValidSolanaAddress(trimmed);
      const isEth = isValidEthereumAddress(trimmed);

      if (isSol && !isSolana && onChainChange) {
        onChainChange("solana");
        return;
      }
      if (isEth && isSolana && onChainChange) {
        onChainChange("ethereum");
        return;
      }

      const key = `${chain}:${trimmed}`;
      setAddressInput(trimmed);

      if (processedKeyRef.current !== key) {
        processedKeyRef.current = key;
        void handleAnalyze(trimmed);
      }

      if (selectedWalletAddress) {
        setSelectedWalletAddress(null);
      }
      if (autoAnalyze) {
        setAutoAnalyze(false);
      }
    } else {
      const defaultAddress = isSolana
        ? "DfXygSm4jCyNCybVYYK6DwvWqjKee8pbDmJGcLWNDXjh"
        : "0xE592427A0AEce92De3Edee1F18E0157C05861564";
      const key = `${chain}:${defaultAddress}`;

      if (
        processedKeyRef.current === null ||
        !processedKeyRef.current.startsWith(`${chain}:`)
      ) {
        processedKeyRef.current = key;
        setAddressInput(defaultAddress);
        void handleAnalyze(defaultAddress);
      }
    }
  }, [
    chain,
    searchParams,
    selectedWalletAddress,
    autoAnalyze,
    isSolana,
    handleAnalyze,
    onChainChange,
    setSelectedWalletAddress,
    setAutoAnalyze,
  ]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void handleAnalyze(addressInput);
  };

  const handleCopy = (text: string, isAddr = false) => {
    void navigator.clipboard.writeText(text);
    if (isAddr) {
      setCopiedAddress(true);
      setToastMessage(`Address copied: ${truncate(text, 6, 6)}`);
      setTimeout(() => setCopiedAddress(false), 2000);
    } else {
      setCopiedSig(text);
      setToastMessage(`Signature copied: ${truncate(text, 6, 6)}`);
      setTimeout(() => setCopiedSig(null), 2000);
    }
    setTimeout(() => setToastMessage(null), 2500);
  };

  const filteredStats = useMemo(() => {
    const allTxs = data?.recentTransactions ?? [];
    const cutoffSec =
      TIME_FRAME_OPTIONS.find((o) => o.key === timeFrame)?.seconds ?? null;
    const nowSec = Math.floor(clientNowMs / 1000);

    const txs =
      cutoffSec && nowSec > 0
        ? allTxs.filter(
            (tx) =>
              tx.blockTime !== null && nowSec - (tx.blockTime as number) <= cutoffSec
          )
        : allTxs;

    if (timeFrame === "all" && data) {
      return {
        txs,
        realizedPnl: data.realizedPnl,
        netFlow: data.netFlow,
        winRate: data.winRate,
        consistencyScore: data.consistencyScore,
        tradeFrequencyPerDay: data.tradeFrequencyPerDay,
        avgHoldingDurationHours: data.avgHoldingDurationHours,
        winsCount: data.winningTransactions,
        lossesCount: data.losingTransactions,
        tokenPnl: data.tokenPnl ?? [],
      };
    }

    const analyzed = analyzeWalletTransactions(txs);
    return {
      txs,
      realizedPnl: analyzed.realizedPnl,
      netFlow: analyzed.netFlow,
      winRate: analyzed.winRate,
      consistencyScore: analyzed.consistencyScore,
      tradeFrequencyPerDay: analyzed.tradeFrequencyPerDay,
      avgHoldingDurationHours: analyzed.avgHoldingDurationHours,
      winsCount: analyzed.winningTransactions,
      lossesCount: analyzed.losingTransactions,
      tokenPnl: analyzed.tokenPnl,
    };
  }, [data, timeFrame, clientNowMs]);

  const displayedTransactions = useMemo(() => {
    let list = [...filteredStats.txs];

    if (filterType === "wins") list = list.filter((tx) => tx.solChange > 0);
    else if (filterType === "losses") list = list.filter((tx) => tx.solChange < 0);
    else if (filterType === "neutral") list = list.filter((tx) => tx.solChange === 0);

    list.sort((a, b) => {
      let comp = 0;
      if (sortField === "date") {
        const timeA =
          a.blockTime ?? (a.timestamp ? new Date(a.timestamp).getTime() / 1000 : 0);
        const timeB =
          b.blockTime ?? (b.timestamp ? new Date(b.timestamp).getTime() / 1000 : 0);
        comp = timeA - timeB;
      } else if (sortField === "delta") {
        comp = a.solChange - b.solChange;
      } else if (sortField === "fee") {
        comp = (a.feeSol ?? -1) - (b.feeSol ?? -1);
      }
      return sortOrder === "asc" ? comp : -comp;
    });

    return list;
  }, [filteredStats.txs, filterType, sortField, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(displayedTransactions.length / PAGE_SIZE));
  const paginatedTransactions = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return displayedTransactions.slice(start, start + PAGE_SIZE);
  }, [displayedTransactions, currentPage]);

  const handleSortToggle = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortOrder("desc");
    }
  };

  const exportCsv = () => {
    if (!data) return;
    const headers = [
      "Signature",
      "BlockTime",
      "Status",
      `NetFlow_${currencySymbol}`,
      `Fee_${currencySymbol}`,
    ];
    const rows = displayedTransactions.map((tx) => [
      tx.signature,
      tx.timestamp || tx.blockTime || "",
      tx.status,
      tx.solChange,
      tx.feeSol ?? "N/A",
    ]);
    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `ChainScope_${chain}_${data.address.slice(0, 8)}_transactions.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const personaInfo = data ? getPersonaBadge(data.personaTag) : null;
  const PersonaIcon = personaInfo?.icon;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#f6f9f6] text-[#101912] selection:bg-[#b2c8cd]/40 selection:text-[#101912]">
      {!hideSidebar && <Sidebar currentModule={chain} />}

      <div className="flex-1 flex flex-col min-w-0">
        {toastMessage && (
          <div className="fixed bottom-6 right-6 z-50 flex items-center space-x-2.5 px-4 py-3 rounded-2xl bg-[#ffffff] border border-[#6b9e75] text-[#101912] shadow-xl text-xs font-semibold">
            <div className="w-5 h-5 rounded-full bg-[#6b9e75]/15 flex items-center justify-center shrink-0">
              <Check className="w-3.5 h-3.5 text-[#6b9e75]" />
            </div>
            <span>{toastMessage}</span>
          </div>
        )}

        <header className="border-b border-[#b2c8cd] bg-[#ffffff]/90 backdrop-blur-md sticky top-0 z-30 px-4 sm:px-8 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="p-2 rounded-xl flex items-center justify-center shrink-0 bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30">
              {isSolana ? <Activity className="w-4 h-4" /> : <Layers className="w-4 h-4" />}
            </div>
            <div className="flex items-center space-x-2 text-xs sm:text-sm min-w-0">
              <span className="text-[#8aa2b2] shrink-0">Modules</span>
              <span className="text-[#b2c8cd] shrink-0">/</span>
              <span className="font-bold text-[#101912] truncate">
                Wallet Performance Profiler
              </span>
            </div>
          </div>

          <div className="flex items-center bg-[#f6f9f6] border border-[#b2c8cd] rounded-xl p-1 gap-1 shrink-0">
            {onChainChange ? (
              <>
                <button
                  type="button"
                  onClick={() => onChainChange("solana")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    isSolana
                      ? "bg-[#6b9e75] text-[#ffffff] shadow-xs"
                      : "text-[#101912] hover:bg-[#b2c8cd]/20"
                  }`}
                >
                  Solana Mainnet
                </button>
                <button
                  type="button"
                  onClick={() => onChainChange("ethereum")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    !isSolana
                      ? "bg-[#6b9e75] text-[#ffffff] shadow-xs"
                      : "text-[#101912] hover:bg-[#b2c8cd]/20"
                  }`}
                >
                  Ethereum Mainnet
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/solana"
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    isSolana
                      ? "bg-[#6b9e75] text-[#ffffff] shadow-xs"
                      : "text-[#101912] hover:bg-[#b2c8cd]/20"
                  }`}
                >
                  Solana Mainnet
                </Link>
                <Link
                  href="/ethereum"
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    !isSolana
                      ? "bg-[#6b9e75] text-[#ffffff] shadow-xs"
                      : "text-[#101912] hover:bg-[#b2c8cd]/20"
                  }`}
                >
                  Ethereum Mainnet
                </Link>
              </>
            )}
          </div>

          <div className="hidden sm:flex items-center space-x-2 px-3 py-1 rounded-full text-xs font-medium border border-[#6b9e75]/30 bg-[#6b9e75]/10 text-[#6b9e75] shrink-0 font-mono">
            <span className="w-2 h-2 rounded-full bg-[#6b9e75]" />
            <span>Mainnet JSON-RPC</span>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
          {/* Hero & Search */}
          <section className="text-center max-w-3xl mx-auto space-y-4">
            <div className="inline-flex items-center space-x-2 px-3.5 py-1 rounded-full text-xs font-medium border bg-[#6b9e75]/10 border-[#6b9e75]/30 text-[#6b9e75]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>ChainScope {isSolana ? "Solana" : "Ethereum"} On-Chain Intelligence</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-[#101912]">
              {isSolana ? "Solana" : "Ethereum"} Wallet Performance Profiler
            </h1>

            <p className="text-sm sm:text-base text-[#8aa2b2] font-normal leading-relaxed max-w-2xl mx-auto">
              Inspect any {isSolana ? "Solana" : "Ethereum"} wallet using live Alchemy JSON-RPC
              data to compute {currencySymbol} net flows, provable FIFO realized PnL, holding
              durations, and token deltas.
            </p>

            <form id="wallet-search-form" onSubmit={handleSubmit} className="pt-2">
              <div className="relative flex items-center bg-[#ffffff] border border-[#b2c8cd] shadow-xs rounded-2xl p-2 focus-within:border-[#6b9e75] transition-all">
                <div className="pl-2 pointer-events-none text-[#8aa2b2]">
                  <Search className="w-5 h-5 text-[#8aa2b2]" />
                </div>
                <input
                  id="wallet-address-input"
                  type="text"
                  placeholder={
                    isSolana
                      ? "Enter Solana wallet address (e.g. 5Q544fKr...)"
                      : "Enter Ethereum wallet address (e.g. 0xd8dA6B...)"
                  }
                  value={addressInput}
                  onChange={(e) => setAddressInput(e.target.value)}
                  className="w-full bg-transparent px-3 py-2 text-sm sm:text-base placeholder-[#8aa2b2] text-[#101912] focus:outline-none font-mono"
                  disabled={loading}
                />
                <Magnetic intensity={0.15}>
                  <button
                    id="analyze-btn"
                    type="submit"
                    disabled={loading || !addressInput.trim()}
                    className="inline-flex items-center justify-center space-x-2 px-5 py-2.5 rounded-xl text-[#ffffff] font-semibold text-sm transition-all bg-[#6b9e75] hover:bg-[#6b9e75]/90 disabled:opacity-50 disabled:cursor-not-allowed shadow-xs whitespace-nowrap cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin text-[#ffffff]" />
                        <span>Analyzing...</span>
                      </>
                    ) : (
                      <span>Analyze {isSolana ? "Solana" : "Ethereum"}</span>
                    )}
                  </button>
                </Magnetic>
              </div>
            </form>

            <div className="pt-1 flex flex-wrap items-center justify-center gap-2 text-xs">
              <span className="text-[#8aa2b2] font-medium mr-1">Quick Select:</span>
              {sampleWallets.map((sample) => (
                <button
                  key={sample.address}
                  type="button"
                  onClick={() => {
                    setAddressInput(sample.address);
                    void handleAnalyze(sample.address);
                  }}
                  className="bg-[#ffffff] hover:bg-[#b2c8cd]/20 text-[#101912] border border-[#b2c8cd] rounded-lg px-3 py-1.5 text-xs font-mono transition-all shadow-xs flex items-center space-x-1.5 cursor-pointer"
                >
                  <span className="text-[#6b9e75] font-medium">{sample.label}</span>
                  <span className="text-[#8aa2b2] font-mono text-[11px]">
                    ({truncate(sample.address, 3, 3)})
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* Fail-Loud Error Banner with Retry */}
          {error && (
            <div
              role="alert"
              className="max-w-2xl mx-auto p-4 rounded-2xl bg-[#fee2e2] border border-[#ef4444] text-[#991b1b] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm"
            >
              <div className="flex items-start space-x-3">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">On-Chain RPC Analysis Failed</p>
                  <p className="text-xs mt-0.5">{error}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleAnalyze(addressInput)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#991b1b] text-[#ffffff] text-xs font-bold hover:opacity-90 cursor-pointer self-start sm:self-auto"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            </div>
          )}

          {/* Skeleton Loading State */}
          {loading && (
            <div className="space-y-6">
              <div className="h-20 rounded-2xl bg-[#ffffff] border border-[#b2c8cd] animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[...Array(4)].map((_, i) => (
                  <div
                    key={i}
                    className="h-32 rounded-2xl bg-[#ffffff] border border-[#b2c8cd] animate-pulse"
                  />
                ))}
              </div>
              <div className="h-64 rounded-2xl bg-[#ffffff] border border-[#b2c8cd] animate-pulse" />
            </div>
          )}

          {/* Loaded Profile View */}
          {data && !loading && (
            <div className="space-y-8">
              {/* Optional Spot Price Warning */}
              {data.priceWarning && (
                <div
                  role="status"
                  className="p-3.5 rounded-2xl bg-[#fef3c7] border border-[#f59e0b] text-[#92400e] flex items-center gap-2.5 text-xs font-medium"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{data.priceWarning}</span>
                </div>
              )}

              {/* Wallet Header Bar */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-3xl bg-[#ffffff] border border-[#b2c8cd] shadow-xs">
                <div className="space-y-1">
                  <div className="flex items-center space-x-2 text-xs text-[#8aa2b2] font-medium flex-wrap">
                    <span>Analyzed {isSolana ? "Solana" : "Ethereum"} Wallet</span>
                    <span>•</span>
                    <span>{data.totalTransactions} transactions ingested</span>
                    {data.nativeBalance !== null && data.nativeBalance !== undefined && (
                      <>
                        <span>•</span>
                        <span className="font-mono text-[#101912]">
                          Balance: {data.nativeBalance.toFixed(4)} {currencySymbol}
                          {data.unrealizedEstimateUsd !== null &&
                          data.unrealizedEstimateUsd !== undefined
                            ? ` ($${data.unrealizedEstimateUsd.toLocaleString()})`
                            : " (USD N/A)"}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="flex items-center space-x-3">
                    <span className="font-mono text-lg sm:text-xl font-bold text-[#101912] tracking-tight break-all">
                      <TextScramble key={data.address} trigger={true} duration={0.8} speed={0.03} as="span">
                        {data.address}
                      </TextScramble>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(data.address, true)}
                      className="p-1.5 rounded-lg bg-[#f6f9f6] hover:bg-[#b2c8cd]/20 border border-[#b2c8cd] text-[#101912] transition-colors cursor-pointer"
                      title="Copy Address"
                    >
                      {copiedAddress ? (
                        <Check className="w-4 h-4 text-[#6b9e75]" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                    <a
                      href={
                        isSolana
                          ? `https://solscan.io/account/${data.address}`
                          : `https://etherscan.io/address/${data.address}`
                      }
                      target="_blank"
                      rel="noreferrer"
                      className="p-1.5 rounded-lg bg-[#f6f9f6] hover:bg-[#b2c8cd]/20 border border-[#b2c8cd] text-[#101912] transition-colors"
                      title={`Open on ${explorerName}`}
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                </div>

                {personaInfo && PersonaIcon && (
                  <div className="flex items-center space-x-3 self-start md:self-auto">
                    <div
                      className={`px-4 py-2.5 rounded-2xl flex items-center space-x-2.5 text-xs font-semibold ${personaInfo.badgeStyle}`}
                    >
                      <PersonaIcon className="w-4 h-4" />
                      <span>{personaInfo.label}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Timeframe Filter Bar */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3 rounded-2xl bg-[#ffffff] border border-[#b2c8cd]">
                <div className="flex items-center space-x-2 text-xs font-semibold text-[#8aa2b2]">
                  <Filter className="w-3.5 h-3.5" />
                  <span>Timeframe Filter:</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {TIME_FRAME_OPTIONS.map((tf) => (
                    <button
                      type="button"
                      key={tf.key}
                      onClick={() => setTimeFrame(tf.key)}
                      className={`px-3 py-1 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                        timeFrame === tf.key
                          ? "bg-[#6b9e75] text-[#ffffff] shadow-xs"
                          : "text-[#101912] hover:bg-[#b2c8cd]/20"
                      }`}
                    >
                      {tf.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Key Metrics Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* Metric 1: Provable Realized PnL + Net Flow */}
                <div className="p-5 rounded-2xl bg-[#ffffff] border border-[#b2c8cd] space-y-2 shadow-xs relative overflow-hidden">
                  <Spotlight
                    className="from-[#6b9e75]/15 via-[#b2c8cd]/10 to-transparent"
                    size={240}
                  />
                  <div className="flex items-center justify-between text-xs text-[#8aa2b2] font-medium">
                    <span>Realized PnL ({currencySymbol})</span>
                    {filteredStats.netFlow >= 0 ? (
                      <TrendingUp className="w-4 h-4 text-[#6b9e75]" />
                    ) : (
                      <TrendingDown className="w-4 h-4 text-[#8aa2b2]" />
                    )}
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold font-mono tracking-tight text-[#101912] flex items-center">
                    {filteredStats.realizedPnl === null ? (
                      <span className="text-[#8aa2b2]">N/A</span>
                    ) : (
                      <span
                        className={`flex items-center ${
                          filteredStats.realizedPnl >= 0 ? "text-[#6b9e75]" : "text-[#8aa2b2]"
                        }`}
                      >
                        <span>
                          {filteredStats.realizedPnl >= 0 ? "+" : "-"}
                          {currencySymbol}{" "}
                        </span>
                        <AnimatedNumber
                          value={Math.abs(Number(filteredStats.realizedPnl.toFixed(2)))}
                        />
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#8aa2b2] font-mono">
                    Net Flow: {filteredStats.netFlow >= 0 ? "+" : ""}
                    {filteredStats.netFlow.toFixed(4)} {currencySymbol} (
                    {filteredStats.txs.length} txs)
                  </div>
                </div>

                {/* Metric 2: Win Rate */}
                <div className="p-5 rounded-2xl bg-[#ffffff] border border-[#b2c8cd] space-y-2 shadow-xs relative overflow-hidden">
                  <Spotlight
                    className="from-[#6b9e75]/15 via-[#b2c8cd]/10 to-transparent"
                    size={240}
                  />
                  <div className="flex items-center justify-between text-xs text-[#8aa2b2] font-medium">
                    <span>Win Rate</span>
                    <Gauge className="w-4 h-4 text-[#6b9e75]" />
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold font-mono tracking-tight text-[#101912] flex items-center">
                    {filteredStats.winRate === null ? (
                      <span className="text-[#8aa2b2]">N/A</span>
                    ) : (
                      <>
                        <SlidingNumber value={Math.round(filteredStats.winRate)} />
                        <span>%</span>
                      </>
                    )}
                  </div>
                  <div className="text-[11px] text-[#8aa2b2] flex items-center space-x-1.5">
                    <span className="text-[#6b9e75]">
                      {filteredStats.winsCount} Inflow
                    </span>
                    <span>/</span>
                    <span className="text-[#8aa2b2]">
                      {filteredStats.lossesCount} Outflow
                    </span>
                  </div>
                </div>

                {/* Metric 3: Consistency Score */}
                <div className="p-5 rounded-2xl bg-[#ffffff] border border-[#b2c8cd] space-y-2 shadow-xs relative overflow-hidden">
                  <Spotlight
                    className="from-[#6b9e75]/15 via-[#b2c8cd]/10 to-transparent"
                    size={240}
                  />
                  <div className="flex items-center justify-between text-xs text-[#8aa2b2] font-medium">
                    <span>Consistency Score</span>
                    <button
                      type="button"
                      onClick={() => setShowModal(true)}
                      className="text-[#6b9e75] hover:underline text-xs font-semibold cursor-pointer flex items-center gap-1"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Info</span>
                    </button>
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold font-mono tracking-tight text-[#101912] flex items-baseline">
                    {filteredStats.consistencyScore === null ? (
                      <span className="text-[#8aa2b2]">N/A</span>
                    ) : (
                      <>
                        <SlidingNumber value={filteredStats.consistencyScore} />
                        <span className="text-sm text-[#8aa2b2] font-normal">/100</span>
                      </>
                    )}
                  </div>
                  <div className="text-[11px] text-[#8aa2b2]">
                    {filteredStats.consistencyScore === null
                      ? "Insufficient closed trades"
                      : "Execution discipline index"}
                  </div>
                </div>

                {/* Metric 4: Trade Velocity & Holding Duration */}
                <div className="p-5 rounded-2xl bg-[#ffffff] border border-[#b2c8cd] space-y-2 shadow-xs relative overflow-hidden">
                  <Spotlight
                    className="from-[#6b9e75]/15 via-[#b2c8cd]/10 to-transparent"
                    size={240}
                  />
                  <div className="flex items-center justify-between text-xs text-[#8aa2b2] font-medium">
                    <span>Trade Velocity</span>
                    <Timer className="w-4 h-4 text-[#8aa2b2]" />
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold font-mono tracking-tight text-[#101912]">
                    {filteredStats.tradeFrequencyPerDay === null ? (
                      <span className="text-[#8aa2b2]">N/A</span>
                    ) : (
                      <>
                        {filteredStats.tradeFrequencyPerDay}
                        <span className="text-xs text-[#8aa2b2] font-normal ml-1">
                          tx/day
                        </span>
                      </>
                    )}
                  </div>
                  <div className="text-[11px] text-[#8aa2b2]">
                    Avg Holding:{" "}
                    {filteredStats.avgHoldingDurationHours !== null
                      ? `${filteredStats.avgHoldingDurationHours}h`
                      : "N/A"}
                  </div>
                </div>
              </div>

              {/* Per-Token Deltas Breakdown */}
              {filteredStats.tokenPnl.length > 0 && (
                <div className="rounded-3xl bg-[#ffffff] border border-[#b2c8cd] shadow-xs p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="font-bold text-base text-[#101912]">
                        Observed Token Position Deltas
                      </h2>
                      <p className="text-xs text-[#8aa2b2]">
                        Derived from on-chain {isSolana ? "SPL token balances" : "ERC-20 transfers"} (FIFO PnL shown only where {currencySymbol} cost basis is proven)
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {filteredStats.tokenPnl.slice(0, 9).map((tp) => (
                      <div
                        key={tp.mint}
                        className="p-3.5 rounded-2xl bg-[#f6f9f6] border border-[#b2c8cd] space-y-1 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#101912]">{tp.symbol}</span>
                          <span className="text-[11px] text-[#8aa2b2] font-mono">
                            {tp.tradeCount} leg{tp.tradeCount === 1 ? "" : "s"}
                          </span>
                        </div>
                        <div className="font-mono text-[#6b9e75] font-semibold">
                          Net Delta: {tp.netDelta > 0 ? "+" : ""}
                          {formatTokenAmount(tp.netDelta)} {tp.symbol}
                        </div>
                        <div className="text-[11px] text-[#8aa2b2] font-mono">
                          Realized PnL:{" "}
                          {tp.estimatedPnlSol !== null
                            ? `${tp.estimatedPnlSol >= 0 ? "+" : ""}${tp.estimatedPnlSol.toFixed(4)} ${currencySymbol}`
                            : "N/A"}
                          {" · "}Hold:{" "}
                          {tp.avgHoldingHours !== null && tp.avgHoldingHours !== undefined
                            ? `${tp.avgHoldingHours}h`
                            : "N/A"}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Transactions Table Section */}
              <div className="rounded-3xl bg-[#ffffff] border border-[#b2c8cd] shadow-xs space-y-4 p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#b2c8cd]">
                  <div className="space-y-1">
                    <h2 className="font-bold text-lg text-[#101912]">
                      Recent Verified Transactions
                    </h2>
                    <p className="text-xs text-[#8aa2b2]">
                      Parsed on-chain {currencySymbol} &amp; token balance deltas via Alchemy Mainnet JSON-RPC
                    </p>
                  </div>

                  <div className="flex items-center space-x-2">
                    <div className="flex items-center bg-[#f6f9f6] p-1 rounded-xl border border-[#b2c8cd] text-xs">
                      {(["all", "wins", "losses"] as const).map((ft) => (
                        <button
                          key={ft}
                          type="button"
                          onClick={() => {
                            setFilterType(ft);
                            setCurrentPage(1);
                          }}
                          className={`px-2.5 py-1 rounded-lg font-semibold capitalize transition-all cursor-pointer ${
                            filterType === ft
                              ? ft === "losses"
                                ? "bg-[#8aa2b2] text-[#ffffff]"
                                : "bg-[#6b9e75] text-[#ffffff]"
                              : "text-[#101912] hover:bg-[#b2c8cd]/20"
                          }`}
                        >
                          {ft === "wins" ? "Inflows" : ft === "losses" ? "Outflows" : "All"}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={exportCsv}
                      className="px-3 py-1.5 rounded-xl bg-[#f6f9f6] hover:bg-[#b2c8cd]/20 border border-[#b2c8cd] text-[#101912] text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>CSV</span>
                    </button>
                  </div>
                </div>

                {displayedTransactions.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[#8aa2b2]">
                    No on-chain transactions found matching the selected filter for this wallet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#b2c8cd] text-[#8aa2b2] font-semibold uppercase tracking-wider text-[11px]">
                          <th className="py-3 px-3">Transaction / Hash</th>
                          <th
                            className="py-3 px-3 cursor-pointer hover:text-[#101912]"
                            onClick={() => handleSortToggle("date")}
                          >
                            <div className="flex items-center space-x-1">
                              <span>Time</span>
                              <ArrowUpDown className="w-3 h-3" />
                            </div>
                          </th>
                          <th className="py-3 px-3">Status</th>
                          <th
                            className="py-3 px-3 text-right cursor-pointer hover:text-[#101912]"
                            onClick={() => handleSortToggle("delta")}
                          >
                            <div className="flex items-center justify-end space-x-1">
                              <span>Net Flow ({currencySymbol})</span>
                              <ArrowUpDown className="w-3 h-3" />
                            </div>
                          </th>
                          <th
                            className="py-3 px-3 text-right cursor-pointer hover:text-[#101912]"
                            onClick={() => handleSortToggle("fee")}
                          >
                            <div className="flex items-center justify-end space-x-1">
                              <span>Fee ({currencySymbol})</span>
                              <ArrowUpDown className="w-3 h-3" />
                            </div>
                          </th>
                          <th className="py-3 px-3 text-right">Explorer</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#b2c8cd]/40 font-mono">
                        {paginatedTransactions.map((tx, idx) => (
                          <tr
                            key={`${tx.signature}-${tx.slot ?? "tx"}-${idx}`}
                            className="hover:bg-[#f6f9f6] transition-colors"
                          >
                            <td className="py-3.5 px-3">
                              <div className="flex items-center space-x-2">
                                <span className="font-semibold text-[#101912]">
                                  {truncate(tx.signature, 6, 6)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleCopy(tx.signature)}
                                  className="text-[#8aa2b2] hover:text-[#101912] transition-colors cursor-pointer"
                                >
                                  {copiedSig === tx.signature ? (
                                    <Check className="w-3.5 h-3.5 text-[#6b9e75]" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                              {tx.tokenChanges && tx.tokenChanges.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1 font-sans">
                                  {tx.tokenChanges.map((tc, idx2) => (
                                    <span
                                      key={idx2}
                                      className="px-1.5 py-0.5 rounded-md bg-[#f6f9f6] border border-[#b2c8cd] text-[10px] text-[#101912] font-mono"
                                    >
                                      {tc.delta > 0 ? "+" : ""}
                                      {formatTokenAmount(tc.delta)} {tc.symbol}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-3 font-sans text-[#8aa2b2]" suppressHydrationWarning>
                              {formatRelativeTime(tx.timestamp, tx.blockTime, clientNowMs)}
                            </td>
                            <td className="py-3.5 px-3">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold font-sans ${
                                  tx.status === "success"
                                    ? "bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30"
                                    : "bg-[#8aa2b2]/20 text-[#101912] border border-[#8aa2b2]/40"
                                }`}
                              >
                                {tx.status}
                              </span>
                            </td>
                            <td className="py-3.5 px-3 text-right">
                              <span
                                className={`font-bold ${
                                  tx.solChange > 0
                                    ? "text-[#6b9e75]"
                                    : tx.solChange < 0
                                    ? "text-[#8aa2b2]"
                                    : "text-[#101912]"
                                }`}
                              >
                                {formatCrypto(tx.solChange, currencySymbol)}
                              </span>
                            </td>
                            <td className="py-3.5 px-3 text-right text-[#8aa2b2]">
                              {tx.feeSol !== null
                                ? `${tx.feeSol.toFixed(6)} ${currencySymbol}`
                                : "N/A"}
                            </td>
                            <td className="py-3.5 px-3 text-right">
                              <a
                                href={
                                  isSolana
                                    ? `https://solscan.io/tx/${tx.signature}`
                                    : `https://etherscan.io/tx/${tx.signature}`
                                }
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center text-[#6b9e75] hover:underline"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="flex items-center justify-between pt-3 border-t border-[#b2c8cd] text-xs text-[#8aa2b2]">
                  <div>
                    Page {currentPage} of {totalPages} ({displayedTransactions.length} items)
                  </div>
                  <div className="flex space-x-2">
                    <button
                      type="button"
                      disabled={currentPage <= 1}
                      onClick={() => setCurrentPage(currentPage - 1)}
                      className="px-3 py-1.5 rounded-lg bg-[#f6f9f6] border border-[#b2c8cd] text-[#101912] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#b2c8cd]/20 transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={currentPage >= totalPages}
                      onClick={() => setCurrentPage(currentPage + 1)}
                      className="px-3 py-1.5 rounded-lg bg-[#f6f9f6] border border-[#b2c8cd] text-[#101912] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#b2c8cd]/20 transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          <TokenVolumeLeaderboard />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4">
            <div className="bg-[#ffffff] border border-[#b2c8cd] rounded-2xl p-6 shadow-xs space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#6b9e75]/15 text-[#6b9e75] flex items-center justify-center border border-[#6b9e75]/30">
                <Zap className="w-5 h-5" />
              </div>
              <h3 className="font-bold text-[#101912] text-base">Real-Time Ingestion</h3>
              <p className="text-xs text-[#8aa2b2] leading-relaxed">
                Direct RPC connection to Alchemy {isSolana ? "Solana" : "Ethereum"} Mainnet
                nodes for balance delta computation.
              </p>
            </div>

            <div className="bg-[#ffffff] border border-[#b2c8cd] rounded-2xl p-6 shadow-xs space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#6b9e75]/15 text-[#6b9e75] flex items-center justify-center border border-[#6b9e75]/30">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="font-bold text-[#101912] text-base">FIFO Cost Basis</h3>
              <p className="text-xs text-[#8aa2b2] leading-relaxed">
                Reports realized PnL and holding durations only when matching buy and sell
                legs are proven on-chain; displays N/A otherwise.
              </p>
            </div>

            <a
              href={explorerUrl}
              target="_blank"
              rel="noreferrer"
              className="block bg-[#ffffff] border border-[#b2c8cd] rounded-2xl p-6 shadow-xs hover:border-[#6b9e75] transition-all space-y-3 cursor-pointer group"
            >
              <div className="w-10 h-10 rounded-xl bg-[#6b9e75]/15 text-[#6b9e75] flex items-center justify-center border border-[#6b9e75]/30">
                <ExternalLink className="w-5 h-5" />
              </div>
              <h3 className="font-bold text-[#101912] text-base group-hover:text-[#6b9e75] transition-colors">
                {explorerName} On-Chain Proof
              </h3>
              <p className="text-xs text-[#8aa2b2] leading-relaxed">
                One-click deep links to {explorerName} for every signature and address,
                enabling instant verification.
              </p>
              <span className="text-[11px] text-[#6b9e75] font-semibold inline-flex items-center gap-1 pt-1">
                Open {explorerName} Explorer ↗
              </span>
            </a>
          </div>

          {showModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#101912]/50 backdrop-blur-xs p-4">
              <div className="bg-[#ffffff] border border-[#b2c8cd] rounded-3xl max-w-lg w-full p-6 shadow-xl space-y-4">
                <div className="flex items-center justify-between border-b border-[#b2c8cd] pb-3">
                  <div className="flex items-center space-x-2">
                    <ShieldCheck className="w-5 h-5 text-[#6b9e75]" />
                    <h3 className="font-bold text-[#101912] text-base">
                      Consistency &amp; Persona Scoring
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="text-[#8aa2b2] hover:text-[#101912] text-lg font-bold p-1 rounded-lg cursor-pointer"
                  >
                    &times;
                  </button>
                </div>

                <div className="text-xs text-[#101912] space-y-3 leading-relaxed">
                  <p className="text-[#8aa2b2]">
                    The <strong>Consistency Score (0-100)</strong> is calculated only when
                    at least 2 closed trades with provable cost basis are observed; otherwise it
                    displays <strong>N/A</strong>.
                  </p>
                  <div className="bg-[#f6f9f6] p-3 rounded-xl border border-[#b2c8cd] space-y-1.5 text-[#101912]">
                    <div className="font-semibold text-[#101912]">Persona Categories:</div>
                    <div>• <strong>Consistent Scalper:</strong> Win rate &ge; 65% across 5+ closed trades</div>
                    <div>• <strong>Windfall Winner:</strong> &gt;65% of profits come from 1 outlier trade</div>
                    <div>• <strong>DEX Arbitrage / Bot:</strong> High frequency (&ge;50 tx/day)</div>
                    <div>• <strong>Degen Trader:</strong> Sub-40% win rate on closed trades</div>
                  </div>
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2 bg-[#6b9e75] text-[#ffffff] rounded-xl text-xs font-semibold hover:bg-[#6b9e75]/90 transition-colors cursor-pointer"
                  >
                    Close Explainer
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>

        <footer className="border-t border-[#b2c8cd] bg-[#ffffff] py-6 text-center text-xs text-[#8aa2b2]">
          <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
            <span>
              ChainScope OS • Intelligent Blockchain Trading and Wallet Analytics Platform
            </span>
            <span>Wallet Profiler: Alchemy JSON-RPC · Leaderboard: DexScreener</span>
          </div>
        </footer>
      </div>
    </div>
  );
}

export default WalletProfiler;
