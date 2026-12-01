import type {
  DexMarketData,
  OnChainVerificationData,
  RiskFactor,
  RiskVerdict,
  ScreenerChain,
  SecurityPermissionMatrix,
} from "@/types/contract-screener";

export interface RiskEngineInput {
  chain: ScreenerChain;
  goPlusIndexed: boolean;
  security: SecurityPermissionMatrix;
  onChain: OnChainVerificationData;
  top10HolderConcentrationPct: number | null;
  marketData: DexMarketData | null;
}

export interface RiskEngineOutput {
  riskScore: number;
  verdict: RiskVerdict;
  summary: string;
  unknownSignalsCount: number;
  factors: RiskFactor[];
  warnings: string[];
  effectiveSecurity: SecurityPermissionMatrix;
}

/**
 * Pure deterministic risk scoring engine (0–100) evaluating GoPlus, Alchemy on-chain truth,
 * and DexScreener liquidity/age signals. Missing/unindexed inputs remain explicit "unknown"
 * factors and force a minimum CAUTION verdict so unverified tokens are never marked SAFE.
 */
export function evaluateContractRisk(input: RiskEngineInput): RiskEngineOutput {
  const factors: RiskFactor[] = [];
  const warnings: string[] = [];
  const effectiveSecurity: SecurityPermissionMatrix = { ...input.security };

  // On-chain Solana authorities override / enrich GoPlus when present
  if (input.chain === "solana" && input.onChain.verifiedContract) {
    if (input.onChain.mintAuthority !== undefined) {
      effectiveSecurity.isMintable = input.onChain.mintAuthority !== null;
    }
    if (input.onChain.freezeAuthority !== undefined) {
      effectiveSecurity.isFreezable = input.onChain.freezeAuthority !== null;
    }
  }

  let rawScore = 0;

  const pushTriStateFactor = (opts: {
    id: string;
    label: string;
    state: boolean | "unknown";
    triggerOnFalse?: boolean;
    severityWhenTriggered: RiskFactor["severity"];
    points: number;
    source: RiskFactor["source"];
    triggeredDetail: string;
    passedDetail: string;
    unknownDetail: string;
  }) => {
    if (opts.state === "unknown") {
      factors.push({
        id: opts.id,
        label: opts.label,
        severity: "unknown",
        status: "unknown",
        points: 0,
        maxPoints: opts.points,
        source: opts.source,
        detail: opts.unknownDetail,
      });
      return;
    }

    const isTriggered = opts.triggerOnFalse ? opts.state === false : opts.state === true;
    if (isTriggered) {
      rawScore += opts.points;
      factors.push({
        id: opts.id,
        label: opts.label,
        severity: opts.severityWhenTriggered,
        status: "triggered",
        points: opts.points,
        maxPoints: opts.points,
        source: opts.source,
        detail: opts.triggeredDetail,
      });
    } else {
      factors.push({
        id: opts.id,
        label: opts.label,
        severity: "info",
        status: "passed",
        points: 0,
        maxPoints: opts.points,
        source: opts.source,
        detail: opts.passedDetail,
      });
    }
  };

  if (input.chain === "ethereum") {
    pushTriStateFactor({
      id: "eth_honeypot",
      label: "Honeypot Simulation",
      state: effectiveSecurity.isHoneypot,
      severityWhenTriggered: "critical",
      points: 85,
      source: "goplus",
      triggeredDetail: "GoPlus flagged this contract as a confirmed honeypot.",
      passedDetail: "No honeypot behavior flagged by GoPlus.",
      unknownDetail: "Honeypot check unavailable (contract unindexed or missing field).",
    });

    pushTriStateFactor({
      id: "eth_cannot_sell_all",
      label: "Sell Restriction (Cannot Sell All)",
      state: effectiveSecurity.cannotSellAll,
      severityWhenTriggered: "critical",
      points: 60,
      source: "goplus",
      triggeredDetail: "Contract restricts holders from selling 100% of balance.",
      passedDetail: "No full-balance sell restriction detected.",
      unknownDetail: "Cannot-sell-all status unavailable.",
    });

    pushTriStateFactor({
      id: "eth_selfdestruct",
      label: "Self-Destruct Opcode",
      state: effectiveSecurity.selfdestruct,
      severityWhenTriggered: "critical",
      points: 50,
      source: "goplus",
      triggeredDetail: "Contract contains SELFDESTRUCT opcode.",
      passedDetail: "No selfdestruct opcode present.",
      unknownDetail: "Self-destruct inspection unavailable.",
    });

    pushTriStateFactor({
      id: "eth_open_source",
      label: "Verified Open Source",
      state: effectiveSecurity.isOpenSource,
      triggerOnFalse: true,
      severityWhenTriggered: "high",
      points: 30,
      source: "goplus",
      triggeredDetail: "Contract source code is closed / unverified.",
      passedDetail: "Verified source code is open on explorer.",
      unknownDetail: "Source verification status unavailable.",
    });

    pushTriStateFactor({
      id: "eth_hidden_owner",
      label: "Hidden Owner Privilege",
      state: effectiveSecurity.hiddenOwner,
      severityWhenTriggered: "high",
      points: 25,
      source: "goplus",
      triggeredDetail: "Hidden owner privilege detected.",
      passedDetail: "No hidden owner detected.",
      unknownDetail: "Hidden owner status unavailable.",
    });

    // Sell & Buy Tax evaluation (normalized 0..100%)
    const evalTax = (kind: "buy" | "sell", pct: number | null) => {
      const id = kind === "sell" ? "eth_sell_tax" : "eth_buy_tax";
      const label = kind === "sell" ? "Sell Tax Rate" : "Buy Tax Rate";
      if (pct === null) {
        factors.push({
          id,
          label,
          severity: "unknown",
          status: "unknown",
          points: 0,
          maxPoints: kind === "sell" ? 50 : 40,
          source: "goplus",
          detail: `${label} unavailable from GoPlus.`,
        });
        return;
      }
      if (pct > 50) {
        const pts = kind === "sell" ? 50 : 40;
        rawScore += pts;
        factors.push({
          id,
          label,
          severity: "critical",
          status: "triggered",
          points: pts,
          maxPoints: pts,
          source: "goplus",
          detail: `Extreme ${kind} tax (${pct.toFixed(1)}% > 50%).`,
        });
      } else if (pct > 15) {
        const pts = kind === "sell" ? 30 : 25;
        rawScore += pts;
        factors.push({
          id,
          label,
          severity: "high",
          status: "triggered",
          points: pts,
          maxPoints: kind === "sell" ? 50 : 40,
          source: "goplus",
          detail: `High ${kind} tax (${pct.toFixed(1)}% > 15%).`,
        });
      } else if (pct > 5) {
        const pts = 10;
        rawScore += pts;
        factors.push({
          id,
          label,
          severity: "medium",
          status: "triggered",
          points: pts,
          maxPoints: kind === "sell" ? 50 : 40,
          source: "goplus",
          detail: `Elevated ${kind} tax (${pct.toFixed(1)}%).`,
        });
      } else {
        factors.push({
          id,
          label,
          severity: "info",
          status: "passed",
          points: 0,
          maxPoints: kind === "sell" ? 50 : 40,
          source: "goplus",
          detail: `${label}: ${pct.toFixed(1)}% (<= 5%).`,
        });
      }
    };

    evalTax("sell", effectiveSecurity.sellTaxPct);
    evalTax("buy", effectiveSecurity.buyTaxPct);

    pushTriStateFactor({
      id: "eth_proxy",
      label: "Upgradeable Proxy Contract",
      state: effectiveSecurity.isProxy,
      severityWhenTriggered: "medium",
      points: 12,
      source: "goplus",
      triggeredDetail: "Implementation logic can be upgraded via proxy.",
      passedDetail: "Non-proxy immutable implementation.",
      unknownDetail: "Proxy check unavailable.",
    });

    pushTriStateFactor({
      id: "eth_pausable",
      label: "Pausable Transfers",
      state: effectiveSecurity.transferPausable,
      severityWhenTriggered: "medium",
      points: 12,
      source: "goplus",
      triggeredDetail: "Admin/owner can pause all token transfers.",
      passedDetail: "Transfers are not globally pausable.",
      unknownDetail: "Transfer pause check unavailable.",
    });

    pushTriStateFactor({
      id: "eth_blacklist",
      label: "Address Blacklist Control",
      state: effectiveSecurity.isBlacklisted,
      severityWhenTriggered: "medium",
      points: 10,
      source: "goplus",
      triggeredDetail: "Contract supports blacklisting wallets from transferring.",
      passedDetail: "No wallet blacklist mechanism flagged.",
      unknownDetail: "Blacklist capability unavailable.",
    });

    pushTriStateFactor({
      id: "eth_whitelist",
      label: "Whitelist Trading Gate",
      state: effectiveSecurity.isWhitelisted,
      severityWhenTriggered: "medium",
      points: 10,
      source: "goplus",
      triggeredDetail: "Transfers gated by address whitelist control.",
      passedDetail: "No whitelist restriction detected.",
      unknownDetail: "Whitelist check unavailable.",
    });
  } else {
    // Solana Mainnet factors (cross-checking GoPlus + live Alchemy getAccountInfo)
    pushTriStateFactor({
      id: "sol_non_transferable",
      label: "Non-Transferable Token Lock",
      state: effectiveSecurity.nonTransferable,
      severityWhenTriggered: "critical",
      points: 85,
      source: "goplus",
      triggeredDetail: "Token mint enforces non-transferable lock (cannot sell/transfer).",
      passedDetail: "Token is transferable.",
      unknownDetail: "Transferability flag unavailable from GoPlus.",
    });

    const hasOnChainMintCheck = input.onChain.verifiedContract && input.onChain.mintAuthority !== undefined;
    pushTriStateFactor({
      id: "sol_mint_authority",
      label: "Active Mint Authority",
      state: effectiveSecurity.isMintable,
      severityWhenTriggered: "high",
      points: 25,
      source: hasOnChainMintCheck ? "alchemy" : "goplus",
      triggeredDetail: hasOnChainMintCheck && input.onChain.mintAuthority
        ? `Active mint authority enabled on-chain (${input.onChain.mintAuthority}).`
        : "Token supply can be diluted via active mint authority.",
      passedDetail: "Mint authority is revoked (null on-chain; fixed supply).",
      unknownDetail: "Mint authority could not be verified on-chain or via GoPlus.",
    });

    const hasOnChainFreezeCheck = input.onChain.verifiedContract && input.onChain.freezeAuthority !== undefined;
    pushTriStateFactor({
      id: "sol_freeze_authority",
      label: "Active Freeze Authority",
      state: effectiveSecurity.isFreezable,
      severityWhenTriggered: "high",
      points: 25,
      source: hasOnChainFreezeCheck ? "alchemy" : "goplus",
      triggeredDetail: hasOnChainFreezeCheck && input.onChain.freezeAuthority
        ? `Active freeze authority enabled on-chain (${input.onChain.freezeAuthority}).`
        : "Authority can freeze holder token accounts.",
      passedDetail: "Freeze authority is revoked (null).",
      unknownDetail: "Freeze authority status unavailable.",
    });

    pushTriStateFactor({
      id: "sol_closable",
      label: "Closable Mint / Program Extension",
      state: effectiveSecurity.isClosable,
      severityWhenTriggered: "high",
      points: 20,
      source: "goplus",
      triggeredDetail: "GoPlus flagged close-account privilege on this mint.",
      passedDetail: "Mint account is not closable.",
      unknownDetail: "Closable privilege unavailable.",
    });

    pushTriStateFactor({
      id: "sol_mutable_metadata",
      label: "Mutable Token Metadata",
      state: effectiveSecurity.isMetadataMutable,
      severityWhenTriggered: "medium",
      points: 10,
      source: "goplus",
      triggeredDetail: "Name, symbol, or metadata URI remains mutable by update authority.",
      passedDetail: "Token metadata is immutable.",
      unknownDetail: "Metadata mutability unavailable.",
    });
  }

  // Cross-chain Holder Concentration (> 50% moderate, > 80% high)
  if (input.top10HolderConcentrationPct === null) {
    factors.push({
      id: "top10_concentration",
      label: "Top-10 Holder Concentration",
      severity: "unknown",
      status: "unknown",
      points: 0,
      maxPoints: 25,
      source: "goplus",
      detail: "Top-10 holder distribution unavailable from GoPlus.",
    });
  } else if (input.top10HolderConcentrationPct > 80) {
    rawScore += 25;
    factors.push({
      id: "top10_concentration",
      label: "Top-10 Holder Concentration",
      severity: "high",
      status: "triggered",
      points: 25,
      maxPoints: 25,
      source: "goplus",
      detail: `Severe concentration: top holders control ${input.top10HolderConcentrationPct.toFixed(1)}% (> 80%).`,
    });
  } else if (input.top10HolderConcentrationPct > 50) {
    rawScore += 15;
    factors.push({
      id: "top10_concentration",
      label: "Top-10 Holder Concentration",
      severity: "medium",
      status: "triggered",
      points: 15,
      maxPoints: 25,
      source: "goplus",
      detail: `Elevated concentration: top holders control ${input.top10HolderConcentrationPct.toFixed(1)}% (> 50%).`,
    });
  } else {
    factors.push({
      id: "top10_concentration",
      label: "Top-10 Holder Concentration",
      severity: "info",
      status: "passed",
      points: 0,
      maxPoints: 25,
      source: "goplus",
      detail: `Top-10 holder share is ${input.top10HolderConcentrationPct.toFixed(1)}% (<= 50%).`,
    });
  }

  // Cross-chain DexScreener Liquidity & Age Context
  if (!input.marketData) {
    factors.push({
      id: "dex_liquidity",
      label: "DEX Liquidity Depth",
      severity: "unknown",
      status: "unknown",
      points: 0,
      maxPoints: 15,
      source: "dexscreener",
      detail: "DexScreener pool liquidity unavailable for this token.",
    });
    factors.push({
      id: "dex_pair_age",
      label: "DEX Pool Maturity (>= 24h)",
      severity: "unknown",
      status: "unknown",
      points: 0,
      maxPoints: 10,
      source: "dexscreener",
      detail: "DEX pair creation timestamp unavailable.",
    });
  } else {
    if (input.marketData.totalLiquidityUsd < 10_000) {
      rawScore += 15;
      factors.push({
        id: "dex_liquidity",
        label: "DEX Liquidity Depth",
        severity: "medium",
        status: "triggered",
        points: 15,
        maxPoints: 15,
        source: "dexscreener",
        detail: `Thin DEX liquidity: $${Math.round(input.marketData.totalLiquidityUsd).toLocaleString("en-US")} (< $10,000).`,
      });
    } else {
      factors.push({
        id: "dex_liquidity",
        label: "DEX Liquidity Depth",
        severity: "info",
        status: "passed",
        points: 0,
        maxPoints: 15,
        source: "dexscreener",
        detail: `Aggregated DEX liquidity is $${Math.round(input.marketData.totalLiquidityUsd).toLocaleString("en-US")}.`,
      });
    }

    if (input.marketData.pairAgeHours === null) {
      factors.push({
        id: "dex_pair_age",
        label: "DEX Pool Maturity (>= 24h)",
        severity: "unknown",
        status: "unknown",
        points: 0,
        maxPoints: 10,
        source: "dexscreener",
        detail: "Earliest pair creation timestamp missing from DexScreener.",
      });
    } else if (input.marketData.pairAgeHours < 24) {
      rawScore += 10;
      factors.push({
        id: "dex_pair_age",
        label: "DEX Pool Maturity (>= 24h)",
        severity: "medium",
        status: "triggered",
        points: 10,
        maxPoints: 10,
        source: "dexscreener",
        detail: `Newly launched DEX pool (${input.marketData.pairAgeHours.toFixed(1)}h old < 24h).`,
      });
    } else {
      factors.push({
        id: "dex_pair_age",
        label: "DEX Pool Maturity (>= 24h)",
        severity: "info",
        status: "passed",
        points: 0,
        maxPoints: 10,
        source: "dexscreener",
        detail: `Oldest tracked DEX pool is ${Math.floor(input.marketData.pairAgeHours / 24)}d ${Math.round(input.marketData.pairAgeHours % 24)}h old.`,
      });
    }
  }

  // Check if critical security verification signals are missing / unindexed
  const criticalEthUnknown =
    input.chain === "ethereum" &&
    (effectiveSecurity.isHoneypot === "unknown" || effectiveSecurity.isOpenSource === "unknown");

  const criticalSolUnknown =
    input.chain === "solana" &&
    !input.goPlusIndexed &&
    (effectiveSecurity.isMintable === "unknown" || effectiveSecurity.isFreezable === "unknown");

  const incompleteSecurityData =
    !input.goPlusIndexed || criticalEthUnknown || criticalSolUnknown;

  if (incompleteSecurityData) {
    const reason = !input.goPlusIndexed
      ? "GoPlus returned unindexed/empty metadata; security verification is incomplete and verdict is floored at CAUTION."
      : "Critical security signals (honeypot or open-source verification) were unknown from upstream; verdict is floored at CAUTION.";
    warnings.push(reason);
    rawScore = Math.max(rawScore, 25);
    factors.unshift({
      id: "incomplete_security_telemetry",
      label: "Incomplete / Unindexed Security Data",
      severity: "medium",
      status: "triggered",
      points: 25,
      maxPoints: 25,
      source: "goplus",
      detail: reason,
    });
  }

  // Reserve CRITICAL_HONEYPOT strictly for confirmed traps/extreme taxes (>50%)
  const hasCriticalHoneypotTrigger =
    effectiveSecurity.isHoneypot === true ||
    effectiveSecurity.cannotSellAll === true ||
    effectiveSecurity.nonTransferable === true ||
    effectiveSecurity.selfdestruct === true ||
    (effectiveSecurity.sellTaxPct !== null && effectiveSecurity.sellTaxPct > 50) ||
    (effectiveSecurity.buyTaxPct !== null && effectiveSecurity.buyTaxPct > 50);

  let finalScore: number;
  let verdict: RiskVerdict;

  if (hasCriticalHoneypotTrigger) {
    finalScore = Math.min(100, Math.max(85, rawScore));
    verdict = "CRITICAL_HONEYPOT";
  } else {
    // Non-honeypot centralization/caution traits never falsely escalate into CRITICAL_HONEYPOT
    finalScore = Math.min(74, Math.max(0, rawScore));
    if (finalScore >= 50) {
      verdict = "HIGH_RISK";
    } else if (finalScore >= 20 || incompleteSecurityData) {
      verdict = "CAUTION";
      if (finalScore < 20) finalScore = 20;
    } else {
      verdict = "SAFE";
    }
  }

  const unknownSignalsCount = factors.filter((f) => f.status === "unknown").length;

  const summary =
    verdict === "CRITICAL_HONEYPOT"
      ? "Critical honeypot or malicious contract trap indicators detected."
      : verdict === "HIGH_RISK"
      ? "Significant centralization, tax, authority, or liquidity risk flags detected."
      : verdict === "CAUTION"
      ? incompleteSecurityData
        ? "Security metadata is incomplete or unindexed; treat contract with caution."
        : "Moderate risk or centralized permission flags detected; review before interacting."
      : "No high-severity security traps or extreme risk factors detected across indexed checks.";

  return {
    riskScore: finalScore,
    verdict,
    summary,
    unknownSignalsCount,
    factors,
    warnings,
    effectiveSecurity,
  };
}
