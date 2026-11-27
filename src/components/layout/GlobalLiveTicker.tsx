"use client";

import { useLivePrices, formatTickerChange } from "@/utils/useLivePrices";
import { SlidingNumber } from "@/components/motion-primitives/sliding-number";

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
      return "text-[#6b9e75] bg-[#6b9e75]/10 px-1 rounded ring-1 ring-[#6b9e75]/30";
    }
    if (tickDirection === "down") {
      return "text-[#8aa2b2] bg-[#8aa2b2]/10 px-1 rounded ring-1 ring-[#8aa2b2]/30";
    }
    return "text-[#101912]";
  };

  return (
    <div className="bg-[#ffffff]/90 backdrop-blur-md border-b border-[#b2c8cd] px-4 py-1.5 flex items-center justify-between text-xs font-mono overflow-x-auto scrollbar-none gap-4">
      {/* Live Market Feeds */}
      <div className="flex items-center space-x-4 shrink-0">
        <div className="inline-flex items-center space-x-1.5 px-2 py-0.5 rounded-md bg-[#6b9e75]/10 text-[#6b9e75] border border-[#6b9e75]/30 font-bold uppercase text-[11px] shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-[#6b9e75]" />
          <span>LIVE MARKET</span>
        </div>

        {/* BTC/USD */}
        <button
          type="button"
          onClick={() => onSelectAsset?.("BTC")}
          className={`flex items-center space-x-1.5 hover:text-[#6b9e75] shrink-0 transition-colors cursor-pointer ${
            activeAsset === "BTC" ? "text-[#6b9e75] font-bold" : ""
          }`}
          title="Bitcoin (BTC / USD)"
        >
          <span className="text-[#8aa2b2]">BTC/USD</span>
          <span className={`font-bold font-mono inline-flex items-center ${getTickPulseClass(prices.BTC.tickDirection)}`}>
            {prices.BTC.lastUpdated > 0 ? (
              <>
                <span>$</span>
                <SlidingNumber value={Math.round(prices.BTC.price)} />
              </>
            ) : (
              <span>...</span>
            )}
          </span>
          {prices.BTC.lastUpdated > 0 && (
            <span
              className={`font-bold font-mono ${
                btcChange.isPositive ? "text-[#6b9e75]" : "text-[#8aa2b2]"
              }`}
            >
              {btcChange.text}
            </span>
          )}
        </button>

        {/* ETH/USD */}
        <button
          type="button"
          onClick={() => onSelectAsset?.("WETH")}
          className={`flex items-center space-x-1.5 hover:text-[#6b9e75] shrink-0 transition-colors cursor-pointer ${
            activeAsset === "WETH" ? "text-[#6b9e75] font-bold" : ""
          }`}
          title="Ethereum (ETH / USD)"
        >
          <span className="text-[#8aa2b2]">ETH/USD</span>
          <span className={`font-bold font-mono inline-flex items-center ${getTickPulseClass(prices.ETH.tickDirection)}`}>
            {prices.ETH.lastUpdated > 0 ? (
              <>
                <span>$</span>
                <SlidingNumber value={Math.round(prices.ETH.price)} />
              </>
            ) : (
              <span>...</span>
            )}
          </span>
          {prices.ETH.lastUpdated > 0 && (
            <span
              className={`font-bold font-mono ${
                ethChange.isPositive ? "text-[#6b9e75]" : "text-[#8aa2b2]"
              }`}
            >
              {ethChange.text}
            </span>
          )}
        </button>

        {/* SOL/USD */}
        <button
          type="button"
          onClick={() => onSelectAsset?.("SOL")}
          className={`flex items-center space-x-1.5 hover:text-[#6b9e75] shrink-0 transition-colors cursor-pointer ${
            activeAsset === "SOL" ? "text-[#6b9e75] font-bold" : ""
          }`}
          title="Solana (SOL / USD)"
        >
          <span className="text-[#8aa2b2]">SOL/USD</span>
          <span className={`font-bold font-mono inline-flex items-center ${getTickPulseClass(prices.SOL.tickDirection)}`}>
            {prices.SOL.lastUpdated > 0 ? (
              <>
                <span>$</span>
                <SlidingNumber value={Number(prices.SOL.price.toFixed(1))} />
              </>
            ) : (
              <span>...</span>
            )}
          </span>
          {prices.SOL.lastUpdated > 0 && (
            <span
              className={`font-bold font-mono ${
                solChange.isPositive ? "text-[#6b9e75]" : "text-[#8aa2b2]"
              }`}
            >
              {solChange.text}
            </span>
          )}
        </button>

        {/* USDT / USDC */}
        <button
          type="button"
          onClick={() => onSelectAsset?.("USDT")}
          className={`flex items-center space-x-1.5 hover:text-[#6b9e75] shrink-0 transition-colors cursor-pointer ${
            activeAsset === "USDT" ? "text-[#6b9e75] font-bold" : ""
          }`}
          title="USDC/USDT Spot Rate"
        >
          <span className="text-[#8aa2b2]">USDT</span>
          <span className={`font-bold font-mono inline-flex items-center ${getTickPulseClass(prices.USDT.tickDirection)}`}>
            {prices.USDT.lastUpdated > 0 ? (
              <>
                <span>$</span>
                <SlidingNumber value={Number(prices.USDT.price.toFixed(2))} />
              </>
            ) : (
              <span>...</span>
            )}
          </span>
          {prices.USDT.lastUpdated > 0 && (
            <span
              className={`font-bold font-mono ${
                usdtChange.isPositive ? "text-[#6b9e75]" : "text-[#8aa2b2]"
              }`}
            >
              {usdtChange.text}
            </span>
          )}
        </button>
      </div>

      {/* Right: Connection Status */}
      <div className="flex items-center space-x-4 shrink-0 text-[#8aa2b2]">
        <span className="hidden sm:inline">Mainnet: SOL &amp; ETH</span>
        <span className="hidden sm:inline text-[#b2c8cd]">|</span>

        {wsStatus === "connected" && (
          <span
            className="text-[#6b9e75] font-semibold flex items-center space-x-1.5"
            title="Connected to Binance Spot Mini-Ticker WebSocket"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#6b9e75]" />
            <span>WebSocket: Live</span>
          </span>
        )}
        {wsStatus === "connecting" && (
          <span
            className="text-[#8aa2b2] font-semibold flex items-center space-x-1.5"
            title="Connecting to Binance WebSocket stream..."
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#8aa2b2]" />
            <span>WebSocket: Connecting...</span>
          </span>
        )}
        {wsStatus === "fallback" && (
          <button
            type="button"
            onClick={refreshPrices}
            className="text-[#8aa2b2] hover:text-[#101912] font-semibold flex items-center space-x-1.5 cursor-pointer hover:underline"
            title="WebSocket fallback: polling live Binance REST feed every 10s. Click to refresh now."
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#8aa2b2]" />
            <span>REST Feed: Active</span>
          </button>
        )}
        {wsStatus === "disconnected" && (
          <button
            type="button"
            onClick={refreshPrices}
            className="text-[#b91c1c] hover:underline font-semibold flex items-center space-x-1.5 cursor-pointer"
            title="Upstream price stream unavailable. Click to retry."
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#b91c1c]" />
            <span>Feed Offline (Retry)</span>
          </button>
        )}
      </div>
    </div>
  );
}

export default GlobalLiveTicker;
