import type {
  AnalyzedTransaction,
  PersonaTag,
  TokenPnlEntry,
} from "@/types/wallet-profiler";

export const SOLANA_KNOWN_MINTS: Record<string, string> = {
  So11111111111111111111111111111111111111112: "WSOL",
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: "USDC",
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: "USDT",
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: "JUP",
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: "BONK",
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: "WIF",
  "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R": "RAY",
  HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3: "PYTH",
  rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof: "RENDER",
  "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs": "ETH",
};

export function resolveSolanaTokenSymbol(mint: string): string {
  const known = SOLANA_KNOWN_MINTS[mint];
  if (known) return known;
  if (mint.length <= 10) return mint;
  return `${mint.slice(0, 4)}...${mint.slice(-4)}`;
}

/**
 * Computes trade frequency (tx/day) strictly from actual earliest-to-latest blockTime spans.
 * Returns null when fewer than 2 timestamped transactions exist or time span is 0.
 */
export function computeTradeFrequencyPerDay(
  transactions: Pick<AnalyzedTransaction, "blockTime">[]
): number | null {
  const times = transactions
    .map((t) => t.blockTime)
    .filter((t): t is number => typeof t === "number" && Number.isFinite(t) && t > 0);

  if (times.length < 2) {
    return null;
  }

  const minTime = Math.min(...times);
  const maxTime = Math.max(...times);
  const spanSeconds = maxTime - minTime;

  if (spanSeconds <= 0) {
    return null;
  }

  // Clamp minimum window to 1 hour so sub-minute bursts do not inflate to astronomical rates
  const effectiveDays = Math.max(spanSeconds / 86_400, 1 / 24);
  return Number((transactions.length / effectiveDays).toFixed(2));
}

interface OpenLot {
  qty: number;
  blockTime: number | null;
  unitCostNative: number | null;
}

interface TokenAccumulator {
  mint: string;
  symbol: string;
  decimals: number;
  netDelta: number;
  tradeCount: number;
  openLots: OpenLot[];
  realizedPnlNative: number;
  hasProvablePnl: boolean;
  holdingDurationsHours: number[];
}

export interface WalletAnalyticsSummary {
  realizedPnl: number | null;
  netFlow: number;
  winRate: number | null;
  consistencyScore: number | null;
  tradeFrequencyPerDay: number | null;
  avgHoldingDurationHours: number | null;
  isWindfallDriven: boolean;
  personaTag: PersonaTag;
  winningTransactions: number;
  losingTransactions: number;
  neutralTransactions: number;
  provableWinningTrades: number;
  provableLosingTrades: number;
  tokenPnl: TokenPnlEntry[];
}

/**
 * Computes real net flows, FIFO matched buy/sell realized PnL (only where native cost basis
 * and proceeds are provable), real holding durations from matched pairs, trade frequency,
 * win rate, consistency score, and persona tag.
 */
export function analyzeWalletTransactions(
  transactions: AnalyzedTransaction[]
): WalletAnalyticsSummary {
  const totalTransactions = transactions.length;
  const netFlow = Number(
    transactions.reduce((acc, t) => acc + t.solChange, 0).toFixed(6)
  );

  const winningTransactions = transactions.filter((t) => t.solChange > 0).length;
  const losingTransactions = transactions.filter((t) => t.solChange < 0).length;
  const neutralTransactions = transactions.filter((t) => t.solChange === 0).length;

  const tradeFrequencyPerDay = computeTradeFrequencyPerDay(transactions);

  // Sort ascending chronologically for FIFO lot matching
  const chronological = transactions
    .map((tx, idx) => ({ tx, idx }))
    .sort((a, b) => {
      const ta = a.tx.blockTime ?? 0;
      const tb = b.tx.blockTime ?? 0;
      if (ta !== tb) return ta - tb;
      return a.idx - b.idx;
    })
    .map((item) => item.tx);

  const tokenMap = new Map<string, TokenAccumulator>();
  const allHoldingDurations: number[] = [];
  const provableTradePnls: number[] = [];

  for (const tx of chronological) {
    const changes = tx.tokenChanges ?? [];
    if (changes.length === 0) continue;

    // Native cost basis / proceeds are provable only when a single token leg swaps against opposite native flow
    const isSingleTokenSwapLeg = changes.length === 1;

    for (const tc of changes) {
      if (tc.delta === 0) continue;

      let acc = tokenMap.get(tc.mint);
      if (!acc) {
        acc = {
          mint: tc.mint,
          symbol: tc.symbol,
          decimals: tc.decimals,
          netDelta: 0,
          tradeCount: 0,
          openLots: [],
          realizedPnlNative: 0,
          hasProvablePnl: false,
          holdingDurationsHours: [],
        };
        tokenMap.set(tc.mint, acc);
      }

      acc.netDelta = Number((acc.netDelta + tc.delta).toFixed(8));
      acc.tradeCount += 1;

      if (tc.delta > 0) {
        const unitCostNative =
          isSingleTokenSwapLeg && tx.solChange < 0
            ? Math.abs(tx.solChange) / tc.delta
            : null;
        acc.openLots.push({
          qty: tc.delta,
          blockTime: tx.blockTime,
          unitCostNative,
        });
      } else {
        let remainingSell = Math.abs(tc.delta);
        const unitProceedsNative =
          isSingleTokenSwapLeg && tx.solChange > 0
            ? tx.solChange / remainingSell
            : null;

        while (remainingSell > 1e-12 && acc.openLots.length > 0) {
          const lot = acc.openLots[0]!;
          const matchedQty = Math.min(remainingSell, lot.qty);

          if (
            lot.blockTime !== null &&
            tx.blockTime !== null &&
            tx.blockTime >= lot.blockTime
          ) {
            const heldHours = (tx.blockTime - lot.blockTime) / 3600;
            acc.holdingDurationsHours.push(heldHours);
            allHoldingDurations.push(heldHours);
          }

          if (lot.unitCostNative !== null && unitProceedsNative !== null) {
            const pnl = matchedQty * (unitProceedsNative - lot.unitCostNative);
            acc.realizedPnlNative += pnl;
            acc.hasProvablePnl = true;
            provableTradePnls.push(pnl);
          }

          lot.qty -= matchedQty;
          remainingSell -= matchedQty;
          if (lot.qty <= 1e-12) {
            acc.openLots.shift();
          }
        }
      }
    }
  }

  const realizedPnl =
    provableTradePnls.length > 0
      ? Number(
          provableTradePnls.reduce((sum, v) => sum + v, 0).toFixed(6)
        )
      : null;

  const avgHoldingDurationHours =
    totalTransactions >= 2 && allHoldingDurations.length > 0
      ? Number(
          (
            allHoldingDurations.reduce((sum, h) => sum + h, 0) /
            allHoldingDurations.length
          ).toFixed(2)
        )
      : null;

  const provableWinningTrades = provableTradePnls.filter((p) => p > 0).length;
  const provableLosingTrades = provableTradePnls.filter((p) => p < 0).length;
  const decidedTrades = provableWinningTrades + provableLosingTrades;

  const winRate =
    decidedTrades > 0
      ? Number(((provableWinningTrades / decidedTrades) * 100).toFixed(1))
      : null;

  let consistencyScore: number | null = null;
  if (winRate !== null && decidedTrades >= 2) {
    let score = 60;
    if (winRate >= 70) score += 20;
    else if (winRate >= 55) score += 10;
    else if (winRate < 40) score -= 20;

    if (decidedTrades >= 10) score += 10;
    if (realizedPnl !== null && realizedPnl > 0) score += 5;
    consistencyScore = Math.max(10, Math.min(99, Math.round(score)));
  }

  const maxSingleWin =
    provableTradePnls.length > 0 ? Math.max(...provableTradePnls) : 0;
  const isWindfallDriven =
    realizedPnl !== null &&
    realizedPnl > 0 &&
    provableWinningTrades > 0 &&
    maxSingleWin > realizedPnl * 0.65;

  let personaTag: PersonaTag = "Standard Wallet";
  if (tradeFrequencyPerDay !== null && tradeFrequencyPerDay >= 50) {
    personaTag = "DEX Arbitrage / Bot";
  } else if (isWindfallDriven) {
    personaTag = "Windfall Winner";
  } else if (
    (realizedPnl !== null && realizedPnl > 10) ||
    Math.abs(netFlow) > 25
  ) {
    personaTag = "Whale / Diamond Hands";
  } else if (winRate !== null && winRate >= 65 && decidedTrades >= 5) {
    personaTag = "Consistent Scalper";
  } else if (winRate !== null && winRate < 40 && decidedTrades >= 3) {
    personaTag = "Degen Trader";
  }

  const tokenPnl: TokenPnlEntry[] = Array.from(tokenMap.values())
    .map((acc) => ({
      mint: acc.mint,
      symbol: acc.symbol,
      netDelta: Number(acc.netDelta.toFixed(6)),
      decimals: acc.decimals,
      tradeCount: acc.tradeCount,
      estimatedPnlSol: acc.hasProvablePnl
        ? Number(acc.realizedPnlNative.toFixed(6))
        : null,
      avgHoldingHours:
        acc.holdingDurationsHours.length > 0
          ? Number(
              (
                acc.holdingDurationsHours.reduce((s, v) => s + v, 0) /
                acc.holdingDurationsHours.length
              ).toFixed(2)
            )
          : null,
    }))
    .sort((a, b) => b.tradeCount - a.tradeCount);

  return {
    realizedPnl,
    netFlow,
    winRate,
    consistencyScore,
    tradeFrequencyPerDay,
    avgHoldingDurationHours,
    isWindfallDriven,
    personaTag,
    winningTransactions,
    losingTransactions,
    neutralTransactions,
    provableWinningTrades,
    provableLosingTrades,
    tokenPnl,
  };
}
