export interface WatchedEntity {
  id: string;
  address: string;
  chain?: "ethereum" | "solana";
  label: string;
  minThreshold: number;
  minUsd?: number;
  tokenFilter?: string | null;
  tokens: string[];
  eventTypes: string[];
  createdAt: number;
}

export type WhaleEventType = "SWAP" | "TRANSFER" | "POOL";

export interface WhaleSignal {
  id: string;
  chain?: "ethereum" | "solana";
  eventType: WhaleEventType;
  entityLabel: string;
  address: string;
  walletAddress?: string;
  token: string;
  amountNative?: number | null;
  amountUsd: number | null;
  tokenAmount: string;
  txHash: string;
  timestamp: number;
  isRead: boolean;
  severityTag?: string;
  category?: "Accumulation" | "DEX Swaps" | "CEX Outflow" | "All";
  explorerUrl?: string;
}

export interface CandleDataPoint {
  timestamp: number;
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  vol: number;
  quoteVolume: number;
  ema: number;
}
