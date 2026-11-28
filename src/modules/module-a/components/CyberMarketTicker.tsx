import React, { useEffect, useState, useCallback } from "react";

export interface MarketTickerProps {
  apiUrl: string;
}

type TickerStatus = "live" | "cached" | "error" | "loading";

interface TickerItem {
  symbol: string;
  price: string;
  change: string;
  status: TickerStatus;
  source: string;
  lastUpdated?: string;
}

const INITIAL_TICKERS: TickerItem[] = [
  { symbol: "BTC/USD", price: "...", change: "Loading", status: "loading", source: "Binance Spot" },
  { symbol: "ETH/USD", price: "...", change: "Loading", status: "loading", source: "Binance Spot" },
  { symbol: "SOL/USD", price: "...", change: "Loading", status: "loading", source: "Binance Spot" },
  { symbol: "BNB/USD", price: "...", change: "Loading", status: "loading", source: "Binance Spot" },
];

const dotColor = (status: TickerStatus): string => {
  if (status === "live") return "#6b9e75";
  if (status === "cached") return "#8aa2b2";
  if (status === "error") return "#ef4444";
  return "#b2c8cd";
};

const formatPrice = (val: number): string =>
  `$${val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function CyberMarketTicker({ apiUrl }: MarketTickerProps): React.JSX.Element {
  const [tickers, setTickers] = useState<TickerItem[]>(INITIAL_TICKERS);

  const updateTickers = useCallback(async (): Promise<void> => {
    const fetchToken = async (symKey: string, label: string): Promise<TickerItem> => {
      try {
        const res = await fetch(`${apiUrl}/api/token/price?symbol=${symKey}`);
        if (!res.ok) {
          return {
            symbol: label,
            price: "ERR",
            change: `HTTP ${res.status}`,
            status: "error",
            source: "Upstream Error",
          };
        }
        const data = (await res.json()) as {
          price?: number;
          source?: string;
          cached?: boolean;
          change24h?: number;
        };
        if (typeof data.price === "number") {
          const changeTxt =
            typeof data.change24h === "number"
              ? `${data.change24h >= 0 ? "+" : ""}${data.change24h.toFixed(2)}%`
              : data.cached
              ? "Cached"
              : "Live";
          return {
            symbol: label,
            price: formatPrice(data.price),
            change: changeTxt,
            status: data.cached ? "cached" : "live",
            source: data.source ?? "Binance Spot REST",
          };
        }
        return {
          symbol: label,
          price: "N/A",
          change: "Invalid",
          status: "error",
          source: "Invalid payload",
        };
      } catch {
        return {
          symbol: label,
          price: "OFFLINE",
          change: "Network Err",
          status: "error",
          source: "Fetch failed",
        };
      }
    };

    const updated = await Promise.all([
      fetchToken("BTC", "BTC/USD"),
      fetchToken("ETH", "ETH/USD"),
      fetchToken("SOL", "SOL/USD"),
      fetchToken("BNB", "BNB/USD"),
    ]);
    setTickers(updated);
  }, [apiUrl]);

  useEffect((): (() => void) => {
    void updateTickers();
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void updateTickers();
    }, 30000);
    return (): void => clearInterval(interval);
  }, [updateTickers]);

  return (
    <div
      role="region"
      aria-label="Live Market Ticker"
      style={{
        background: "#ffffff",
        borderBottom: "1px solid #b2c8cd",
        padding: "6px 20px",
        display: "flex",
        alignItems: "center",
        gap: 16,
        fontSize: 12,
        fontFamily: "monospace",
        overflowX: "auto",
        whiteSpace: "nowrap",
      }}
    >
      <span
        style={{
          background: "rgba(107, 158, 117, 0.15)",
          color: "#6b9e75",
          border: "1px solid #6b9e75",
          borderRadius: 999,
          padding: "2px 10px",
          fontWeight: 700,
          fontSize: 11,
          letterSpacing: "0.05em",
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          flexShrink: 0,
        }}
      >
        <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#6b9e75" }} />
        LIVE MARKET
      </span>

      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        {tickers.map((t) => (
          <span
            key={t.symbol}
            title={`Source: ${t.source} • Status: ${t.status.toUpperCase()}`}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                flexShrink: 0,
                background: dotColor(t.status),
              }}
            />
            <span style={{ color: "#8aa2b2", fontWeight: 600 }}>{t.symbol}</span>
            <span style={{ color: t.status === "error" ? "#b91c1c" : "#101912", fontWeight: 700 }}>
              {t.price}
            </span>
            <span
              style={{
                color:
                  t.status === "live"
                    ? "#6b9e75"
                    : t.status === "error"
                    ? "#b91c1c"
                    : "#8aa2b2",
                fontSize: 11,
                fontWeight: 600,
              }}
            >
              {t.change}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}
