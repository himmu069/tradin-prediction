"use client";

import { Flame } from "lucide-react";
import { useLivePrices, formatTickerPrice, formatTickerChange } from "@/utils/useLivePrices";

interface GlobalLiveTickerProps {
  onSelectAsset?: (asset: string) => void;
  activeAsset?: string;
}

export function GlobalLiveTicker({ onSelectAsset, activeAsset }: GlobalLiveTickerProps) {
  const { prices, wsStatus, refreshPrices } = useLivePrices();

  const btcChange = formatTickerChange(prices.BTC.change24h);
  const ethChange = formatTickerChange(prices.ETH.change24h);
  const solChange = formatTickerChange(prices.SOL.change24h);
  const usdtChange = formatTickerChange(prices.USDT.change24h);

  const getTickPulseClass = (tickDirection: "up" | "down" | null) => {
    if (tickDirection === "up") {
      return "text-emerald-300 bg-emerald-500/20 px-1 rounded transition-colors duration-200 ring-1 ring-emerald-500/30";
    }
    if (tickDirection === "down") {
      return "text-rose-300 bg-rose-500/20 px-1 rounded transition-colors duration-200 ring-1 ring-rose-500/30";
    }
    return "text-white transition-colors duration-500";
  };

  return (
    <div className="bg-[#090713] border-b border-purple-900/30 px-4 py-1.5 flex items-center justify-between text-xs font-mono overflow-x-auto scrollbar-none gap-4">
      {/* Live Market Feeds */}
      <div className="flex items-center space-x-4 shrink-0">
        <div className="inline-flex items-center space-x-1.5 px-2 py-0.5 rounded-md bg-purple-500/15 text-purple-300 border border-purple-500/30 font-bold uppercase text-[11px] shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-pulse" />
          <span>LIVE MARKET</span>
        </div>

        {/* BTC/USD */}
        <button
          type="button"
          onClick={() => onSelectAsset?.("BTC")}
          className={`flex items-center space-x-1.5 hover:text-white shrink-0 transition-colors cursor-pointer ${
            activeAsset === "BTC" ? "text-purple-300 font-bold" : ""
          }`}
          title="Bitcoin (BTC / USD)"
        >
          <span className="text-slate-400">BTC/USD</span>
          <span className={`font-bold font-mono ${getTickPulseClass(prices.BTC.tickDirection)}`}>
            {formatTickerPrice("BTC", prices.BTC.price)}
          </span>
          <span
            className={`font-bold font-mono ${
              btcChange.isPositive ? "text-emerald-400" : "text-rose-400"
            }`}
          >
            {btcChange.text}
          </span>
        </button>

        {/* ETH/USD */}
        <button
          type="button"
          onClick={() => onSelectAsset?.("WETH")}
          className={`flex items-center space-x-1.5 hover:text-white shrink-0 transition-colors cursor-pointer ${
            activeAsset === "WETH" ? "text-purple-300 font-bold" : ""
          }`}
          title="Ethereum (ETH / USD)"
        >
          <span className="text-slate-400">ETH/USD</span>
          <span className={`font-bold font-mono ${getTickPulseClass(prices.ETH.tickDirection)}`}>
            {formatTickerPrice("ETH", prices.ETH.price)}
          </span>
          <span
            className={`font-bold font-mono ${
              ethChange.isPositive ? "text-emerald-400" : "text-rose-400"
            }`}
          >
            {ethChange.text}
          </span>
        </button>

        {/* SOL/USD */}
        <button
          type="button"
          onClick={() => onSelectAsset?.("SOL")}
          className={`flex items-center space-x-1.5 hover:text-white shrink-0 transition-colors cursor-pointer ${
            activeAsset === "SOL" ? "text-purple-300 font-bold" : ""
          }`}
          title="Solana (SOL / USD)"
        >
          <span className="text-slate-400">SOL/USD</span>
          <span className={`font-bold font-mono ${getTickPulseClass(prices.SOL.tickDirection)}`}>
            {formatTickerPrice("SOL", prices.SOL.price)}
          </span>
          <span
            className={`font-bold font-mono ${
              solChange.isPositive ? "text-emerald-400" : "text-rose-400"
            }`}
          >
            {solChange.text}
          </span>
        </button>

        {/* USDT */}
        <button
          type="button"
          onClick={() => onSelectAsset?.("USDT")}
          className={`flex items-center space-x-1.5 hover:text-white shrink-0 transition-colors cursor-pointer ${
            activeAsset === "USDT" ? "text-purple-300 font-bold" : ""
          }`}
          title="Tether (USDT / USD Peg)"
        >
          <span className="text-slate-400">USDT</span>
          <span className={`font-bold font-mono ${getTickPulseClass(prices.USDT.tickDirection)}`}>
            {formatTickerPrice("USDT", prices.USDT.price)}
          </span>
          <span
            className={`font-bold font-mono ${
              usdtChange.isPositive ? "text-emerald-400" : "text-rose-400"
            }`}
          >
            {usdtChange.text}
          </span>
        </button>
      </div>

      {/* Right: Network Gas & Engine Stats */}
      <div className="flex items-center space-x-4 shrink-0 text-slate-400">
        <span className="flex items-center space-x-1">
          <Flame className="w-3.5 h-3.5 text-amber-400" />
          <span>
            ETH Gas: <strong className="text-white">12 Gwei</strong>
          </span>
        </span>
        <span className="hidden sm:inline text-slate-600">|</span>
        <span className="hidden sm:inline">
          SOL TPS: <strong className="text-white">2,841</strong>
        </span>
        <span className="hidden sm:inline text-slate-600">|</span>

        {/* Dynamic WebSocket Connection Status */}
        {wsStatus === "connected" && (
          <span
            className="text-emerald-400 font-semibold flex items-center space-x-1.5"
            title="Connected to Binance Spot Mini-Ticker WebSocket"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>WebSocket: Live</span>
          </span>
        )}
        {wsStatus === "connecting" && (
          <span
            className="text-amber-400 font-semibold flex items-center space-x-1.5"
            title="Connecting to Binance WebSocket stream..."
          >
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
            <span>WebSocket: Connecting...</span>
          </span>
        )}
        {(wsStatus === "fallback" || wsStatus === "disconnected") && (
          <button
            type="button"
            onClick={refreshPrices}
            className="text-cyan-400 font-semibold flex items-center space-x-1.5 cursor-pointer hover:underline"
            title="WebSocket fallback: polling live Binance REST feed every 10s. Click to refresh now."
          >
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
            <span>REST Feed: Active</span>
          </button>
        )}
      </div>
    </div>
  );
}

export default GlobalLiveTicker;
