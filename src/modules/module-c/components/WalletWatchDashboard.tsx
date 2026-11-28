"use client";

import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  Activity,
  Bell,
  BellOff,
  Download,
  Check,
  ExternalLink,
  Plus,
  Trash2,
  TrendingUp,
  Layers,
  ArrowUpRight,
  RefreshCw,
  AlertTriangle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useChainScope } from "@/utils/store";
import { Sidebar } from "@/components/shared/Sidebar";
import { MetricBreakdownModal, MetricType } from "./MetricBreakdownModal";
import { UnreadSignalsPanel } from "./UnreadSignalsPanel";
import { motion } from "motion/react";
import { AnimatedNumber } from "@/components/motion-primitives/animated-number";
import { Spotlight } from "@/components/motion-primitives/spotlight";
import { BorderTrail } from "@/components/motion-primitives/border-trail";
import { SlidingNumber } from "@/components/motion-primitives/sliding-number";
import type {
  WatchedEntity,
  WhaleSignal,
  CandleDataPoint,
} from "@/types";
import {
  formatUsd,
  truncate,
  formatRelativeTime,
  playChime,
  isValidEthereumAddress,
  isValidSolanaAddress,
  SAMPLE_WALLETS_ETH,
  SAMPLE_WALLETS_SOL,
} from "@/lib";

interface WalletWatchDashboardProps {
  hideSidebar?: boolean;
}

type ChartAsset = "BTC" | "ETH" | "SOL";

interface HistoryApiResponse {
  symbol: string;
  pair: string;
  source: string;
  cached: boolean;
  latestPrice: number;
  change24h: number;
  minPrice: number;
  maxPrice: number;
  volume24hQuote?: number;
  candles?: Array<{
    timestamp: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
    quoteVolume: number;
  }>;
  message?: string;
}

interface SyncApiResponse {
  ok: boolean;
  partialFailure?: boolean;
  walletsSynced?: number;
  newAlertsCount?: number;
  errors?: Array<{ address: string; chain: string; statusCode: number; error: string }>;
  warnings?: string[];
  error?: string;
  syncedAt?: string;
}

const CHART_ASSETS: ChartAsset[] = ["BTC", "ETH", "SOL"];
const AUTO_SYNC_INTERVAL_MS = 60_000;

export function WalletWatchDashboard({ hideSidebar = false }: WalletWatchDashboardProps = {}) {
  const router = useRouter();
  const {
    setSelectedWalletAddress,
    setAutoAnalyze,
    setActiveChain,
    chimeEnabled,
    toggleChime,
    setUnreadSignalsCount,
  } = useChainScope();

  const handleProfileWallet = useCallback(
    (targetAddress: string) => {
      const isEth = targetAddress.startsWith("0x");
      setSelectedWalletAddress(targetAddress);
      setAutoAnalyze(true);
      setActiveChain(isEth ? "ethereum" : "solana");
      router.push(`/profiler?address=${encodeURIComponent(targetAddress)}`);
    },
    [router, setSelectedWalletAddress, setAutoAnalyze, setActiveChain]
  );

  // Market chart state backed by /api/token/history (Binance 1h klines)
  const [activeAsset, setActiveAsset] = useState<ChartAsset>("SOL");
  const [chartLoading, setChartLoading] = useState<boolean>(true);
  const [chartError, setChartError] = useState<string | null>(null);
  const [historyMeta, setHistoryMeta] = useState<{
    pair: string;
    source: string;
    latestPrice: number;
    change24h: number;
    minPrice: number;
    maxPrice: number;
    volume24hQuote: number;
  } | null>(null);
  const [candleData, setCandleData] = useState<CandleDataPoint[]>([]);

  // SQLite-backed wallets & alerts state
  const [entities, setEntities] = useState<WatchedEntity[]>([]);
  const [signals, setSignals] = useState<WhaleSignal[]>([]);
  const [walletsLoading, setWalletsLoading] = useState<boolean>(true);
  const [walletsError, setWalletsError] = useState<string | null>(null);
  const [signalsLoading, setSignalsLoading] = useState<boolean>(true);
  const [signalsError, setSignalsError] = useState<string | null>(null);

  // Filters & Modals
  const [unreadOnly, setUnreadOnly] = useState<boolean>(false);
  const [walletFilter, setWalletFilter] = useState<string>("ALL");
  const [activeMetricModal, setActiveMetricModal] = useState<MetricType | null>(null);
  const [isSignalsOpen, setIsSignalsOpen] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(0);

  // On-chain sync state (auto-sync defaults OFF per quota protection policy)
  const [syncing, setSyncing] = useState<boolean>(false);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Form state for adding Ethereum or Solana wallets
  const [formChain, setFormChain] = useState<"auto" | "ethereum" | "solana">("auto");
  const [formAddress, setFormAddress] = useState<string>("");
  const [formLabel, setFormLabel] = useState<string>("");
  const [formThreshold, setFormThreshold] = useState<number>(0);
  const [formTokenFilter, setFormTokenFilter] = useState<string>("");
  const [formSubmitting, setFormSubmitting] = useState<boolean>(false);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoveredCandle, setHoveredCandle] = useState<CandleDataPoint | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      setNowMs(Date.now());
    }, 30_000);
    return () => clearInterval(interval);
  }, []);

  const loadWallets = useCallback(async () => {
    setWalletsLoading(true);
    setWalletsError(null);
    try {
      const res = await fetch("/api/wallets", { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as
        | { ok?: boolean; entities?: WatchedEntity[]; message?: string }
        | null;
      if (!res.ok || !json?.ok) {
        throw new Error(json?.message ?? `Wallets API HTTP ${res.status}`);
      }
      setEntities(Array.isArray(json.entities) ? json.entities : []);
    } catch (err) {
      setWalletsError(err instanceof Error ? err.message : "Failed to load SQLite watchlist");
    } finally {
      setWalletsLoading(false);
    }
  }, []);

  const loadTransfers = useCallback(async () => {
    setSignalsLoading(true);
    setSignalsError(null);
    try {
      const res = await fetch("/api/transfers?limit=200", { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as
        | { ok?: boolean; signals?: WhaleSignal[]; unreadCount?: number; message?: string }
        | null;
      if (!res.ok || !json?.ok || !Array.isArray(json.signals)) {
        throw new Error(json?.message ?? `Alerts API HTTP ${res.status}`);
      }
      setSignals(json.signals);
      const unread = json.unreadCount ?? json.signals.filter((s) => !s.isRead).length;
      setUnreadSignalsCount(unread);
    } catch (err) {
      setSignalsError(err instanceof Error ? err.message : "Failed to load SQLite alerts");
    } finally {
      setSignalsLoading(false);
    }
  }, [setUnreadSignalsCount]);

  const loadCandles = useCallback(async (symbol: ChartAsset) => {
    setChartLoading(true);
    setChartError(null);
    try {
      const res = await fetch(`/api/token/history?symbol=${symbol}`, { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as HistoryApiResponse | null;
      if (!res.ok || !json || !Array.isArray(json.candles) || json.candles.length === 0) {
        throw new Error(json?.message ?? `Binance history API returned HTTP ${res.status}`);
      }

      const k = 2 / (28 + 1);
      let ema = json.candles[0]!.close;
      const decimals = json.latestPrice >= 1000 ? 2 : 2;
      const points: CandleDataPoint[] = json.candles.map((c) => {
        ema = c.close * k + ema * (1 - k);
        const d = new Date(c.timestamp);
        const time = `${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
        return {
          timestamp: c.timestamp,
          time,
          open: Number(c.open.toFixed(decimals)),
          high: Number(c.high.toFixed(decimals)),
          low: Number(c.low.toFixed(decimals)),
          close: Number(c.close.toFixed(decimals)),
          vol: Number(c.volume.toFixed(2)),
          quoteVolume: Number(c.quoteVolume.toFixed(2)),
          ema: Number(ema.toFixed(decimals)),
        };
      });

      setCandleData(points);
      setHistoryMeta({
        pair: json.pair,
        source: json.source,
        latestPrice: json.latestPrice,
        change24h: json.change24h,
        minPrice: json.minPrice,
        maxPrice: json.maxPrice,
        volume24hQuote: json.volume24hQuote ?? 0,
      });
    } catch (err) {
      setCandleData([]);
      setHistoryMeta(null);
      setChartError(err instanceof Error ? err.message : "Failed to fetch live Binance klines");
    } finally {
      setChartLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWallets();
    void loadTransfers();

    const handleExternalRefresh = () => {
      void loadWallets();
      void loadTransfers();
    };
    window.addEventListener("chainscope:watchlist-refresh", handleExternalRefresh);
    return () => {
      window.removeEventListener("chainscope:watchlist-refresh", handleExternalRefresh);
    };
  }, [loadWallets, loadTransfers]);

  useEffect(() => {
    void loadCandles(activeAsset);
  }, [activeAsset, loadCandles]);

  const handleSyncOnChain = useCallback(async () => {
    setSyncing(true);
    setSyncError(null);
    setSyncNotice(null);
    try {
      const res = await fetch("/api/watch/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
        cache: "no-store",
      });
      const json = (await res.json().catch(() => null)) as SyncApiResponse | null;
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error ?? `On-chain sync failed (HTTP ${res.status})`);
      }

      setLastSyncedAt(json.syncedAt ?? new Date().toISOString());
      if (json.partialFailure && json.errors && json.errors.length > 0) {
        setSyncError(
          `Partial sync failure: ${json.errors.map((e) => `${e.chain} (${truncate(e.address, 4, 4)}): ${e.error}`).join("; ")}`
        );
      }

      const newCount = json.newAlertsCount ?? 0;
      if (newCount > 0 && chimeEnabled) {
        playChime();
      }

      const warningNote =
        json.warnings && json.warnings.length > 0 ? ` · Note: ${json.warnings[0]}` : "";
      setSyncNotice(
        `Synced ${json.walletsSynced ?? 0} wallet(s); ${newCount} new alert(s) persisted to SQLite${warningNote}`
      );
      await loadTransfers();
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : "Failed to sync on-chain activity");
    } finally {
      setSyncing(false);
    }
  }, [chimeEnabled, loadTransfers]);

  // Optional 60s timed auto-sync (default OFF) pausing when tab is hidden
  useEffect(() => {
    if (!autoSyncEnabled) return;
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void handleSyncOnChain();
    }, AUTO_SYNC_INTERVAL_MS);
    return () => clearInterval(id);
  }, [autoSyncEnabled, handleSyncOnChain]);

  // KPI computations strictly from SQLite alert_events + watched_wallets
  const unreadCount = useMemo(
    () => signals.filter((s) => !s.isRead).length,
    [signals]
  );

  const totalMonitoredCapital = useMemo(() => {
    return signals.reduce((acc, s) => acc + (s.amountUsd ?? 0), 0);
  }, [signals]);

  const peakMovement = useMemo(() => {
    let peak: { amount: number | null; asset: string | null } = { amount: null, asset: null };
    for (const s of signals) {
      if (typeof s.amountUsd === "number" && (peak.amount === null || s.amountUsd > peak.amount)) {
        peak = { amount: s.amountUsd, asset: s.token };
      }
    }
    return peak;
  }, [signals]);

  const displayedSignals = useMemo(() => {
    return signals.filter((s) => {
      if (unreadOnly && s.isRead) return false;
      if (walletFilter !== "ALL" && s.address.toLowerCase() !== walletFilter.toLowerCase()) {
        return false;
      }
      return true;
    });
  }, [signals, unreadOnly, walletFilter]);

  // Order type & token volume breakdowns computed strictly from SQLite alerts
  const orderTypeBreakdown = useMemo(() => {
    const counts = new Map<string, { type: string; count: number; usd: number }>();
    let totalPriced = 0;
    for (const s of signals) {
      const label = s.eventType === "SWAP" ? "Swaps (DEX)" : "Transfers";
      const cur = counts.get(label) ?? { type: label, count: 0, usd: 0 };
      cur.count += 1;
      if (typeof s.amountUsd === "number") {
        cur.usd += s.amountUsd;
        totalPriced += s.amountUsd;
      }
      counts.set(label, cur);
    }
    const totalCount = signals.length || 1;
    return Array.from(counts.values()).map((row) => ({
      ...row,
      share:
        totalPriced > 0
          ? `${((row.usd / totalPriced) * 100).toFixed(1)}%`
          : `${((row.count / totalCount) * 100).toFixed(1)}%`,
    }));
  }, [signals]);

  const tokenVolumeLeaderboard = useMemo(() => {
    const byToken = new Map<string, { asset: string; count: number; usd: number }>();
    let totalPriced = 0;
    for (const s of signals) {
      const cur = byToken.get(s.token) ?? { asset: s.token, count: 0, usd: 0 };
      cur.count += 1;
      if (typeof s.amountUsd === "number") {
        cur.usd += s.amountUsd;
        totalPriced += s.amountUsd;
      }
      byToken.set(s.token, cur);
    }
    const totalCount = signals.length || 1;
    return Array.from(byToken.values())
      .sort((a, b) => b.usd - a.usd || b.count - a.count)
      .slice(0, 6)
      .map((row, idx) => ({
        rank: idx + 1,
        ...row,
        share:
          totalPriced > 0
            ? `${((row.usd / totalPriced) * 100).toFixed(1)}%`
            : `${((row.count / totalCount) * 100).toFixed(1)}%`,
      }));
  }, [signals]);

  const handleMarkAllRead = async () => {
    try {
      const res = await fetch("/api/transfers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAll: true, isRead: true }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await loadTransfers();
    } catch (err) {
      setSignalsError(err instanceof Error ? err.message : "Failed to mark all alerts read");
    }
  };

  const handleToggleRead = async (id: string) => {
    const current = signals.find((s) => s.id === id);
    if (!current) return;
    try {
      const res = await fetch("/api/transfers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, isRead: !current.isRead }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await loadTransfers();
    } catch (err) {
      setSignalsError(err instanceof Error ? err.message : "Failed to update alert read state");
    }
  };

  const buildExportUrl = (format: "csv" | "json") => {
    const params = new URLSearchParams({ type: "signals", format });
    if (unreadOnly) params.set("unreadOnly", "true");
    if (walletFilter !== "ALL") params.set("walletAddress", walletFilter);
    return `/api/export?${params.toString()}`;
  };

  const handleAddEntity = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const addr = formAddress.trim();
    const isEth = isValidEthereumAddress(addr);
    const isSol = isValidSolanaAddress(addr);

    if (!isEth && !isSol) {
      setFormError(
        "Enter a valid Ethereum (0x... 42-char hex) or Solana (32–44 char Base58) address."
      );
      return;
    }

    if (formChain === "ethereum" && !isEth) {
      setFormError("Selected chain is Ethereum, which requires a valid 0x EVM address.");
      return;
    }
    if (formChain === "solana" && !isSol) {
      setFormError("Selected chain is Solana, which requires a valid Base58 address.");
      return;
    }

    const resolvedChain: "ethereum" | "solana" =
      formChain === "auto" ? (isEth ? "ethereum" : "solana") : formChain;

    setFormSubmitting(true);
    try {
      const res = await fetch("/api/wallets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address: addr,
          chain: resolvedChain,
          label: formLabel.trim() || undefined,
          minUsd: formThreshold,
          tokenFilter: formTokenFilter.trim() || null,
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok?: boolean; wallet?: { label?: string }; message?: string }
        | null;
      if (!res.ok || !json?.ok) {
        throw new Error(json?.message ?? `Save failed (HTTP ${res.status})`);
      }

      setFormAddress("");
      setFormLabel("");
      setFormTokenFilter("");
      setFormSuccess(
        `Saved "${json.wallet?.label ?? "Wallet"}" (${resolvedChain.toUpperCase()}) to SQLite watchlist.`
      );
      await loadWallets();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save wallet");
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleRemoveEntity = async (address: string) => {
    setWalletsError(null);
    try {
      const res = await fetch(`/api/wallets?address=${encodeURIComponent(address)}`, {
        method: "DELETE",
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
      if (!res.ok || !json?.ok) {
        throw new Error(json?.message ?? `Delete failed (HTTP ${res.status})`);
      }
      if (walletFilter.toLowerCase() === address.toLowerCase()) {
        setWalletFilter("ALL");
      }
      await loadWallets();
    } catch (err) {
      setWalletsError(err instanceof Error ? err.message : "Failed to delete watched wallet");
    }
  };

  // Draw real Binance kline candlestick chart
  const drawChart = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    if (candleData.length === 0) return;

    let minP = Math.min(...candleData.map((c) => c.low));
    let maxP = Math.max(...candleData.map((c) => c.high));
    const pad = (maxP - minP) * 0.1 || 1;
    minP -= pad;
    maxP += pad;

    const chartHeight = height - 60;
    const maxVol = Math.max(...candleData.map((c) => c.vol)) || 1;

    ctx.strokeStyle = "rgba(178, 200, 205, 0.4)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = (chartHeight / 4) * i + 10;
      ctx.beginPath();
      ctx.moveTo(40, y);
      ctx.lineTo(width - 55, y);
      ctx.stroke();

      const priceVal = maxP - ((maxP - minP) / 4) * i;
      ctx.fillStyle = "#101912";
      ctx.font = "10px monospace";
      ctx.fillText(priceVal.toFixed(2), width - 50, y + 3);
    }

    const barSpacing = (width - 95) / candleData.length;
    const barWidth = Math.max(3, barSpacing * 0.65);

    ctx.beginPath();
    ctx.strokeStyle = "#8aa2b2";
    ctx.lineWidth = 2;
    candleData.forEach((c, idx) => {
      const x = 50 + idx * barSpacing + barWidth / 2;
      const y = 10 + ((maxP - c.ema) / (maxP - minP)) * (chartHeight - 20);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    candleData.forEach((c, idx) => {
      const x = 50 + idx * barSpacing;
      const isBull = c.close >= c.open;
      const candleColor = isBull ? "#6b9e75" : "#8aa2b2";

      const yOpen = 10 + ((maxP - c.open) / (maxP - minP)) * (chartHeight - 20);
      const yClose = 10 + ((maxP - c.close) / (maxP - minP)) * (chartHeight - 20);
      const yHigh = 10 + ((maxP - c.high) / (maxP - minP)) * (chartHeight - 20);
      const yLow = 10 + ((maxP - c.low) / (maxP - minP)) * (chartHeight - 20);

      ctx.strokeStyle = candleColor;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x + barWidth / 2, yHigh);
      ctx.lineTo(x + barWidth / 2, yLow);
      ctx.stroke();

      ctx.fillStyle = candleColor;
      const bodyTop = Math.min(yOpen, yClose);
      const bodyHeight = Math.max(2, Math.abs(yClose - yOpen));
      ctx.fillRect(x, bodyTop, barWidth, bodyHeight);

      const volHeight = (c.vol / maxVol) * 35;
      const volY = height - 20 - volHeight;
      ctx.fillStyle = isBull ? "rgba(107, 158, 117, 0.25)" : "rgba(138, 162, 178, 0.25)";
      ctx.fillRect(x, volY, barWidth, volHeight);

      if (idx % 4 === 0) {
        ctx.fillStyle = "#101912";
        ctx.font = "10px sans-serif";
        ctx.fillText(c.time, x, height - 5);
      }
    });

    const last = candleData[candleData.length - 1];
    if (last) {
      const lastY = 10 + ((maxP - last.close) / (maxP - minP)) * (chartHeight - 20);
      ctx.strokeStyle = last.close >= last.open ? "rgba(107, 158, 117, 0.7)" : "rgba(138, 162, 178, 0.7)";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(50, lastY);
      ctx.lineTo(width - 55, lastY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = last.close >= last.open ? "#6b9e75" : "#8aa2b2";
      ctx.fillRect(width - 55, lastY - 9, 53, 18);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 10px monospace";
      ctx.fillText(last.close.toFixed(2), width - 51, lastY + 4);
    }
  }, [candleData]);

  useEffect(() => {
    drawChart();
  }, [drawChart]);

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || candleData.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / (rect.width || canvas.width);
    const mouseX = (e.clientX - rect.left) * scaleX;
    const barSpacing = (canvas.width - 95) / candleData.length;
    const idx = Math.floor((mouseX - 50) / barSpacing);
    if (idx >= 0 && idx < candleData.length) {
      setHoveredCandle(candleData[idx] ?? null);
    } else {
      setHoveredCandle(null);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#f6f9f6] text-[#101912] selection:bg-[#b2c8cd]/40 selection:text-[#101912]">
      {!hideSidebar && <Sidebar currentModule="walletwatch" />}

      <div className="flex-1 flex flex-col min-w-0">
        {/* Sub-Header Bar with Real Last Synced & Sync Controls */}
        <header className="sticky top-0 z-40 bg-[#ffffff]/90 backdrop-blur-md border-b border-[#b2c8cd] shadow-xs">
          <div className="px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-xl bg-[#6b9e75] flex items-center justify-center font-bold text-[#ffffff] text-sm shadow-xs shrink-0">
                $
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <span className="font-extrabold text-[#101912] text-base tracking-tight">
                    ChainScope Whale Radar
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#b2c8cd]/20 text-[#101912] border border-[#b2c8cd] font-mono uppercase tracking-wider">
                    SOL &amp; ETH WATCHLIST
                  </span>
                </div>
                <p className="text-[11px] text-[#8aa2b2] leading-tight">
                  SQLite-Persisted On-Chain Watchlist Alerts &amp; Live Binance Spot Chart
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
              {/* Honest Sync Status & Auto-Sync Toggle (default OFF) */}
              <div className="flex items-center space-x-2 px-2.5 py-1 rounded-lg bg-[#f6f9f6] border border-[#b2c8cd] text-[#101912] text-[11px]">
                <span className="font-mono text-[#8aa2b2]">
                  Last Synced:{" "}
                  <strong className="text-[#101912]">
                    {lastSyncedAt
                      ? formatRelativeTime(lastSyncedAt, null, nowMs || Date.now())
                      : "Not synced yet"}
                  </strong>
                </span>
                <label className="flex items-center space-x-1 cursor-pointer pl-2 border-l border-[#b2c8cd]">
                  <input
                    type="checkbox"
                    checked={autoSyncEnabled}
                    onChange={(e) => setAutoSyncEnabled(e.target.checked)}
                    className="rounded border-[#b2c8cd] text-[#6b9e75]"
                  />
                  <span className="font-semibold">Auto (60s)</span>
                </label>
              </div>

              <button
                type="button"
                disabled={syncing}
                onClick={() => void handleSyncOnChain()}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-[#6b9e75] hover:bg-[#6b9e75]/90 text-[#ffffff] text-[11px] font-bold cursor-pointer transition-all disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
                <span>{syncing ? "Syncing RPC..." : "Sync On-Chain"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  toggleChime();
                  if (!chimeEnabled) playChime();
                }}
                className={`hidden sm:flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-all ${
                  chimeEnabled
                    ? "bg-[#ffffff] text-[#6b9e75] border-[#6b9e75]"
                    : "bg-[#f6f9f6] text-[#8aa2b2] border-[#b2c8cd]"
                }`}
              >
                {chimeEnabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
                <span>Chime</span>
              </button>

              {/* Unread Signals Interactive Pill */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsSignalsOpen((prev) => !prev)}
                  className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg bg-[#6b9e75]/10 border border-[#6b9e75]/30 text-[#6b9e75] text-[11px] font-semibold cursor-pointer hover:bg-[#6b9e75]/20 transition-all"
                  aria-expanded={isSignalsOpen}
                  aria-label={`Unread Signals (${unreadCount})`}
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>Unread Alerts</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full font-bold text-[10px] ${
                      unreadCount > 0 ? "bg-[#6b9e75] text-[#ffffff]" : "bg-[#b2c8cd]/30 text-[#101912]"
                    }`}
                  >
                    {unreadCount}
                  </span>
                </button>

                <UnreadSignalsPanel
                  isOpen={isSignalsOpen}
                  onClose={() => setIsSignalsOpen(false)}
                  signals={signals}
                  onMarkAllRead={handleMarkAllRead}
                  onToggleSignalRead={handleToggleRead}
                  onSignalsSynced={(synced, unread) => {
                    setSignals(synced);
                    setUnreadSignalsCount(unread);
                  }}
                />
              </div>
            </div>
          </div>
        </header>

        <main className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl w-full mx-auto">
          {syncNotice && (
            <div className="p-3.5 rounded-2xl bg-[#6b9e75]/15 border border-[#6b9e75]/40 text-[#101912] text-xs font-semibold flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-[#6b9e75] shrink-0" />
                <span>{syncNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setSyncNotice(null)}
                className="text-[#8aa2b2] hover:text-[#101912] text-xs font-bold cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {syncError && (
            <div role="alert" className="p-3.5 rounded-2xl bg-[#fee2e2] border border-[#ef4444] text-[#991b1b] text-xs flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{syncError}</span>
              </div>
              <button
                type="button"
                onClick={() => void handleSyncOnChain()}
                className="px-3 py-1 rounded-lg bg-[#991b1b] text-white font-bold text-xs cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {/* Top Hero Metric Cards Computed Strictly from SQLite */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <motion.button
              layoutId="dialog-metric-capital"
              type="button"
              onClick={() => setActiveMetricModal("capital")}
              className="text-left w-full group relative bg-[#ffffff] border border-[#b2c8cd] rounded-2xl p-5 space-y-2 shadow-xs cursor-pointer hover:border-[#6b9e75] transition-all focus:outline-none overflow-hidden"
            >
              <Spotlight className="from-[#6b9e75]/15 via-[#b2c8cd]/10 to-transparent" size={240} />
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#8aa2b2] font-semibold uppercase tracking-wider group-hover:text-[#101912]">
                  Total Monitored Volume
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#6b9e75]/10 text-[#6b9e75] border border-[#6b9e75]/30">
                  SQLITE SUM
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-black font-mono text-[#6b9e75] tracking-tight flex items-center">
                <span>$</span>
                <AnimatedNumber value={Math.round(totalMonitoredCapital)} />
              </div>
              <div className="flex items-center justify-between pt-0.5">
                <p className="text-[11px] text-[#8aa2b2] leading-tight">
                  Sum of priced alert_events
                </p>
                <span className="text-[10px] font-mono text-[#8aa2b2] group-hover:text-[#6b9e75]">
                  Breakdown &rarr;
                </span>
              </div>
            </motion.button>

            <motion.button
              layoutId="dialog-metric-signals"
              type="button"
              onClick={() => setActiveMetricModal("signals")}
              className="text-left w-full group relative bg-[#ffffff] border border-[#b2c8cd] rounded-2xl p-5 space-y-2 shadow-xs cursor-pointer hover:border-[#6b9e75] transition-all focus:outline-none overflow-hidden"
            >
              <Spotlight className="from-[#6b9e75]/15 via-[#b2c8cd]/10 to-transparent" size={240} />
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#8aa2b2] font-semibold uppercase tracking-wider group-hover:text-[#101912]">
                  Recorded Alert Signals
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#b2c8cd]/20 text-[#101912] border border-[#b2c8cd]">
                  PERSISTED
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-black font-mono text-[#101912] tracking-tight">
                <SlidingNumber value={signals.length} />
              </div>
              <div className="flex items-center justify-between pt-0.5">
                <p className="text-[11px] text-[#8aa2b2] leading-tight">
                  Unread alerts: {unreadCount}
                </p>
                <span className="text-[10px] font-mono text-[#8aa2b2] group-hover:text-[#6b9e75]">
                  Inspect &rarr;
                </span>
              </div>
            </motion.button>

            <motion.button
              layoutId="dialog-metric-entities"
              type="button"
              onClick={() => setActiveMetricModal("entities")}
              className="text-left w-full group relative bg-[#ffffff] border border-[#b2c8cd] rounded-2xl p-5 space-y-2 shadow-xs cursor-pointer hover:border-[#6b9e75] transition-all focus:outline-none overflow-hidden"
            >
              <Spotlight className="from-[#6b9e75]/15 via-[#b2c8cd]/10 to-transparent" size={240} />
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#8aa2b2] font-semibold uppercase tracking-wider group-hover:text-[#101912]">
                  Watched Wallets
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#6b9e75]/10 text-[#6b9e75] border border-[#6b9e75]/30">
                  ETH &amp; SOL
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-black font-mono text-[#101912] tracking-tight">
                <SlidingNumber value={entities.length} />
              </div>
              <div className="flex items-center justify-between pt-0.5">
                <p className="text-[11px] text-[#8aa2b2] leading-tight">
                  Persisted in watched_wallets
                </p>
                <span className="text-[10px] font-mono text-[#8aa2b2] group-hover:text-[#6b9e75]">
                  Directory &rarr;
                </span>
              </div>
            </motion.button>

            <motion.button
              layoutId="dialog-metric-peak"
              type="button"
              onClick={() => setActiveMetricModal("peak")}
              className="text-left w-full group relative bg-[#ffffff] border border-[#b2c8cd] rounded-2xl p-5 space-y-2 shadow-xs cursor-pointer hover:border-[#6b9e75] transition-all focus:outline-none overflow-hidden"
            >
              <Spotlight className="from-[#6b9e75]/15 via-[#b2c8cd]/10 to-transparent" size={240} />
              <BorderTrail size={80} className="bg-gradient-to-r from-transparent via-[#6b9e75] to-transparent" />
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#8aa2b2] font-semibold uppercase tracking-wider group-hover:text-[#101912]">
                  Peak Single Movement
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#6b9e75]/10 text-[#6b9e75] border border-[#6b9e75]/30">
                  LARGEST
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-black font-mono text-[#101912] tracking-tight">
                {peakMovement.amount !== null ? formatUsd(peakMovement.amount) : "N/A"}
              </div>
              <div className="flex items-center justify-between pt-0.5">
                <p className="text-[11px] text-[#8aa2b2] leading-tight">
                  {peakMovement.asset ? `Asset: ${peakMovement.asset}` : "No priced alerts yet"}
                </p>
                <span className="text-[10px] font-mono text-[#8aa2b2] group-hover:text-[#6b9e75]">
                  Details &rarr;
                </span>
              </div>
            </motion.button>
          </div>

          {/* Real Binance Spot 1h Kline Chart Terminal */}
          <div className="bg-[#ffffff] border border-[#b2c8cd] rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#b2c8cd]">
              <div className="space-y-1">
                <div className="flex items-center space-x-2">
                  <span className="px-2.5 py-0.5 rounded-lg bg-[#b2c8cd]/20 text-[#101912] border border-[#b2c8cd] font-mono font-bold text-xs">
                    {activeAsset}/USDT
                  </span>
                  <h2 className="text-lg font-bold text-[#101912] tracking-tight">
                    Binance Spot 1h Klines ({historyMeta?.pair ?? `${activeAsset}USDT`})
                  </h2>
                </div>
                {historyMeta ? (
                  <div className="text-xs text-[#8aa2b2] font-mono flex flex-wrap items-center gap-2 sm:gap-3">
                    <span>
                      Latest: <b className="text-[#101912]">${historyMeta.latestPrice.toLocaleString()}</b>
                    </span>
                    <span className={historyMeta.change24h >= 0 ? "text-[#6b9e75] font-bold" : "text-[#8aa2b2] font-bold"}>
                      {historyMeta.change24h >= 0 ? "+" : ""}
                      {historyMeta.change24h}%
                    </span>
                    <span className="text-[#b2c8cd]">|</span>
                    <span>
                      24h High: <b className="text-[#101912]">${historyMeta.maxPrice.toLocaleString()}</b>
                    </span>
                    <span className="text-[#b2c8cd]">|</span>
                    <span>
                      24h Low: <b className="text-[#101912]">${historyMeta.minPrice.toLocaleString()}</b>
                    </span>
                    <span className="text-[#b2c8cd]">|</span>
                    <span>
                      Source: <b className="text-[#101912]">{historyMeta.source}</b>
                    </span>
                  </div>
                ) : (
                  <div className="text-xs text-[#8aa2b2] font-mono">
                    {chartLoading ? "Loading live 1h candles from Binance..." : "Market candle feed unavailable"}
                  </div>
                )}
              </div>

              <div className="flex items-center space-x-2">
                {CHART_ASSETS.map((assetKey) => (
                  <button
                    type="button"
                    key={assetKey}
                    onClick={() => setActiveAsset(assetKey)}
                    className={`px-3.5 py-1.5 rounded-xl font-bold text-xs font-mono transition-all cursor-pointer ${
                      activeAsset === assetKey
                        ? "bg-[#6b9e75] text-[#ffffff] border border-[#6b9e75] shadow-xs"
                        : "bg-[#f6f9f6] text-[#101912] hover:bg-[#b2c8cd]/20 border border-[#b2c8cd]"
                    }`}
                  >
                    {assetKey}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => void loadCandles(activeAsset)}
                  className="px-2.5 py-1.5 rounded-xl bg-[#f6f9f6] hover:bg-[#b2c8cd]/20 border border-[#b2c8cd] text-[#101912] text-xs font-semibold cursor-pointer"
                  title="Reload candles"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${chartLoading ? "animate-spin" : ""}`} />
                </button>
              </div>
            </div>

            {chartError ? (
              <div role="alert" className="h-[260px] flex flex-col items-center justify-center gap-3 rounded-2xl bg-[#fee2e2] border border-[#ef4444] text-[#991b1b] p-6 text-center">
                <AlertTriangle className="w-6 h-6" />
                <div className="text-xs font-semibold">{chartError}</div>
                <button
                  type="button"
                  onClick={() => void loadCandles(activeAsset)}
                  className="px-4 py-1.5 rounded-xl bg-[#991b1b] text-white text-xs font-bold cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : (
              <div className="relative w-full h-[320px] bg-[#ffffff] rounded-2xl border border-[#b2c8cd] overflow-hidden">
                {chartLoading && candleData.length === 0 ? (
                  <div className="w-full h-full flex items-center justify-center text-xs font-mono text-[#8aa2b2]">
                    Fetching live Binance 1h candlesticks...
                  </div>
                ) : (
                  <canvas
                    ref={canvasRef}
                    width={900}
                    height={320}
                    onMouseMove={handleCanvasMouseMove}
                    onMouseLeave={() => setHoveredCandle(null)}
                    className="w-full h-full block cursor-crosshair"
                  />
                )}

                {hoveredCandle && (
                  <div className="absolute top-3 left-4 bg-[#ffffff]/95 border border-[#b2c8cd] rounded-xl p-2.5 text-[11px] font-mono text-[#101912] shadow-md pointer-events-none space-x-3 flex items-center">
                    <span>
                      Time: <b>{hoveredCandle.time}</b>
                    </span>
                    <span>
                      O: <b>${hoveredCandle.open}</b>
                    </span>
                    <span>
                      H: <b className="text-[#6b9e75]">${hoveredCandle.high}</b>
                    </span>
                    <span>
                      L: <b className="text-[#8aa2b2]">${hoveredCandle.low}</b>
                    </span>
                    <span>
                      C: <b>${hoveredCandle.close}</b>
                    </span>
                    <span>
                      EMA28: <b className="text-[#8aa2b2]">${hoveredCandle.ema}</b>
                    </span>
                  </div>
                )}

                <div className="absolute bottom-3 left-4 text-[10px] text-[#8aa2b2] font-mono pointer-events-none">
                  Live Binance 1h Klines (/api/token/history) • EMA 28 Overlay
                </div>
              </div>
            )}
          </div>

          {/* Watchlist Form + Persisted Alerts Stream */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Add Watched Wallet (Ethereum + Solana) */}
            <div className="lg:col-span-5 bg-[#ffffff] border border-[#b2c8cd] rounded-3xl p-6 shadow-xs space-y-5">
              <div className="flex items-center space-x-2.5 pb-3 border-b border-[#b2c8cd]">
                <div className="w-8 h-8 rounded-xl bg-[#6b9e75]/15 text-[#6b9e75] flex items-center justify-center">
                  <Plus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-[#101912] text-base">Add Watched Wallet</h3>
                  <p className="text-xs text-[#8aa2b2]">
                    Persisted in SQLite watched_wallets for Ethereum &amp; Solana Mainnet
                  </p>
                </div>
              </div>

              {formSuccess && (
                <div className="p-3 rounded-xl bg-[#6b9e75]/10 border border-[#6b9e75]/30 text-[#6b9e75] text-xs font-semibold flex items-center space-x-2">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{formSuccess}</span>
                </div>
              )}

              {formError && (
                <div role="alert" className="p-3 rounded-xl bg-[#fee2e2] border border-[#ef4444] text-[#991b1b] text-xs font-semibold">
                  {formError}
                </div>
              )}

              <form onSubmit={(e) => void handleAddEntity(e)} className="space-y-4 text-xs">
                <div className="space-y-1.5">
                  <label className="font-semibold text-[#101912]">Chain</label>
                  <div className="flex space-x-2">
                    {(["auto", "ethereum", "solana"] as const).map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => setFormChain(ch)}
                        className={`flex-1 py-1.5 rounded-xl font-semibold capitalize cursor-pointer ${
                          formChain === ch
                            ? "bg-[#6b9e75] text-[#ffffff]"
                            : "bg-[#f6f9f6] border border-[#b2c8cd] text-[#101912]"
                        }`}
                      >
                        {ch === "auto" ? "Auto-Detect" : ch}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="font-semibold text-[#101912]">Wallet Address (0x ETH or Base58 SOL)</label>
                  <input
                    type="text"
                    required
                    placeholder="0x... or Solana Base58 public key"
                    value={formAddress}
                    onChange={(e) => setFormAddress(e.target.value)}
                    className="w-full bg-[#f6f9f6] border border-[#b2c8cd] rounded-xl px-3.5 py-2.5 text-[#101912] placeholder-[#8aa2b2] font-mono focus:outline-none focus:border-[#6b9e75]"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {SAMPLE_WALLETS_ETH.slice(0, 2).map((w) => (
                      <button
                        key={w.address}
                        type="button"
                        onClick={() => {
                          setFormChain("ethereum");
                          setFormAddress(w.address);
                          setFormLabel(w.label);
                        }}
                        className="px-2 py-0.5 rounded bg-[#f6f9f6] border border-[#b2c8cd] text-[10px] font-mono text-[#101912] hover:border-[#6b9e75] cursor-pointer"
                      >
                        ETH: {w.label}
                      </button>
                    ))}
                    {SAMPLE_WALLETS_SOL.slice(0, 2).map((w) => (
                      <button
                        key={w.address}
                        type="button"
                        onClick={() => {
                          setFormChain("solana");
                          setFormAddress(w.address);
                          setFormLabel(w.label);
                        }}
                        className="px-2 py-0.5 rounded bg-[#f6f9f6] border border-[#b2c8cd] text-[10px] font-mono text-[#101912] hover:border-[#6b9e75] cursor-pointer"
                      >
                        SOL: {w.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="font-semibold text-[#101912]">Wallet Label</label>
                  <input
                    type="text"
                    placeholder="e.g. Vitalik / Solana Whale #1"
                    value={formLabel}
                    onChange={(e) => setFormLabel(e.target.value)}
                    className="w-full bg-[#f6f9f6] border border-[#b2c8cd] rounded-xl px-3.5 py-2.5 text-[#101912] placeholder-[#8aa2b2] focus:outline-none focus:border-[#6b9e75]"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="font-semibold text-[#101912]">Alert Threshold (Min USD)</label>
                    <span className="font-mono text-[#6b9e75] font-bold">
                      {formThreshold === 0 ? "$0 (All)" : formatUsd(formThreshold)}
                    </span>
                  </div>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={formThreshold}
                    onChange={(e) => setFormThreshold(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full bg-[#f6f9f6] border border-[#b2c8cd] rounded-xl px-3.5 py-2 text-[#101912] font-mono focus:outline-none focus:border-[#6b9e75]"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {[0, 1000, 10000, 50000, 100000].map((th) => (
                      <button
                        key={th}
                        type="button"
                        onClick={() => setFormThreshold(th)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition-colors cursor-pointer ${
                          formThreshold === th
                            ? "bg-[#6b9e75] text-[#ffffff] font-bold"
                            : "bg-[#f6f9f6] text-[#101912] hover:bg-[#b2c8cd]/20 border border-[#b2c8cd]"
                        }`}
                      >
                        {th === 0 ? "All ($0)" : formatUsd(th)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="font-semibold text-[#101912]">
                    Token Filter (optional comma-separated, e.g. ETH,SOL,USDC)
                  </label>
                  <input
                    type="text"
                    placeholder="Leave blank for all priced tokens"
                    value={formTokenFilter}
                    onChange={(e) => setFormTokenFilter(e.target.value)}
                    className="w-full bg-[#f6f9f6] border border-[#b2c8cd] rounded-xl px-3.5 py-2 text-[#101912] placeholder-[#8aa2b2] font-mono uppercase focus:outline-none focus:border-[#6b9e75]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="w-full py-3 rounded-xl bg-[#6b9e75] hover:bg-[#6b9e75]/90 text-[#ffffff] font-bold text-sm shadow-xs transition-all cursor-pointer disabled:opacity-60"
                >
                  {formSubmitting ? "Saving to SQLite..." : "→ Save Wallet to SQLite Watchlist"}
                </button>
              </form>

              {walletsError && (
                <div role="alert" className="p-3 rounded-xl bg-[#fee2e2] border border-[#ef4444] text-[#991b1b] text-xs flex justify-between items-center">
                  <span>{walletsError}</span>
                  <button
                    type="button"
                    onClick={() => void loadWallets()}
                    className="px-2 py-1 rounded bg-[#991b1b] text-white text-xs font-bold cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              )}

              {/* Saved Wallets List */}
              <div className="pt-3 border-t border-[#b2c8cd] space-y-2">
                <div className="text-xs font-semibold text-[#8aa2b2] uppercase tracking-wider flex justify-between">
                  <span>Watched Wallets (SQLite)</span>
                  <span className="text-[#6b9e75]">{entities.length} Active</span>
                </div>
                {walletsLoading && entities.length === 0 ? (
                  <div className="text-xs text-[#8aa2b2] py-3">Loading watchlist from SQLite...</div>
                ) : entities.length === 0 ? (
                  <div className="text-xs text-[#8aa2b2] py-4 text-center bg-[#f6f9f6] rounded-xl border border-[#b2c8cd]">
                    No watched wallets saved yet. Add an Ethereum or Solana address above.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {entities.map((ent) => (
                      <div
                        key={ent.address}
                        className="bg-[#f6f9f6] p-3 rounded-xl border border-[#b2c8cd] flex items-center justify-between text-xs gap-2"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase bg-[#ffffff] border border-[#b2c8cd]">
                              {ent.chain ?? (ent.address.startsWith("0x") ? "ETH" : "SOL")}
                            </span>
                            <span className="font-bold text-[#101912] truncate">{ent.label}</span>
                          </div>
                          <div className="font-mono text-[11px] text-[#8aa2b2] truncate">
                            {truncate(ent.address, 6, 6)}
                          </div>
                          <div className="text-[10px] text-[#6b9e75] font-mono">
                            Min: {formatUsd(ent.minThreshold)}
                            {ent.tokens.length > 0 ? ` · Filter: ${ent.tokens.join(", ")}` : ""}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRemoveEntity(ent.address)}
                          className="text-[#8aa2b2] hover:text-[#b91c1c] p-1.5 rounded-lg transition-colors cursor-pointer shrink-0"
                          title="Remove from SQLite watchlist"
                          aria-label={`Remove ${ent.label}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right: SQLite Alert Events Tape */}
            <div className="lg:col-span-7 bg-[#ffffff] border border-[#b2c8cd] rounded-3xl p-6 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#b2c8cd]">
                <div className="space-y-0.5">
                  <div className="flex items-center space-x-2">
                    <Activity className="w-5 h-5 text-[#6b9e75]" />
                    <h3 className="font-bold text-[#101912] text-base">
                      SQLite Alert Stream (alert_events)
                    </h3>
                  </div>
                  <p className="text-xs text-[#8aa2b2]">
                    Deduplicated per (wallet, tx_hash, token) from Ethereum &amp; Solana Mainnet
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#6b9e75]/10 text-[#6b9e75] border border-[#6b9e75]/30 text-xs font-mono font-semibold self-start sm:self-auto">
                  {signals.length} alerts persisted
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-2xl bg-[#f6f9f6] border border-[#b2c8cd] text-xs">
                <div className="flex items-center space-x-3">
                  <label className="flex items-center space-x-1.5 cursor-pointer font-medium text-[#101912]">
                    <input
                      type="checkbox"
                      checked={unreadOnly}
                      onChange={(e) => setUnreadOnly(e.target.checked)}
                      className="rounded border-[#b2c8cd] text-[#6b9e75]"
                    />
                    <span>Unread only</span>
                  </label>

                  <select
                    value={walletFilter}
                    onChange={(e) => setWalletFilter(e.target.value)}
                    className="bg-[#ffffff] border border-[#b2c8cd] text-[#101912] rounded-lg px-2.5 py-1 text-xs focus:outline-none"
                  >
                    <option value="ALL">All Wallets</option>
                    {entities.map((ent) => (
                      <option key={ent.address} value={ent.address}>
                        {ent.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => void handleMarkAllRead()}
                    disabled={unreadCount === 0}
                    className="px-2.5 py-1 rounded-lg bg-[#ffffff] border border-[#b2c8cd] hover:bg-[#b2c8cd]/20 text-[#101912] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Mark All Read
                  </button>

                  <a
                    href={buildExportUrl("csv")}
                    download="alert_events.csv"
                    className="px-2.5 py-1 rounded-lg bg-[#ffffff] border border-[#b2c8cd] hover:bg-[#b2c8cd]/20 text-[#6b9e75] font-semibold flex items-center space-x-1 transition-colors"
                    title="Export SQLite alert_events as CSV"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </a>

                  <a
                    href={buildExportUrl("json")}
                    download="alert_events.json"
                    className="px-2.5 py-1 rounded-lg bg-[#ffffff] border border-[#b2c8cd] hover:bg-[#b2c8cd]/20 text-[#8aa2b2] font-semibold flex items-center space-x-1 transition-colors"
                    title="Export SQLite alert_events as JSON"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>JSON</span>
                  </a>
                </div>
              </div>

              {signalsError && (
                <div role="alert" className="p-3 rounded-xl bg-[#fee2e2] border border-[#ef4444] text-[#991b1b] text-xs flex justify-between items-center">
                  <span>{signalsError}</span>
                  <button
                    type="button"
                    onClick={() => void loadTransfers()}
                    className="px-2.5 py-1 rounded bg-[#991b1b] text-white font-bold cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              )}

              <div className="space-y-2.5 max-h-[580px] overflow-y-auto pr-1">
                {signalsLoading && signals.length === 0 ? (
                  <div className="text-center py-12 text-[#8aa2b2] text-xs font-mono">
                    Loading SQLite alerts...
                  </div>
                ) : displayedSignals.length === 0 ? (
                  <div className="text-center py-12 text-[#8aa2b2] text-xs space-y-2">
                    <p className="font-semibold text-[#101912]">No alerts persisted yet.</p>
                    <p>
                      {entities.length === 0
                        ? "Add an Ethereum or Solana wallet on the left, then click Sync On-Chain."
                        : "Click Sync On-Chain above to scan recent Ethereum & Solana transactions."}
                    </p>
                  </div>
                ) : (
                  displayedSignals.map((sig) => (
                    <div
                      key={sig.id}
                      onClick={() => void handleToggleRead(sig.id)}
                      className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                        sig.isRead
                          ? "bg-[#ffffff] border-[#b2c8cd] hover:bg-[#f6f9f6]"
                          : "bg-[#f6f9f6] border-[#6b9e75] shadow-xs"
                      }`}
                    >
                      <div className="flex items-start space-x-3">
                        <div className="pt-1">
                          <span
                            className={`w-2 h-2 rounded-full block ${
                              sig.isRead ? "bg-[#b2c8cd]" : "bg-[#6b9e75]"
                            }`}
                          />
                        </div>

                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-md font-bold text-[10px] font-mono ${
                                sig.eventType === "SWAP"
                                  ? "bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30"
                                  : "bg-[#b2c8cd]/30 text-[#101912] border border-[#b2c8cd]"
                              }`}
                            >
                              {sig.eventType}
                            </span>
                            <span className="font-bold text-[#101912] text-xs">
                              {sig.entityLabel}
                            </span>
                            <span className="px-1.5 py-0.2 rounded bg-[#f6f9f6] border border-[#b2c8cd] text-[#101912] font-mono text-[10px]">
                              {sig.token}
                            </span>
                          </div>

                          <div className="flex items-center space-x-2 text-[11px] font-mono text-[#8aa2b2]">
                            <span>{sig.tokenAmount}</span>
                            <span>•</span>
                            <a
                              href={
                                sig.explorerUrl ||
                                (sig.address.startsWith("0x")
                                  ? `https://etherscan.io/tx/${sig.txHash}`
                                  : `https://solscan.io/tx/${sig.txHash}`)
                              }
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="text-[#8aa2b2] hover:text-[#101912] hover:underline flex items-center space-x-0.5"
                            >
                              <span>Tx: {truncate(sig.txHash, 6, 4)}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center space-x-3 shrink-0">
                        <div className="text-right">
                          <div className="font-mono font-black text-sm text-[#6b9e75]">
                            {sig.amountUsd !== null ? `+${formatUsd(sig.amountUsd)}` : "Unpriced"}
                          </div>
                          <div className="text-[10px] text-[#8aa2b2]" suppressHydrationWarning>
                            {formatRelativeTime(sig.timestamp, null, nowMs || undefined)}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleProfileWallet(sig.walletAddress || sig.address);
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-[#6b9e75]/15 hover:bg-[#6b9e75] text-[#6b9e75] hover:text-[#ffffff] border border-[#6b9e75]/30 text-xs font-semibold flex items-center space-x-1 transition-all cursor-pointer shadow-xs"
                          title={`Open ${sig.entityLabel} in Wallet Profiler`}
                        >
                          <span>Profile</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Active Watchlist Summary + Live Activity Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 bg-[#ffffff] border border-[#b2c8cd] rounded-3xl p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between pb-3 border-b border-[#b2c8cd]">
                <div className="flex items-center space-x-2">
                  <div className="w-7 h-7 rounded-lg bg-[#6b9e75]/15 text-[#6b9e75] flex items-center justify-center">
                    <Layers className="w-4 h-4" />
                  </div>
                  <h3 className="font-bold text-[#101912] text-sm">Active Monitored Watchlist</h3>
                </div>
                <span className="w-6 h-6 rounded-full bg-[#6b9e75] text-[#ffffff] text-xs font-black flex items-center justify-center">
                  {entities.length}
                </span>
              </div>

              {entities.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#8aa2b2]">
                  No wallets tracked yet.
                </div>
              ) : (
                <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                  {entities.map((ent) => (
                    <div
                      key={ent.address}
                      className="bg-[#f6f9f6] border border-[#b2c8cd] rounded-2xl p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <div className="w-7 h-7 rounded-full bg-[#6b9e75] flex items-center justify-center text-[#ffffff] text-xs font-black shrink-0">
                            {ent.label.charAt(0).toUpperCase()}
                          </div>
                          <span className="font-bold text-[#101912] text-sm">{ent.label}</span>
                        </div>
                        <div className="flex items-center space-x-1">
                          <a
                            href={`/api/export?type=signals&format=csv&walletAddress=${encodeURIComponent(ent.address)}`}
                            download="wallet_alerts.csv"
                            className="px-2 py-0.5 rounded-lg bg-[#ffffff] border border-[#b2c8cd] text-[#101912] text-[10px] font-semibold"
                          >
                            CSV
                          </a>
                          <button
                            type="button"
                            onClick={() => void handleRemoveEntity(ent.address)}
                            className="px-2 py-0.5 rounded-lg bg-[#ffffff] border border-[#b2c8cd] text-[#8aa2b2] hover:text-[#b91c1c] text-[10px] font-semibold cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                      <div className="font-mono text-[11px] text-[#8aa2b2] truncate">
                        {ent.address}
                      </div>
                      <div className="text-[10px] text-[#6b9e75] font-semibold">
                        Min: {formatUsd(ent.minThreshold)}
                        {ent.tokens.length > 0 ? ` · Filter: ${ent.tokens.join(", ")}` : " · All priced assets"}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-7 bg-[#ffffff] border border-[#b2c8cd] rounded-3xl p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#b2c8cd]">
                <div className="flex items-center space-x-2">
                  <TrendingUp className="w-5 h-5 text-[#6b9e75]" />
                  <h3 className="font-bold text-[#101912] text-sm">
                    Activity Breakdown &amp; Token Volume (SQLite)
                  </h3>
                </div>
                <span className="text-[11px] text-[#8aa2b2] font-semibold">
                  Computed from {signals.length} alert(s)
                </span>
              </div>

              {signals.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#8aa2b2]">
                  No activity breakdown available until alerts are synced from on-chain activity.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold text-[#101912] uppercase tracking-wider">
                      Activity by Order Type
                    </h4>
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-[#8aa2b2] text-[10px] uppercase tracking-wider border-b border-[#b2c8cd]">
                          <th className="text-left pb-2">Event Type</th>
                          <th className="text-right pb-2">Count</th>
                          <th className="text-right pb-2">Volume (USD)</th>
                          <th className="text-right pb-2">Share</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#b2c8cd]/40">
                        {orderTypeBreakdown.map((row) => (
                          <tr key={row.type} className="hover:bg-[#f6f9f6] transition-colors">
                            <td className="py-2.5 font-semibold text-[#101912]">{row.type}</td>
                            <td className="py-2.5 text-right text-[#8aa2b2]">{row.count}</td>
                            <td className="py-2.5 text-right font-mono font-bold text-[#6b9e75]">
                              {row.usd > 0 ? formatUsd(row.usd) : "N/A"}
                            </td>
                            <td className="py-2.5 text-right text-[#101912] font-semibold">{row.share}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="space-y-3">
                    <h4 className="text-xs font-bold text-[#101912] uppercase tracking-wider">
                      Token Asset Volume
                    </h4>
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-[#8aa2b2] text-[10px] uppercase tracking-wider border-b border-[#b2c8cd]">
                          <th className="text-left pb-2">Rank / Asset</th>
                          <th className="text-right pb-2">Count</th>
                          <th className="text-right pb-2">Total Amount</th>
                          <th className="text-right pb-2">Share</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#b2c8cd]/40">
                        {tokenVolumeLeaderboard.map((row) => {
                          const chartMatch: ChartAsset | null =
                            row.asset === "ETH" || row.asset === "WETH"
                              ? "ETH"
                              : row.asset === "SOL" || row.asset === "WSOL"
                              ? "SOL"
                              : row.asset === "BTC" || row.asset === "WBTC"
                              ? "BTC"
                              : null;
                          return (
                            <tr
                              key={row.asset}
                              className={`hover:bg-[#f6f9f6] transition-colors ${chartMatch ? "cursor-pointer" : ""}`}
                              onClick={() => {
                                if (chartMatch) setActiveAsset(chartMatch);
                              }}
                            >
                              <td className="py-2 font-mono">
                                <span className="text-[#8aa2b2] mr-1.5">{row.rank}</span>
                                <span className="font-bold text-[#101912]">{row.asset}</span>
                              </td>
                              <td className="py-2 text-right text-[#8aa2b2]">{row.count}</td>
                              <td className="py-2 text-right font-mono font-bold text-[#6b9e75]">
                                {row.usd > 0 ? formatUsd(row.usd) : "Unpriced"}
                              </td>
                              <td className="py-2 text-right text-[#101912] font-semibold">
                                {row.share}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </main>
      </div>

      <MetricBreakdownModal
        activeMetric={activeMetricModal}
        onClose={() => setActiveMetricModal(null)}
        onSelectMetric={(metric) => setActiveMetricModal(metric)}
        totalMonitoredCapital={totalMonitoredCapital}
        signals={signals}
        entities={entities}
        peakMovement={peakMovement}
        unreadCount={unreadCount}
        onMarkAllRead={handleMarkAllRead}
      />
    </div>
  );
}

export default WalletWatchDashboard;
