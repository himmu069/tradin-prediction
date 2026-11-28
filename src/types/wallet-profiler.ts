export type PersonaTag =
  | "Windfall Winner"
  | "Consistent Scalper"
  | "DEX Arbitrage / Bot"
  | "Whale / Diamond Hands"
  | "Degen Trader"
  | "Standard Wallet";

export interface TokenChange {
  mint: string;
  symbol: string;
  preAmount: number;
  postAmount: number;
  delta: number;
  decimals: number;
}

export interface TokenPnlEntry {
  mint: string;
  symbol: string;
  netDelta: number;
  decimals: number;
  tradeCount: number;
  estimatedPnlSol: number | null;
  avgHoldingHours?: number | null;
}

export interface AnalyzedTransaction {
  signature: string;
  slot: number | null;
  blockTime: number | null;
  timestamp: string | null;
  feeSol: number | null;
  status: "success" | "failed";
  preBalanceSol: number | null;
  postBalanceSol: number | null;
  solChange: number;
  isWin: boolean;
  err: unknown;
  tokenChanges?: TokenChange[];
}

export interface WalletProfileData {
  address: string;
  chain?: "solana" | "ethereum";
  nativeSymbol?: "SOL" | "ETH";
  nativeBalance?: number | null;
  nativePriceUsd?: number | null;
  unrealizedEstimateUsd?: number | null;
  priceWarning?: string | null;
  personaTag: PersonaTag;
  realizedPnl: number | null;
  netFlow: number;
  winRate: number | null;
  consistencyScore: number | null;
  tradeFrequencyPerDay: number | null;
  avgHoldingDurationHours: number | null;
  isWindfallDriven: boolean;
  totalTransactions: number;
  winningTransactions: number;
  losingTransactions: number;
  neutralTransactions: number;
  recentTransactions: AnalyzedTransaction[];
  tokenPnl?: TokenPnlEntry[];
}

export interface LeaderboardEntry {
  rank: number;
  chain: "solana" | "ethereum";
  symbol: string;
  name: string;
  tokenAddress: string;
  pairAddress: string;
  dexId: string;
  priceUsd: number;
  volume24hUsd: number;
  volume6hUsd: number;
  volume1hUsd: number;
  volume5mUsd: number;
  liquidityUsd: number;
  priceChange24h: number;
  txCount24h: number;
  buys24h: number;
  sells24h: number;
  volumeSharePct: number;
  dexUrl: string;
}

export type SortField = "date" | "delta" | "fee";
export type TimeFrame = "24h" | "7d" | "30d" | "all";
