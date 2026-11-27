"use client";

import { useState, useEffect, useRef, useCallback } from "react";

export interface LivePriceData {
  price: number;
  open24h: number;
  change24h: number;
  tickDirection: "up" | "down" | null;
  lastUpdated: number;
}

export interface LiveMarketPrices {
  BTC: LivePriceData;
  ETH: LivePriceData;
  SOL: LivePriceData;
  USDT: LivePriceData;
}

export type WebSocketStatus = "connected" | "connecting" | "fallback" | "disconnected";

const INITIAL_PRICES: LiveMarketPrices = {
  BTC: { price: 0, open24h: 0, change24h: 0, tickDirection: null, lastUpdated: 0 },
  ETH: { price: 0, open24h: 0, change24h: 0, tickDirection: null, lastUpdated: 0 },
  SOL: { price: 0, open24h: 0, change24h: 0, tickDirection: null, lastUpdated: 0 },
  USDT: { price: 0, open24h: 0, change24h: 0, tickDirection: null, lastUpdated: 0 },
};

const WS_URL =
  "wss://stream.binance.com:9443/stream?streams=btcusdt@miniTicker/ethusdt@miniTicker/solusdt@miniTicker/usdcusdt@miniTicker";
const REST_URL =
  "https://api.binance.com/api/v3/ticker/24hr?symbols=%5B%22BTCUSDT%22,%22ETHUSDT%22,%22SOLUSDT%22,%22USDCUSDT%22%5D";

export function useLivePrices() {
  const [prices, setPrices] = useState<LiveMarketPrices>(INITIAL_PRICES);
  const [wsStatus, setWsStatus] = useState<WebSocketStatus>("connecting");

  const wsRef = useRef<WebSocket | null>(null);
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);
  const reconnectTimerRef = useRef<NodeJS.Timeout | null>(null);
  const pulseTimersRef = useRef<{ [key: string]: NodeJS.Timeout }>({});
  const reconnectAttemptRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);

  const triggerPulse = useCallback((symbol: keyof LiveMarketPrices, direction: "up" | "down") => {
    void direction;
    if (pulseTimersRef.current[symbol]) {
      clearTimeout(pulseTimersRef.current[symbol]);
    }

    pulseTimersRef.current[symbol] = setTimeout(() => {
      if (!isMountedRef.current) return;
      setPrices((prev) => ({
        ...prev,
        [symbol]: {
          ...prev[symbol],
          tickDirection: null,
        },
      }));
    }, 850);
  }, []);

  const updatePrice = useCallback(
    (key: keyof LiveMarketPrices, newPrice: number, openPrice?: number) => {
      setPrices((prev) => {
        const current = prev[key];
        const oldPrice = current.price;

        let tickDirection: "up" | "down" | null = null;
        if (oldPrice > 0 && newPrice > oldPrice) {
          tickDirection = "up";
          triggerPulse(key, "up");
        } else if (oldPrice > 0 && newPrice < oldPrice) {
          tickDirection = "down";
          triggerPulse(key, "down");
        }

        const effectiveOpen = openPrice !== undefined && openPrice > 0 ? openPrice : current.open24h;
        const change24h =
          effectiveOpen > 0 ? ((newPrice - effectiveOpen) / effectiveOpen) * 100 : current.change24h;

        return {
          ...prev,
          [key]: {
            price: newPrice,
            open24h: effectiveOpen,
            change24h,
            tickDirection: tickDirection || current.tickDirection,
            lastUpdated: Date.now(),
          },
        };
      });
    },
    [triggerPulse]
  );

  const fetchRestPrices = useCallback(async () => {
    try {
      const res = await fetch(REST_URL, { cache: "no-store" });
      if (!res.ok) {
        if (isMountedRef.current) setWsStatus("disconnected");
        return;
      }
      const data = await res.json();
      if (!Array.isArray(data)) return;

      for (const item of data) {
        const lastPrice = parseFloat(item.lastPrice);
        const openPrice = parseFloat(item.openPrice);
        if (isNaN(lastPrice) || lastPrice <= 0) continue;

        if (item.symbol === "BTCUSDT") {
          updatePrice("BTC", lastPrice, openPrice);
        } else if (item.symbol === "ETHUSDT") {
          updatePrice("ETH", lastPrice, openPrice);
        } else if (item.symbol === "SOLUSDT") {
          updatePrice("SOL", lastPrice, openPrice);
        } else if (item.symbol === "USDCUSDT") {
          updatePrice("USDT", lastPrice, openPrice);
        }
      }
    } catch {
      if (isMountedRef.current) {
        setWsStatus((prev) => (prev === "connected" ? prev : "disconnected"));
      }
    }
  }, [updatePrice]);

  const connectWebSocket = useCallback(() => {
    if (!isMountedRef.current) return;

    try {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }

      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!isMountedRef.current) return;
        setWsStatus("connected");
        reconnectAttemptRef.current = 0;
        if (pollTimerRef.current) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
      };

      ws.onmessage = (event) => {
        if (!isMountedRef.current) return;
        try {
          const payload = JSON.parse(event.data);
          const data = payload.data || payload;

          const symbol = data.s;
          const closePrice = parseFloat(data.c);
          const openPrice = parseFloat(data.o);

          if (!symbol || isNaN(closePrice) || closePrice <= 0) return;

          if (symbol === "BTCUSDT") {
            updatePrice("BTC", closePrice, openPrice);
          } else if (symbol === "ETHUSDT") {
            updatePrice("ETH", closePrice, openPrice);
          } else if (symbol === "SOLUSDT") {
            updatePrice("SOL", closePrice, openPrice);
          } else if (symbol === "USDCUSDT") {
            updatePrice("USDT", closePrice, openPrice);
          }
        } catch {
          // ignore malformed ws frame
        }
      };

      ws.onerror = () => {
        if (!isMountedRef.current) return;
        setWsStatus("fallback");
      };

      ws.onclose = () => {
        if (!isMountedRef.current) return;
        setWsStatus("fallback");

        if (!pollTimerRef.current) {
          void fetchRestPrices();
          pollTimerRef.current = setInterval(() => {
            void fetchRestPrices();
          }, 10000);
        }

        const delay = Math.min(1000 * Math.pow(2, reconnectAttemptRef.current), 30000);
        reconnectAttemptRef.current += 1;

        if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = setTimeout(() => {
          if (isMountedRef.current) {
            connectWebSocket();
          }
        }, delay);
      };
    } catch {
      setWsStatus("fallback");
      if (!pollTimerRef.current) {
        void fetchRestPrices();
        pollTimerRef.current = setInterval(() => {
          void fetchRestPrices();
        }, 10000);
      }
    }
  }, [updatePrice, fetchRestPrices]);

  useEffect(() => {
    isMountedRef.current = true;
    void fetchRestPrices();
    connectWebSocket();

    return () => {
      isMountedRef.current = false;

      if (wsRef.current) {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onerror = null;
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }

      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }

      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }

      Object.values(pulseTimersRef.current).forEach((timer) => clearTimeout(timer));
      pulseTimersRef.current = {};
    };
  }, [connectWebSocket, fetchRestPrices]);

  return {
    prices,
    wsStatus,
    refreshPrices: fetchRestPrices,
  };
}

export function formatTickerPrice(symbol: string, price: number): string {
  if (isNaN(price) || price === 0) return "$0.00";
  if (symbol === "USDT") {
    return "$" + price.toFixed(4);
  }
  return "$" + price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatTickerChange(change: number): {
  text: string;
  isPositive: boolean;
} {
  const isPositive = change >= 0;
  const sign = isPositive ? "+" : "";
  const arrow = isPositive ? "▲" : "▼";
  return {
    text: `${sign}${change.toFixed(2)}% ${arrow}`,
    isPositive,
  };
}
