"use client";

import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  Activity,
  Flame,
  Bell,
  BellOff,
  Download,
  Filter,
  Check,
  Search,
  ExternalLink,
  Plus,
  Trash2,
  TrendingUp,
  TrendingDown,
  Layers,
  Radio,
  Zap,
  Play,
  RotateCcw,
  ArrowUpRight,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useChainScope } from "@/utils/store";
import { useLivePrices, formatTickerPrice, formatTickerChange } from "@/utils/useLivePrices";
import { Sidebar } from "@/components/shared/Sidebar";
import { MetricBreakdownModal, MetricType } from "./MetricBreakdownModal";
import { UnreadSignalsPanel } from "./UnreadSignalsPanel";
import { motion } from "motion/react";
import { AnimatedNumber } from "@/components/motion-primitives/animated-number";
import { Spotlight } from "@/components/motion-primitives/spotlight";
import { BorderTrail } from "@/components/motion-primitives/border-trail";
import { SlidingNumber } from "@/components/motion-primitives/sliding-number";
import {
  WatchedEntity,
  WhaleSignal,
  AssetInfo,
} from "@/types";
import {
  formatUsd,
  truncate,
  formatRelativeTime,
  playChime,
  ASSET_REGISTRY,
  INITIAL_WATCHED_ENTITIES,
  INITIAL_SIGNALS,
} from "@/lib";

interface WalletWatchDashboardProps {
  hideSidebar?: boolean;
}

export function WalletWatchDashboard({ hideSidebar = false }: WalletWatchDashboardProps = {}) {
  const router = useRouter();
  const { setSelectedWalletAddress, setAutoAnalyze, setActiveChain } = useChainScope();

  const handleProfileWallet = useCallback((targetAddress: string) => {
    const isEth = targetAddress.startsWith("0x");
    const targetChain = isEth ? "ethereum" : "solana";
    setSelectedWalletAddress(targetAddress);
    setAutoAnalyze(true);
    setActiveChain(targetChain);
    router.push(`/profiler?address=${encodeURIComponent(targetAddress)}`);
  }, [router, setSelectedWalletAddress, setAutoAnalyze, setActiveChain]);

  // Market Ticker & Header State
  const { prices: livePrices } = useLivePrices();
  const [activeAsset, setActiveAsset] = useState<string>("USDT");
  const [timeframe, setTimeframe] = useState<string>("1m");
  const [symbolInput, setSymbolInput] = useState<string>("");
  const [chimeEnabled, setChimeEnabled] = useState<boolean>(true);
  const [simModalOpen, setSimModalOpen] = useState<boolean>(false);
  const [activeMetricModal, setActiveMetricModal] = useState<MetricType | null>(null);
  const [isSignalsOpen, setIsSignalsOpen] = useState<boolean>(false);

  // Entities & Signals State
  const [entities, setEntities] = useState<WatchedEntity[]>(INITIAL_WATCHED_ENTITIES);
  const [signals, setSignals] = useState<WhaleSignal[]>(INITIAL_SIGNALS);
  const [unreadOnly, setUnreadOnly] = useState<boolean>(false);
  const [walletFilter, setWalletFilter] = useState<string>("ALL");
  const [nowMs, setNowMs] = useState<number>(0);

  useEffect(() => {
    setNowMs(Date.now());
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 15000);
    return () => clearInterval(interval);
  }, []);

  // Form State for "Add Watched Whale Entity"
  const [formAddress, setFormAddress] = useState<string>("");
  const [formLabel, setFormLabel] = useState<string>("");
  const [formThreshold, setFormThreshold] = useState<number>(50000);
  const [formTokens, setFormTokens] = useState<string[]>(["USDC", "WETH"]);
  const [formEvents, setFormEvents] = useState<string[]>(["SWAP", "TRANSFER"]);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Simulator Form State
  const [simAsset, setSimAsset] = useState<string>("WETH");
  const [simAmount, setSimAmount] = useState<number>(185000);
  const [simType, setSimType] = useState<"SWAP" | "TRANSFER" | "POOL">("SWAP");

  // Canvas Ref for Interactive Candlestick Chart
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoveredCandle, setHoveredCandle] = useState<{
    open: number;
    high: number;
    low: number;
    close: number;
    vol: number;
    time: string;
    ema: number;
  } | null>(null);

  // Unread signals count
  const unreadCount = useMemo(() => {
    return signals.filter((s) => !s.isRead).length;
  }, [signals]);

  // Macro-level Whale Radar Metrics
  const totalMonitoredCapital = useMemo(() => {
    const sum = signals.reduce((acc, s) => acc + s.amountUsd, 0);
    return Math.max(2623277, sum);
  }, [signals]);

  const peakMovement = useMemo(() => {
    let peak = { amount: 1250000, asset: "MINI" };
    for (const s of signals) {
      if (s.amountUsd >= peak.amount) {
        peak = { amount: s.amountUsd, asset: s.token };
      }
    }
    return peak;
  }, [signals]);

  // Current Asset Data
  const currentAsset = ASSET_REGISTRY[activeAsset] || ASSET_REGISTRY["USDT"];

  // Filtered Signals for Live Tape
  const displayedSignals = useMemo(() => {
    return signals.filter((s) => {
      if (unreadOnly && s.isRead) return false;
      if (walletFilter !== "ALL" && s.address.toLowerCase() !== walletFilter.toLowerCase()) return false;
      return true;
    });
  }, [signals, unreadOnly, walletFilter]);

  // Handle Mark All Read
  const handleMarkAllRead = () => {
    setSignals((prev) => prev.map((s) => ({ ...s, isRead: true })));
  };

  // Toggle single signal read state
  const handleToggleRead = (id: string) => {
    setSignals((prev) =>
      prev.map((s) => (s.id === id ? { ...s, isRead: !s.isRead } : s))
    );
  };

  // Export CSV
  const handleExportCsv = () => {
    const headers = ["Timestamp", "EventType", "EntityLabel", "Address", "Token", "AmountUSD", "TokenAmount", "TxHash", "IsRead"];
    const rows = displayedSignals.map((s) => [
      new Date(s.timestamp).toISOString(),
      s.eventType,
      `"${s.entityLabel}"`,
      s.address,
      s.token,
      s.amountUsd,
      `"${s.tokenAmount}"`,
      s.txHash,
      s.isRead ? "YES" : "NO",
    ]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `walletwatch_whale_tape_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Export JSON
  const handleExportJson = () => {
    const jsonStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(displayedSignals, null, 2));
    const link = document.createElement("a");
    link.setAttribute("href", jsonStr);
    link.setAttribute("download", `walletwatch_whale_tape_${Date.now()}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Handle Add Entity Form Submit
  const handleAddEntity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formAddress.trim().startsWith("0x")) {
      alert("Please enter a valid 0x EVM wallet or contract address.");
      return;
    }
    const newEnt: WatchedEntity = {
      id: "w-" + Date.now(),
      address: formAddress.trim(),
      label: formLabel.trim() || "Institutional Entity",
      minThreshold: formThreshold,
      tokens: formTokens.length ? formTokens : ["USDC"],
      eventTypes: formEvents.length ? formEvents : ["SWAP"],
      createdAt: Date.now(),
    };
    setEntities((prev) => [newEnt, ...prev]);
    setFormAddress("");
    setFormLabel("");
    setFormSuccess(`Added "${newEnt.label}" to Whale Radar watchlist.`);
    setTimeout(() => setFormSuccess(null), 3000);
  };

  // Remove Entity
  const handleRemoveEntity = (id: string) => {
    setEntities((prev) => prev.filter((e) => e.id !== id));
  };

  // Handle Simulator Trigger
  const handleTriggerSim = () => {
    const newSig: WhaleSignal = {
      id: "sim-" + Date.now(),
      eventType: simType,
      entityLabel: "Wintermute Institutional MM",
      address: "0x00000000ae347930bd1e7b0f35588b92280f9e75",
      token: simAsset,
      amountUsd: simAmount,
      tokenAmount: `${(simAmount / (ASSET_REGISTRY[simAsset]?.basePrice || 1)).toFixed(2)} ${simAsset}`,
      txHash: `0x${Math.random().toString(16).slice(2).padEnd(40, "f")}`,
      timestamp: Date.now(),
      isRead: false,
    };
    setSignals((prev) => [newSig, ...prev]);
    if (chimeEnabled) playChime();
    setSimModalOpen(false);
  };

  // Generate Candlestick Data for Active Asset
  const candleData = useMemo(() => {
    const candles: {
      time: string;
      open: number;
      high: number;
      low: number;
      close: number;
      vol: number;
      ema: number;
    }[] = [];

    const base = currentAsset.basePrice;
    const vola = base * 0.0035;
    let current = base * 0.994;
    const totalBars = 36;
    let ema = current;

    for (let i = 0; i < totalBars; i++) {
      const delta = (Math.sin(i * 0.5) + (Math.random() - 0.48)) * vola;
      const open = current;
      const close = open + delta;
      const high = Math.max(open, close) + Math.random() * vola * 0.8;
      const low = Math.min(open, close) - Math.random() * vola * 0.8;
      const vol = Math.floor(Math.random() * 850 + 150);

      // EMA 28 approximation smoothing
      const k = 2 / (28 + 1);
      ema = close * k + ema * (1 - k);

      current = close;
      const minsAgo = (totalBars - i) * (timeframe === "1m" ? 1 : timeframe === "5m" ? 5 : 15);
      const d = new Date(Date.now() - minsAgo * 60000);
      const timeStr = `${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;

      candles.push({
        time: timeStr,
        open: Number(open.toFixed(currentAsset.decimals)),
        high: Number(high.toFixed(currentAsset.decimals)),
        low: Number(low.toFixed(currentAsset.decimals)),
        close: Number(close.toFixed(currentAsset.decimals)),
        vol,
        ema: Number(ema.toFixed(currentAsset.decimals)),
      });
    }

    return candles;
  }, [currentAsset, timeframe]);

  // Draw Candlestick Canvas in Light Institutional Mode
  const drawChart = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    // Canvas background
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    if (candleData.length === 0) return;

    // Determine min and max prices
    let minP = Math.min(...candleData.map((c) => c.low));
    let maxP = Math.max(...candleData.map((c) => c.high));
    const pad = (maxP - minP) * 0.1 || 1;
    minP -= pad;
    maxP += pad;

    const chartHeight = height - 60; // Leave 60px for volume histogram & labels
    const maxVol = Math.max(...candleData.map((c) => c.vol)) || 1;

    // Draw horizontal grid lines in subtle #b2c8cd
    ctx.strokeStyle = "rgba(178, 200, 205, 0.4)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = (chartHeight / 4) * i + 10;
      ctx.beginPath();
      ctx.moveTo(40, y);
      ctx.lineTo(width - 50, y);
      ctx.stroke();

      // Price labels
      const priceVal = maxP - ((maxP - minP) / 4) * i;
      ctx.fillStyle = "#101912";
      ctx.font = "10px monospace";
      ctx.fillText(priceVal.toFixed(currentAsset.decimals), width - 45, y + 3);
    }

    // Candle layout
    const barSpacing = (width - 90) / candleData.length;
    const barWidth = Math.max(3, barSpacing * 0.65);

    // Draw EMA28 Line in Accent #8aa2b2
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

    // Draw Candles & Volume Bars
    candleData.forEach((c, idx) => {
      const x = 50 + idx * barSpacing;
      const isBull = c.close >= c.open;
      const candleColor = isBull ? "#6b9e75" : "#8aa2b2";

      const yOpen = 10 + ((maxP - c.open) / (maxP - minP)) * (chartHeight - 20);
      const yClose = 10 + ((maxP - c.close) / (maxP - minP)) * (chartHeight - 20);
      const yHigh = 10 + ((maxP - c.high) / (maxP - minP)) * (chartHeight - 20);
      const yLow = 10 + ((maxP - c.low) / (maxP - minP)) * (chartHeight - 20);

      // Wick
      ctx.strokeStyle = candleColor;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x + barWidth / 2, yHigh);
      ctx.lineTo(x + barWidth / 2, yLow);
      ctx.stroke();

      // Body
      ctx.fillStyle = candleColor;
      const bodyTop = Math.min(yOpen, yClose);
      const bodyHeight = Math.max(2, Math.abs(yClose - yOpen));
      ctx.fillRect(x, bodyTop, barWidth, bodyHeight);

      // Volume histogram bar (bottom 40px)
      const volHeight = (c.vol / maxVol) * 35;
      const volY = height - 20 - volHeight;
      ctx.fillStyle = isBull ? "rgba(107, 158, 117, 0.25)" : "rgba(138, 162, 178, 0.25)";
      ctx.fillRect(x, volY, barWidth, volHeight);

      // Time axis labels for every 6th bar
      if (idx % 6 === 0) {
        ctx.fillStyle = "#101912";
        ctx.font = "10px sans-serif";
        ctx.fillText(c.time, x, height - 5);
      }
    });

    // Last Price Line
    const last = candleData[candleData.length - 1];
    if (last) {
      const lastY = 10 + ((maxP - last.close) / (maxP - minP)) * (chartHeight - 20);
      ctx.strokeStyle = last.close >= last.open ? "rgba(107, 158, 117, 0.7)" : "rgba(138, 162, 178, 0.7)";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(50, lastY);
      ctx.lineTo(width - 50, lastY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Badge on right axis
      ctx.fillStyle = last.close >= last.open ? "#6b9e75" : "#8aa2b2";
      ctx.fillRect(width - 50, lastY - 9, 48, 18);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 10px monospace";
      ctx.fillText(last.close.toFixed(currentAsset.decimals), width - 46, lastY + 4);
    }
  }, [candleData, currentAsset]);

  // Redraw on candleData change
  useEffect(() => {
    drawChart();
  }, [drawChart]);

  // Handle Canvas Mousemove (Crosshair & Tooltip)
  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const width = canvas.width;
    const barSpacing = (width - 90) / candleData.length;
    const idx = Math.floor((mouseX - 50) / barSpacing);

    if (idx >= 0 && idx < candleData.length) {
      setHoveredCandle(candleData[idx]);
    } else {
      setHoveredCandle(null);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#f6f9f6] text-[#101912] selection:bg-[#b2c8cd]/40 selection:text-[#101912]">
      
      {/* ChainScope Navigation Sidebar */}
      {!hideSidebar && <Sidebar currentModule="walletwatch" />}

      {/* Main WalletWatch Terminal Area */}
      <div className="flex-1 flex flex-col min-w-0">

        {/* Executive Sub-Header Bar (Duplicate live market ticker removed) */}
        <header className="sticky top-0 z-40 bg-[#ffffff]/90 backdrop-blur-md border-b border-[#b2c8cd] shadow-xs">
          <div className="px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4">
            {/* Left: Brand */}
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-xl bg-[#6b9e75] flex items-center justify-center font-bold text-[#ffffff] text-sm shadow-xs shrink-0">$</div>
              <div>
                <div className="flex items-center space-x-2">
                  <span className="font-extrabold text-[#101912] text-base tracking-tight">ChainScope Whale Radar</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#b2c8cd]/20 text-[#101912] border border-[#b2c8cd] font-mono uppercase tracking-wider">INSTITUTIONAL RADAR</span>
                </div>
                <p className="text-[11px] text-[#8aa2b2] leading-tight">Real-Time On-Chain Whale Radar & Candlestick Terminal</p>
              </div>
            </div>

            {/* Right: Controls */}
            <div className="flex items-center space-x-2 text-xs shrink-0">
              {/* Node Active */}
              <div className="hidden sm:flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-[#f6f9f6] border border-[#b2c8cd] text-[#101912] text-[11px]">
                <span className="w-2 h-2 rounded-full bg-[#6b9e75] shrink-0"></span>
                <span className="font-mono">Node Active - 4s Polling</span>
              </div>

              {/* Alert Chime */}
              <button
                type="button"
                onClick={() => { setChimeEnabled(!chimeEnabled); if (!chimeEnabled) playChime(); }}
                className={`hidden sm:flex items-center space-x-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-all ${
                  chimeEnabled
                    ? "bg-[#ffffff] text-[#6b9e75] border-[#6b9e75]"
                    : "bg-[#f6f9f6] text-[#8aa2b2] border-[#b2c8cd]"
                }`}
              >
                {chimeEnabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
                <span>Alert Chime</span>
              </button>

              {/* Simulator Sandbox */}
              <button
                type="button"
                onClick={() => setSimModalOpen(true)}
                className="flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-[#f6f9f6] border border-[#b2c8cd] text-[#101912] hover:bg-[#b2c8cd]/20 text-[11px] font-semibold cursor-pointer transition-all"
              >
                <Zap className="w-3.5 h-3.5 text-[#6b9e75]" />
                <span>Simulator Sandbox</span>
              </button>

              {/* Unread Signals Interactive Pill */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsSignalsOpen((prev) => !prev)}
                  className="flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-[#6b9e75]/10 border border-[#6b9e75]/30 text-[#6b9e75] text-[11px] font-semibold cursor-pointer hover:bg-[#6b9e75]/20 transition-all"
                  aria-expanded={isSignalsOpen}
                  aria-label={`Unread Signals (${unreadCount})`}
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>Unread Signals</span>
                  {unreadCount > 0 ? (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#6b9e75] text-[#ffffff] font-bold text-[10px]">
                      {unreadCount}
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#b2c8cd]/30 text-[#101912] font-bold text-[10px]">
                      0
                    </span>
                  )}
                </button>

                {/* Unread Signals Popover Panel */}
                <UnreadSignalsPanel
                  isOpen={isSignalsOpen}
                  onClose={() => setIsSignalsOpen(false)}
                  signals={signals}
                  onMarkAllRead={handleMarkAllRead}
                  onToggleSignalRead={handleToggleRead}
                />
              </div>
            </div>
          </div>
        </header>

        {/* Dashboard Workspace */}
        <main className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl w-full mx-auto">
          
          {/* Top Hero Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            
            {/* Card 1: Total Monitored Capital */}
            <motion.button
              layoutId="dialog-metric-capital"
              type="button"
              onClick={() => setActiveMetricModal("capital")}
              className="text-left w-full group relative bg-[#ffffff] border border-[#b2c8cd] rounded-2xl p-5 space-y-2 shadow-xs cursor-pointer hover:border-[#6b9e75] transition-all focus:outline-none overflow-hidden"
              aria-label="View Total Monitored Capital Breakdown"
            >
              <Spotlight className="from-[#6b9e75]/15 via-[#b2c8cd]/10 to-transparent" size={240} />
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#8aa2b2] font-semibold uppercase tracking-wider group-hover:text-[#101912] transition-colors">
                  Total Monitored Capital
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#6b9e75]/10 text-[#6b9e75] border border-[#6b9e75]/30">
                  NET INFLOW ▲
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-black font-mono text-[#6b9e75] tracking-tight flex items-center">
                <span>$</span>
                <AnimatedNumber value={Math.round(totalMonitoredCapital)} />
              </div>
              <div className="flex items-center justify-between pt-0.5">
                <p className="text-[11px] text-[#8aa2b2] leading-tight">
                  Cumulative tracked high-value transactions
                </p>
                <span className="text-[10px] font-mono text-[#8aa2b2] group-hover:text-[#6b9e75] transition-colors flex items-center gap-0.5 shrink-0 ml-1">
                  Breakdown &rarr;
                </span>
              </div>
            </motion.button>

            {/* Card 2: Whale Signals Triggered */}
            <motion.button
              layoutId="dialog-metric-signals"
              type="button"
              onClick={() => setActiveMetricModal("signals")}
              className="text-left w-full group relative bg-[#ffffff] border border-[#b2c8cd] rounded-2xl p-5 space-y-2 shadow-xs cursor-pointer hover:border-[#6b9e75] transition-all focus:outline-none overflow-hidden"
              aria-label="View Whale Signals Triggered Breakdown"
            >
              <Spotlight className="from-[#6b9e75]/15 via-[#b2c8cd]/10 to-transparent" size={240} />
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#8aa2b2] font-semibold uppercase tracking-wider group-hover:text-[#101912] transition-colors">
                  Whale Signals Triggered
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#b2c8cd]/20 text-[#101912] border border-[#b2c8cd]">
                  REAL-TIME
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-black font-mono text-[#101912] tracking-tight">
                <SlidingNumber value={signals.length} />
              </div>
              <div className="flex items-center justify-between pt-0.5">
                <p className="text-[11px] text-[#8aa2b2] leading-tight">
                  Unread signals: {unreadCount}
                </p>
                <span className="text-[10px] font-mono text-[#8aa2b2] group-hover:text-[#6b9e75] transition-colors flex items-center gap-0.5 shrink-0 ml-1">
                  Live Stream &rarr;
                </span>
              </div>
            </motion.button>

            {/* Card 3: Watched Whale Entities */}
            <motion.button
              layoutId="dialog-metric-entities"
              type="button"
              onClick={() => setActiveMetricModal("entities")}
              className="text-left w-full group relative bg-[#ffffff] border border-[#b2c8cd] rounded-2xl p-5 space-y-2 shadow-xs cursor-pointer hover:border-[#6b9e75] transition-all focus:outline-none overflow-hidden"
              aria-label="View Watched Whale Entities Directory"
            >
              <Spotlight className="from-[#6b9e75]/15 via-[#b2c8cd]/10 to-transparent" size={240} />
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#8aa2b2] font-semibold uppercase tracking-wider group-hover:text-[#101912] transition-colors">
                  Watched Whale Entities
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#6b9e75]/10 text-[#6b9e75] border border-[#6b9e75]/30">
                  ACTIVE RADAR
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-black font-mono text-[#101912] tracking-tight">
                <SlidingNumber value={entities.length} />
              </div>
              <div className="flex items-center justify-between pt-0.5">
                <p className="text-[11px] text-[#8aa2b2] leading-tight">
                  Institutional funds &amp; smart money
                </p>
                <span className="text-[10px] font-mono text-[#8aa2b2] group-hover:text-[#6b9e75] transition-colors flex items-center gap-0.5 shrink-0 ml-1">
                  Directory &rarr;
                </span>
              </div>
            </motion.button>

            {/* Card 4: Peak Single Movement */}
            <motion.button
              layoutId="dialog-metric-peak"
              type="button"
              onClick={() => setActiveMetricModal("peak")}
              className="text-left w-full group relative bg-[#ffffff] border border-[#b2c8cd] rounded-2xl p-5 space-y-2 shadow-xs cursor-pointer hover:border-[#6b9e75] transition-all focus:outline-none overflow-hidden"
              aria-label="View Peak Single Movement Forensics"
            >
              <Spotlight className="from-[#6b9e75]/15 via-[#b2c8cd]/10 to-transparent" size={240} />
              <BorderTrail size={80} className="bg-gradient-to-r from-transparent via-[#6b9e75] to-transparent" />
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#8aa2b2] font-semibold uppercase tracking-wider group-hover:text-[#101912] transition-colors">
                  Peak Single Movement
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#6b9e75]/10 text-[#6b9e75] border border-[#6b9e75]/30">
                  MEGA WHALE ★
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-black font-mono text-[#101912] tracking-tight">
                {formatUsd(peakMovement.amount)}
              </div>
              <div className="flex items-center justify-between pt-0.5">
                <p className="text-[11px] text-[#8aa2b2] leading-tight">
                  Asset: {peakMovement.asset}
                </p>
                <span className="text-[10px] font-mono text-[#8aa2b2] group-hover:text-[#6b9e75] transition-colors flex items-center gap-0.5 shrink-0 ml-1">
                  Forensics &rarr;
                </span>
              </div>
            </motion.button>

          </div>

          {/* Interactive Candlestick Charting Terminal */}
          <div className="bg-[#ffffff] border border-[#b2c8cd] rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
            
            {/* Terminal Top Details Header */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#b2c8cd]">
              <div className="space-y-1">
                <div className="flex items-center space-x-2">
                  <span className="px-2.5 py-0.5 rounded-lg bg-[#b2c8cd]/20 text-[#101912] border border-[#b2c8cd] font-mono font-bold text-xs">
                    {currentAsset.badge}
                  </span>
                  <h2 className="text-lg font-bold text-[#101912] tracking-tight">
                    {currentAsset.name}
                  </h2>
                </div>
                <div className="text-xs text-[#8aa2b2] font-mono flex flex-wrap items-center gap-2 sm:gap-3">
                  <span>Price: <b className="text-[#101912]">${currentAsset.basePrice}</b></span>
                  <span className={currentAsset.change24h >= 0 ? "text-[#6b9e75] font-bold" : "text-[#8aa2b2] font-bold"}>
                    {currentAsset.change24h >= 0 ? "+" : ""}{currentAsset.change24h}%
                  </span>
                  <span className="text-[#b2c8cd]">|</span>
                  <span>24h Vol: <b className="text-[#101912]">{currentAsset.vol24h}</b></span>
                  <span className="text-[#b2c8cd]">|</span>
                  <span>24h High: <b className="text-[#101912]">${currentAsset.high24h}</b></span>
                  <span className="text-[#b2c8cd]">|</span>
                  <span>24h Low: <b className="text-[#101912]">${currentAsset.low24h}</b></span>
                </div>
              </div>

              {/* Timeframe Selectors & Symbol Search */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Timeframes */}
                <div className="flex items-center bg-[#f6f9f6] p-1 rounded-xl border border-[#b2c8cd] text-xs font-semibold">
                  {["1m", "5m", "15m", "1h", "4h", "1D"].map((tf) => (
                    <button
                      type="button"
                      key={tf}
                      onClick={() => setTimeframe(tf)}
                      className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                        timeframe === tf ? "bg-[#6b9e75] text-[#ffffff]" : "text-[#101912] hover:bg-[#b2c8cd]/20"
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>

                {/* Symbol Search Bar */}
                <div className="flex items-center bg-[#f6f9f6] border border-[#b2c8cd] rounded-xl p-1 text-xs">
                  <input
                    type="text"
                    placeholder="Symbol (e.g. TSLA)"
                    value={symbolInput}
                    onChange={(e) => setSymbolInput(e.target.value.toUpperCase())}
                    className="bg-transparent px-2.5 py-1 text-[#101912] focus:outline-none font-mono w-28 uppercase placeholder-[#8aa2b2]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (symbolInput && ASSET_REGISTRY[symbolInput]) {
                        setActiveAsset(symbolInput);
                        setSymbolInput("");
                      } else if (symbolInput) {
                        alert(`Symbol ${symbolInput} loaded in terminal view.`);
                        setSymbolInput("");
                      }
                    }}
                    className="px-3 py-1 rounded-lg bg-[#6b9e75] text-[#ffffff] font-bold transition-colors cursor-pointer"
                  >
                    Load
                  </button>
                </div>
              </div>
            </div>

            {/* Multi-Asset Quick Tabs */}
            <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 text-xs font-mono scrollbar-none">
              {["USDT", "WETH", "USDC", "BTC", "SOL", "COIN", "NVDA", "SPY", "DXY"].map((assetKey) => (
                <button
                  type="button"
                  key={assetKey}
                  onClick={() => setActiveAsset(assetKey)}
                  className={`px-3 py-1.5 rounded-xl font-bold transition-all shrink-0 cursor-pointer ${
                    activeAsset === assetKey
                      ? "bg-[#6b9e75] text-[#ffffff] border border-[#6b9e75] shadow-xs"
                      : "bg-[#f6f9f6] text-[#101912] hover:bg-[#b2c8cd]/20 border border-[#b2c8cd]"
                  }`}
                >
                  {assetKey}
                </button>
              ))}
            </div>

            {/* Candlestick Chart Canvas Viewport */}
            <div className="relative w-full h-[340px] bg-[#ffffff] rounded-2xl border border-[#b2c8cd] overflow-hidden">
              <canvas
                ref={canvasRef}
                width={900}
                height={340}
                onMouseMove={handleCanvasMouseMove}
                onMouseLeave={() => setHoveredCandle(null)}
                className="w-full h-full block cursor-crosshair"
              />

              {/* Hover Crosshair Tooltip */}
              {hoveredCandle && (
                <div className="absolute top-3 left-4 bg-[#ffffff]/95 border border-[#b2c8cd] rounded-xl p-2.5 text-[11px] font-mono text-[#101912] shadow-md pointer-events-none space-x-3 flex items-center">
                  <span>Time: <b className="text-[#101912]">{hoveredCandle.time}</b></span>
                  <span>O: <b className="text-[#101912]">${hoveredCandle.open}</b></span>
                  <span>H: <b className="text-[#6b9e75]">${hoveredCandle.high}</b></span>
                  <span>L: <b className="text-[#8aa2b2]">${hoveredCandle.low}</b></span>
                  <span>C: <b className="text-[#101912]">${hoveredCandle.close}</b></span>
                  <span>EMA28: <b className="text-[#8aa2b2]">${hoveredCandle.ema}</b></span>
                </div>
              )}

              {/* Watermark Branding */}
              <div className="absolute bottom-3 left-4 text-[10px] text-[#8aa2b2] font-mono pointer-events-none">
                ChainScope / Institutional Terminal • EMA 28 Overlay Active
              </div>
            </div>

          </div>

          {/* Dual Column Layout: Form Panel (Left) & Real-Time Tape (Right) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            
            {/* "ADD WATCHED WHALE ENTITY" INPUT PANEL */}
            <div className="lg:col-span-5 bg-[#ffffff] border border-[#b2c8cd] rounded-3xl p-6 shadow-xs space-y-5">
              <div className="flex items-center space-x-2.5 pb-3 border-b border-[#b2c8cd]">
                <div className="w-8 h-8 rounded-xl bg-[#6b9e75]/15 text-[#6b9e75] flex items-center justify-center">
                  <Plus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-[#101912] text-base">Add Watched Whale Entity</h3>
                  <p className="text-xs text-[#8aa2b2]">Configure alert rules &amp; minimum movement triggers</p>
                </div>
              </div>

              {formSuccess && (
                <div className="p-3 rounded-xl bg-[#6b9e75]/10 border border-[#6b9e75]/30 text-[#6b9e75] text-xs font-semibold flex items-center space-x-2">
                  <Check className="w-4 h-4" />
                  <span>{formSuccess}</span>
                </div>
              )}

              <form onSubmit={handleAddEntity} className="space-y-4 text-xs">
                {/* Address Input */}
                <div className="space-y-1.5">
                  <label className="font-semibold text-[#101912]">Wallet / Contract Address</label>
                  <input
                    type="text"
                    required
                    placeholder="0x... 42-char EVM Address"
                    value={formAddress}
                    onChange={(e) => setFormAddress(e.target.value)}
                    className="w-full bg-[#f6f9f6] border border-[#b2c8cd] rounded-xl px-3.5 py-2.5 text-[#101912] placeholder-[#8aa2b2] font-mono focus:outline-none focus:border-[#6b9e75]"
                  />
                </div>

                {/* Entity Name / Label */}
                <div className="space-y-1.5">
                  <label className="font-semibold text-[#101912]">Entity Name / Label</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Binance Institutional #1 / Wintermute MM"
                    value={formLabel}
                    onChange={(e) => setFormLabel(e.target.value)}
                    className="w-full bg-[#f6f9f6] border border-[#b2c8cd] rounded-xl px-3.5 py-2.5 text-[#101912] placeholder-[#8aa2b2] focus:outline-none focus:border-[#6b9e75]"
                  />
                </div>

                {/* Alert Threshold (Min USD) & Quick Pills */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="font-semibold text-[#101912]">Alert Threshold (Min USD)</label>
                    <span className="font-mono text-[#6b9e75] font-bold">{formatUsd(formThreshold)}</span>
                  </div>
                  <input
                    type="number"
                    min={1000}
                    step={1000}
                    value={formThreshold}
                    onChange={(e) => setFormThreshold(Number(e.target.value))}
                    className="w-full bg-[#f6f9f6] border border-[#b2c8cd] rounded-xl px-3.5 py-2 text-[#101912] font-mono focus:outline-none focus:border-[#6b9e75]"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {[10000, 50000, 100000, 500000, 1000000].map((th) => (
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
                        {formatUsd(th)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Asset Whitelist Tag Pills */}
                <div className="space-y-1.5">
                  <label className="font-semibold text-[#101912]">Asset Whitelist</label>
                  <div className="flex flex-wrap gap-2">
                    {["USDC", "WETH", "USDT", "WBTC"].map((tok) => {
                      const selected = formTokens.includes(tok);
                      return (
                        <button
                          key={tok}
                          type="button"
                          onClick={() => {
                            if (selected) {
                              setFormTokens(formTokens.filter((t) => t !== tok));
                            } else {
                              setFormTokens([...formTokens, tok]);
                            }
                          }}
                          className={`px-3 py-1 rounded-xl text-xs font-mono transition-all cursor-pointer ${
                            selected
                              ? "bg-[#6b9e75] text-[#ffffff] border border-[#6b9e75] font-bold"
                              : "bg-[#f6f9f6] text-[#101912] border border-[#b2c8cd] hover:bg-[#b2c8cd]/20"
                          }`}
                        >
                          + {tok}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Event Type Checkboxes */}
                <div className="space-y-1.5">
                  <label className="font-semibold text-[#101912]">Event Types</label>
                  <div className="flex items-center space-x-4">
                    {[
                      { key: "SWAP", label: "Swaps" },
                      { key: "TRANSFER", label: "Transfers" },
                      { key: "POOL", label: "Pools" },
                    ].map((item) => {
                      const checked = formEvents.includes(item.key);
                      return (
                        <label key={item.key} className="flex items-center space-x-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) setFormEvents([...formEvents, item.key]);
                              else setFormEvents(formEvents.filter((k) => k !== item.key));
                            }}
                            className="rounded border-[#b2c8cd] text-[#6b9e75] focus:ring-0 bg-[#f6f9f6]"
                          />
                          <span className="text-[#101912]">{item.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Primary Submit Button */}
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-[#6b9e75] hover:bg-[#6b9e75]/90 text-[#ffffff] font-bold text-sm shadow-xs transition-all cursor-pointer"
                >
                  &rarr; Start Tracking Entity
                </button>
              </form>

              {/* Current Tracked Entities List */}
              <div className="pt-3 border-t border-[#b2c8cd] space-y-2">
                <div className="text-xs font-semibold text-[#8aa2b2] uppercase tracking-wider flex justify-between">
                  <span>Tracked Entities</span>
                  <span className="text-[#6b9e75]">{entities.length} Active</span>
                </div>
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {entities.map((e) => (
                    <div
                      key={e.id}
                      className="bg-[#f6f9f6] p-3 rounded-xl border border-[#b2c8cd] flex items-center justify-between text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="font-bold text-[#101912]">{e.label}</div>
                        <div className="font-mono text-[11px] text-[#8aa2b2]">{truncate(e.address, 6, 6)}</div>
                        <div className="text-[10px] text-[#6b9e75]">Min: {formatUsd(e.minThreshold)}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveEntity(e.id)}
                        className="text-[#8aa2b2] hover:text-[#101912] p-1 rounded-lg transition-colors cursor-pointer"
                        title="Remove from radar"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

            </div>

            {/* REAL-TIME WHALE ORDER STREAM */}
            <div className="lg:col-span-7 bg-[#ffffff] border border-[#b2c8cd] rounded-3xl p-6 shadow-xs space-y-4">
              
              {/* Tape Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#b2c8cd]">
                <div className="space-y-0.5">
                  <div className="flex items-center space-x-2">
                    <Activity className="w-5 h-5 text-[#6b9e75]" />
                    <h3 className="font-bold text-[#101912] text-base">
                      Real-Time Whale Order Stream (Live Tape)
                    </h3>
                  </div>
                  <p className="text-xs text-[#8aa2b2]">
                    High-value on-chain movements filtered by whale threshold
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#6b9e75]/10 text-[#6b9e75] border border-[#6b9e75]/30 text-xs font-mono font-semibold self-start sm:self-auto">
                  {signals.length} signals recorded
                </span>
              </div>

              {/* Quick Action Controls Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-2xl bg-[#f6f9f6] border border-[#b2c8cd] text-xs">
                
                <div className="flex items-center space-x-3">
                  {/* Unread Only Checkbox */}
                  <label className="flex items-center space-x-1.5 cursor-pointer font-medium text-[#101912]">
                    <input
                      type="checkbox"
                      checked={unreadOnly}
                      onChange={(e) => setUnreadOnly(e.target.checked)}
                      className="rounded border-[#b2c8cd] text-[#6b9e75] focus:ring-0 bg-[#ffffff]"
                    />
                    <span>Unread only</span>
                  </label>

                  {/* All Wallets Dropdown Filter */}
                  <select
                    value={walletFilter}
                    onChange={(e) => setWalletFilter(e.target.value)}
                    className="bg-[#ffffff] border border-[#b2c8cd] text-[#101912] rounded-lg px-2.5 py-1 text-xs focus:outline-none"
                  >
                    <option value="ALL">All Wallets</option>
                    {entities.map((ent) => (
                      <option key={ent.id} value={ent.address}>
                        {ent.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center space-x-2">
                  {/* Mark All Read Button */}
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="px-2.5 py-1 rounded-lg bg-[#ffffff] border border-[#b2c8cd] hover:bg-[#b2c8cd]/20 text-[#101912] font-semibold transition-colors cursor-pointer"
                  >
                    Mark All Read
                  </button>

                  {/* Export Tools */}
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="px-2.5 py-1 rounded-lg bg-[#ffffff] border border-[#b2c8cd] hover:bg-[#b2c8cd]/20 text-[#6b9e75] font-semibold flex items-center space-x-1 transition-colors cursor-pointer"
                    title="Export as CSV"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="px-2.5 py-1 rounded-lg bg-[#ffffff] border border-[#b2c8cd] hover:bg-[#b2c8cd]/20 text-[#8aa2b2] font-semibold flex items-center space-x-1 transition-colors cursor-pointer"
                    title="Export as JSON"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>JSON</span>
                  </button>
                </div>

              </div>

              {/* Streaming Order Tape Items */}
              <div className="space-y-2.5 max-h-[580px] overflow-y-auto pr-1">
                {displayedSignals.length === 0 ? (
                  <div className="text-center py-12 text-[#8aa2b2] text-xs">
                    No signals found matching current filter rules.
                  </div>
                ) : (
                  displayedSignals.map((sig) => {
                    return (
                      <div
                        key={sig.id}
                        onClick={() => handleToggleRead(sig.id)}
                        className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                          sig.isRead
                            ? "bg-[#ffffff] border-[#b2c8cd] hover:bg-[#f6f9f6]"
                            : "bg-[#f6f9f6] border-[#6b9e75] shadow-xs"
                        }`}
                      >
                        <div className="flex items-start space-x-3">
                          {/* Unread Indicator */}
                          <div className="pt-1">
                            <span
                              className={`w-2 h-2 rounded-full block ${
                                sig.isRead ? "bg-[#b2c8cd]" : "bg-[#6b9e75]"
                              }`}
                            />
                          </div>

                          {/* Event Tag & Details */}
                          <div className="space-y-1">
                            <div className="flex items-center space-x-2">
                              {/* Event Type Badge */}
                              <span
                                className={`px-2 py-0.5 rounded-md font-bold text-[10px] font-mono ${
                                  sig.eventType === "SWAP"
                                    ? "bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30"
                                    : sig.eventType === "TRANSFER"
                                    ? "bg-[#b2c8cd]/30 text-[#101912] border border-[#b2c8cd]"
                                    : "bg-[#8aa2b2]/20 text-[#101912] border border-[#8aa2b2]/40"
                                }`}
                              >
                                {sig.eventType}
                              </span>

                              {/* Entity Label */}
                              <span className="font-bold text-[#101912] text-xs">
                                {sig.entityLabel}
                              </span>

                              {/* Token Badge */}
                              <span className="px-1.5 py-0.2 rounded bg-[#f6f9f6] border border-[#b2c8cd] text-[#101912] font-mono text-[10px]">
                                {sig.token}
                              </span>
                            </div>

                            {/* Tx Hash Deep Link */}
                            <div className="flex items-center space-x-2 text-[11px] font-mono text-[#8aa2b2]">
                              <span>{sig.tokenAmount}</span>
                              <span>•</span>
                              <a
                                href={sig.explorerUrl || (sig.address.startsWith("0x") ? `https://etherscan.io/tx/${sig.txHash}` : `https://solscan.io/tx/${sig.txHash}`)}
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

                        {/* Right: Value, Time & Profile Button */}
                        <div className="flex items-center space-x-3 shrink-0">
                          <div className="text-right">
                            <div className="font-mono font-black text-sm text-[#6b9e75]">
                              +{formatUsd(sig.amountUsd)}
                            </div>
                            <div className="text-[10px] text-[#8aa2b2]" suppressHydrationWarning>
                              {formatRelativeTime(sig.timestamp, null, nowMs || undefined)}
                            </div>
                          </div>

                          {/* Profile Button */}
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
                    );
                  })
                )}
              </div>

            </div>

          </div>

          {/* Watchlist + Activity Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

            {/* Left: Active Monitored Watchlist */}
            <div className="lg:col-span-5 bg-[#ffffff] border border-[#b2c8cd] rounded-3xl p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between pb-3 border-b border-[#b2c8cd]">
                <div className="flex items-center space-x-2">
                  <div className="w-7 h-7 rounded-lg bg-[#6b9e75]/15 text-[#6b9e75] flex items-center justify-center">
                    <Layers className="w-4 h-4" />
                  </div>
                  <h3 className="font-bold text-[#101912] text-sm">Active Monitored Watchlist</h3>
                </div>
                <span className="w-6 h-6 rounded-full bg-[#6b9e75] text-[#ffffff] text-xs font-black flex items-center justify-center">{entities.length}</span>
              </div>

              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {entities.map((ent) => {
                  const avatarLetter = ent.label.charAt(0).toUpperCase();
                  return (
                    <div key={ent.id} className="bg-[#f6f9f6] border border-[#b2c8cd] rounded-2xl p-3.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <div className="w-7 h-7 rounded-full bg-[#6b9e75] flex items-center justify-center text-[#ffffff] text-xs font-black shrink-0">{avatarLetter}</div>
                          <span className="font-bold text-[#101912] text-sm">{ent.label}</span>
                        </div>
                        <div className="flex items-center space-x-1">
                          <button type="button" onClick={handleExportCsv} className="px-2 py-0.5 rounded-lg bg-[#ffffff] border border-[#b2c8cd] text-[#101912] text-[10px] font-semibold cursor-pointer">CSV</button>
                          <button type="button" onClick={() => handleRemoveEntity(ent.id)} className="px-2 py-0.5 rounded-lg bg-[#ffffff] border border-[#b2c8cd] text-[#8aa2b2] hover:text-[#101912] text-[10px] font-semibold cursor-pointer">Remove</button>
                        </div>
                      </div>
                      <div className="flex items-center space-x-1.5">
                        <span className="font-mono text-[11px] text-[#8aa2b2] truncate">{truncate(ent.address, 10, 10)}</span>
                      </div>
                      <div className="flex items-center space-x-2 text-[10px]">
                        <span className="text-[#6b9e75] font-semibold">&ge; {formatUsd(ent.minThreshold)} · Tokens: {ent.tokens.join(", ")}</span>
                      </div>
                      <div>
                        <span className="px-2 py-0.5 rounded-full bg-[#6b9e75]/10 border border-[#6b9e75]/20 text-[#6b9e75] text-[10px] font-semibold">All activity monitored</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right: Activity Breakdown & Capital Allocation */}
            <div className="lg:col-span-7 bg-[#ffffff] border border-[#b2c8cd] rounded-3xl p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#b2c8cd]">
                <div className="flex items-center space-x-2">
                  <TrendingUp className="w-5 h-5 text-[#6b9e75]" />
                  <h3 className="font-bold text-[#101912] text-sm">Activity Breakdown &amp; Capital Allocation</h3>
                </div>
                <span className="text-[11px] text-[#8aa2b2] font-semibold">Click any asset below to open its chart</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Activity by Order Type */}
                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-[#101912] uppercase tracking-wider">Activity by Order Type</h4>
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
                      <tr className="hover:bg-[#f6f9f6] transition-colors">
                        <td className="py-2.5 font-semibold text-[#101912]">Swaps (DEX)</td>
                        <td className="py-2.5 text-right text-[#8aa2b2]">17</td>
                        <td className="py-2.5 text-right font-mono font-bold text-[#6b9e75]">$2,198,000</td>
                        <td className="py-2.5 text-right text-[#101912] font-semibold">95.6%</td>
                      </tr>
                      <tr className="hover:bg-[#f6f9f6] transition-colors">
                        <td className="py-2.5 font-semibold text-[#101912]">Transfers</td>
                        <td className="py-2.5 text-right text-[#8aa2b2]">16</td>
                        <td className="py-2.5 text-right font-mono font-bold text-[#6b9e75]">$100,277</td>
                        <td className="py-2.5 text-right text-[#101912] font-semibold">4.4%</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Token Asset Volume Leaderboard */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-[#101912] uppercase tracking-wider">Token Asset Volume</h4>
                    <button type="button" onClick={() => setActiveAsset("WETH")} className="text-[10px] text-[#8aa2b2] hover:text-[#101912] font-semibold cursor-pointer">Open Chart</button>
                  </div>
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
                      {[
                        { rank: 1, asset: "WETH", count: 4, amount: "$960,000", share: "41.8%" },
                        { rank: 2, asset: "USDC", count: 9, amount: "$780,000", share: "33.9%" },
                        { rank: 3, asset: "USDT", count: 4, amount: "$325,276", share: "14.2%" },
                        { rank: 4, asset: "ETH",  count: 2, amount: "$268,000", share: "9.1%" },
                        { rank: 5, asset: "SOL",  count: 1, amount: "$25,000",  share: "1.1%" },
                      ].map((row) => (
                        <tr key={row.rank} className="hover:bg-[#f6f9f6] transition-colors cursor-pointer" onClick={() => { if (ASSET_REGISTRY[row.asset]) setActiveAsset(row.asset); }}>
                          <td className="py-2 font-mono">
                            <span className="text-[#8aa2b2] mr-1.5">{row.rank}</span>
                            <span className="font-bold text-[#101912]">{row.asset}</span>
                          </td>
                          <td className="py-2 text-right text-[#8aa2b2]">{row.count}</td>
                          <td className="py-2 text-right font-mono font-bold text-[#6b9e75]">{row.amount}</td>
                          <td className="py-2 text-right text-[#101912] font-semibold">{row.share}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

          </div>

        </main>

        {/* Footer */}
        <footer className="border-t border-[#b2c8cd] bg-[#ffffff] py-5 text-center text-xs text-[#8aa2b2]">
          <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
            <span>ChainScope OS • Institutional Whale Radar &amp; Market Charts</span>
            <span>WebSocket Live Tape &amp; JSON-RPC Engine Active</span>
          </div>
        </footer>

      </div>

      {/* Simulator Sandbox Modal */}
      {simModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#101912]/50 backdrop-blur-xs p-4">
          <div className="bg-[#ffffff] border border-[#b2c8cd] rounded-3xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#b2c8cd] pb-3">
              <div className="flex items-center space-x-2">
                <Zap className="w-5 h-5 text-[#6b9e75]" />
                <h3 className="font-bold text-[#101912] text-base">Simulator Sandbox</h3>
              </div>
              <button
                type="button"
                onClick={() => setSimModalOpen(false)}
                className="text-[#8aa2b2] hover:text-[#101912] text-lg font-bold p-1 cursor-pointer"
              >
                &times;
              </button>
            </div>

            <div className="text-xs text-[#101912] space-y-3">
              <p className="text-[#8aa2b2]">Inject a synthetic high-volume whale transaction to test alert triggers and tape feeds.</p>

              <div className="space-y-1.5">
                <label className="font-semibold text-[#101912]">Select Asset</label>
                <select
                  value={simAsset}
                  onChange={(e) => setSimAsset(e.target.value)}
                  className="w-full bg-[#f6f9f6] border border-[#b2c8cd] rounded-xl p-2.5 text-[#101912] focus:outline-none"
                >
                  <option value="WETH">WETH (Wrapped Ether)</option>
                  <option value="USDC">USDC (USD Coin)</option>
                  <option value="USDT">USDT (Tether USD)</option>
                  <option value="WBTC">WBTC (Wrapped Bitcoin)</option>
                  <option value="SOL">SOL (Solana)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="font-semibold text-[#101912]">Transaction USD Value</label>
                <input
                  type="number"
                  value={simAmount}
                  onChange={(e) => setSimAmount(Number(e.target.value))}
                  className="w-full bg-[#f6f9f6] border border-[#b2c8cd] rounded-xl p-2.5 text-[#101912] font-mono focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-semibold text-[#101912]">Event Action</label>
                <div className="flex space-x-2">
                  {(["SWAP", "TRANSFER", "POOL"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setSimType(t)}
                      className={`flex-1 py-1.5 rounded-lg font-mono text-xs cursor-pointer ${
                        simType === t ? "bg-[#6b9e75] text-[#ffffff] font-bold" : "bg-[#f6f9f6] text-[#101912] border border-[#b2c8cd]"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-2 flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setSimModalOpen(false)}
                className="px-4 py-2 bg-[#f6f9f6] hover:bg-[#b2c8cd]/20 border border-[#b2c8cd] text-[#101912] rounded-xl text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleTriggerSim}
                className="px-4 py-2 bg-[#6b9e75] hover:bg-[#6b9e75]/90 text-[#ffffff] rounded-xl text-xs font-semibold cursor-pointer shadow-xs"
              >
                Inject Whale Signal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Metric Breakdown Modal */}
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
