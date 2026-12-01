export type ScreenerChain = "ethereum" | "solana";

export type RiskVerdict =
  | "SAFE"
  | "CAUTION"
  | "HIGH_RISK"
  | "CRITICAL_HONEYPOT";

export type TriState = boolean | "unknown";

export type RiskSeverity =
  | "critical"
  | "high"
  | "medium"
  | "low"
  | "info"
  | "unknown";

export type FactorStatus = "triggered" | "passed" | "unknown";

export interface RiskFactor {
  id: string;
  label: string;
  severity: RiskSeverity;
  status: FactorStatus;
  points: number;
  maxPoints: number;
  source: "goplus" | "alchemy" | "dexscreener";
  detail: string;
}

export interface HolderEntry {
  address: string;
  percent: number;
  balance?: string | null;
  isLocked?: boolean;
  isContract?: boolean;
  tag?: string | null;
}

export interface OnChainVerificationData {
  chain: ScreenerChain;
  verifiedContract: boolean;
  // Ethereum fields
  bytecodeBytes?: number;
  bytecodeHashPreview?: string | null;
  // Solana fields
  programId?: string | null;
  programName?: "SPL Token" | "Token-2022" | string | null;
  decimals?: number | null;
  supplyFormatted?: string | null;
  mintAuthority?: string | null;
  freezeAuthority?: string | null;
}

export interface SecurityPermissionMatrix {
  buyTaxPct: number | null;
  sellTaxPct: number | null;
  isHoneypot: TriState;
  cannotBuy: TriState;
  cannotSellAll: TriState;
  isOpenSource: TriState;
  isProxy: TriState;
  selfdestruct: TriState;
  hiddenOwner: TriState;
  transferPausable: TriState;
  isBlacklisted: TriState;
  isWhitelisted: TriState;
  isMintable: TriState;
  isFreezable: TriState;
  isClosable: TriState;
  isMetadataMutable: TriState;
  nonTransferable: TriState;
}

export interface DexPoolSummary {
  dexId: string;
  pairAddress: string;
  quoteSymbol: string | null;
  priceUsd: number | null;
  liquidityUsd: number;
  volume24hUsd: number;
  priceChange24h: number | null;
  pairCreatedAt: number | null;
  url: string;
}

export interface DexMarketData {
  pairCount: number;
  totalLiquidityUsd: number;
  totalVolume24hUsd: number;
  earliestPairCreatedAt: number | null;
  pairAgeHours: number | null;
  topPoolPriceUsd?: number | null;
  topPool: DexPoolSummary | null;
  pools: DexPoolSummary[];
}

export interface ContractAuditResult {
  id: string;
  chain: ScreenerChain;
  address: string;
  tokenName: string | null;
  tokenSymbol: string | null;
  riskScore: number;
  verdict: RiskVerdict;
  summary: string;
  goPlusIndexed: boolean;
  unknownSignalsCount: number;
  factors: RiskFactor[];
  onChain: OnChainVerificationData;
  security: SecurityPermissionMatrix;
  holderCount: number | null;
  top10HolderConcentrationPct: number | null;
  topHolders: HolderEntry[];
  marketData: DexMarketData | null;
  warnings: string[];
  sources: {
    alchemy: "online" | "error";
    goplus: "indexed" | "unindexed" | "error";
    dexscreener: "online" | "no_pairs" | "unavailable";
  };
  scannedAt: string;
}

export interface ContractScanSummary {
  id: string;
  chain: ScreenerChain;
  address: string;
  tokenName: string | null;
  tokenSymbol: string | null;
  riskScore: number;
  verdict: RiskVerdict;
  isHoneypot: boolean;
  buyTax: number | null;
  sellTax: number | null;
  liquidityUsd: number | null;
  createdAt: string;
  audit?: ContractAuditResult;
}
