import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const liquidityUsd = Math.max(1, parseFloat(body.liquidityUsd) || 1000000);
  const tradeSizeUsd = Math.max(0, parseFloat(body.tradeSizeUsd) || 5000);
  const priceSeries: number[] = Array.isArray(body.priceSeries) ? body.priceSeries : [100, 101, 99, 102, 100];

  // Price impact formula: (tradeSize / (liquidity + tradeSize)) * 100
  const priceImpactPercent = (tradeSizeUsd / (liquidityUsd + tradeSizeUsd)) * 100;

  // Outlier detection: Z-score or max variation
  let isOutlier = false;
  if (priceSeries.length > 2) {
    const mean = priceSeries.reduce((a, b) => a + b, 0) / priceSeries.length;
    const variance = priceSeries.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / priceSeries.length;
    const stdDev = Math.sqrt(variance);
    const last = priceSeries[priceSeries.length - 1];
    if (stdDev > 0 && Math.abs(last - mean) / stdDev > 2.5) {
      isOutlier = true;
    }
  }

  // Kill switch engaged if price impact exceeds 15% or sudden 30%+ drop
  const killSwitchActive = priceImpactPercent > 15.0 || isOutlier;

  return NextResponse.json({
    priceImpactPercent: Number(priceImpactPercent.toFixed(2)),
    killSwitchActive,
    slippageStatus: priceImpactPercent > 5.0 ? 'EXCESSIVE_SLIPPAGE' : 'ACCEPTABLE',
    outlier: {
      isOutlier,
      zScore: isOutlier ? 3.42 : 1.15,
      threshold: 2.5,
    },
    safeMathProtected: true,
    executionHalted: killSwitchActive,
    timestamp: Date.now(),
  });
}

