import { z } from "zod";
import { fetchWithResilience } from "@/lib/resilience";
import type {
  HolderEntry,
  ScreenerChain,
  SecurityPermissionMatrix,
  TriState,
} from "@/types/contract-screener";

export interface GoPlusEVMResult {
  is_honeypot?: string;
  buy_tax?: string;
  sell_tax?: string;
  cannot_buy?: string;
  cannot_sell_all?: string;
  is_open_source?: string;
  is_proxy?: string;
  is_mintable?: string;
  selfdestruct?: string;
  hidden_owner?: string;
  transfer_pausable?: string;
  is_blacklisted?: string;
  is_whitelisted?: string;
  token_name?: string;
  token_symbol?: string;
  holder_count?: string;
  holders?: Array<{
    address?: string;
    balance?: string;
    percent?: string | number;
    is_locked?: number | boolean | string;
    is_contract?: number | boolean | string;
    tag?: string;
  }>;
}

export interface GoPlusSolanaStatusObj {
  status?: string;
  authority?: Array<{ address?: string }> | string;
}

export interface GoPlusSolanaResult {
  trusted_token?: number | string;
  metadata?: { name?: string; symbol?: string; description?: string };
  mintable?: GoPlusSolanaStatusObj | string;
  freezable?: GoPlusSolanaStatusObj | string;
  closable?: GoPlusSolanaStatusObj | string;
  metadata_mutable?: GoPlusSolanaStatusObj | string;
  non_transferable?: string | GoPlusSolanaStatusObj;
  is_mintable?: string;
  is_freezable?: string;
  holder_count?: string | number;
  holders?: Array<{
    account?: string;
    address?: string;
    token_account?: string;
    balance?: string | number;
    percent?: string | number;
    is_locked?: number | boolean | string;
    tag?: string;
  }>;
}

export type GoPlusRawReport = GoPlusEVMResult & GoPlusSolanaResult;

export const GoPlusEnvelopeSchema = z.object({
  code: z.number().optional(),
  message: z.string().optional(),
  result: z.record(z.string(), z.unknown()).nullable().optional(),
});

/**
 * Normalizes GoPlus 0..1 ratio strings (e.g. "0.20" -> 20, "1" -> 100) into 0–100 percentages.
 * Returns null if the upstream value is missing, empty, or invalid.
 */
export function normalizeGoPlusPercent(rawVal: string | number | null | undefined): number | null {
  if (rawVal === null || rawVal === undefined) return null;
  if (typeof rawVal === "string" && rawVal.trim() === "") return null;
  const numeric = typeof rawVal === "number" ? rawVal : Number(rawVal);
  if (!Number.isFinite(numeric) || numeric < 0) return null;
  const pct = Number((numeric * 100).toFixed(2));
  return Math.min(100, Math.max(0, pct));
}

export function toTriState(val: unknown): TriState {
  if (val === true || val === 1 || val === "1") return true;
  if (val === false || val === 0 || val === "0") return false;
  if (val && typeof val === "object" && "status" in val) {
    return toTriState((val as { status?: unknown }).status);
  }
  return "unknown";
}

export async function fetchGoPlusRawSecurity(
  chain: ScreenerChain,
  address: string
): Promise<{
  indexed: boolean;
  rawReport: GoPlusRawReport | null;
  resultMap: Record<string, unknown> | null;
  cached: boolean;
  latencyMs: number;
}> {
  const isSolana = chain === "solana";
  // Ethereum GoPlus keys results by lowercase contract address; Solana keys exact Base58 mint
  const lookupKey = isSolana ? address.trim() : address.trim().toLowerCase();
  const targetUrl = isSolana
    ? `https://api.gopluslabs.io/api/v1/solana/token_security?contract_addresses=${encodeURIComponent(lookupKey)}`
    : `https://api.gopluslabs.io/api/v1/token_security/1?contract_addresses=${encodeURIComponent(lookupKey)}`;

  const res = await fetchWithResilience({
    provider: "goplus",
    url: targetUrl,
    cacheKey: `goplus:${isSolana ? "sol" : "eth"}:${lookupKey}`,
    ttlMs: 30_000,
    timeoutMs: 8000,
    schema: GoPlusEnvelopeSchema,
    fetchInit: {
      headers: {
        Accept: "application/json",
        "User-Agent": "ChainScope-Security-Audit/1.0",
      },
    },
  });

  const resultMap = res.data.result ?? null;
  const rawReport = resultMap?.[lookupKey] as GoPlusRawReport | undefined;
  const indexed = Boolean(rawReport && typeof rawReport === "object" && Object.keys(rawReport).length > 0);

  return {
    indexed,
    rawReport: indexed && rawReport ? rawReport : null,
    resultMap,
    cached: res.cached,
    latencyMs: res.latencyMs,
  };
}

/**
 * Legacy response normalizer preserved cleanly for Module 12 GoPlusSecuritySection (/api/security/goplus).
 */
export function normalizeGoPlusLegacyReport(
  raw: GoPlusRawReport,
  isSolana: boolean,
  address: string,
  chainParam: string
) {
  const threatFlags: string[] = [];
  let isHoneypot = false;
  let buyTax = 0;
  let sellTax = 0;
  let isOpenSource = true;
  let tokenName = "";
  let tokenSymbol = "";
  let isMintable = false;
  let isProxy = false;

  if (isSolana) {
    tokenName = raw.metadata?.name ?? "SPL Token";
    tokenSymbol = raw.metadata?.symbol ?? "TOKEN";
    isMintable = toTriState(raw.mintable ?? raw.is_mintable) === true;

    if (toTriState(raw.freezable ?? raw.is_freezable) === true) {
      threatFlags.push("FREEZABLE_AUTHORITY");
    }
    if (isMintable) threatFlags.push("MINTABLE_AUTHORITY");
    if (toTriState(raw.metadata_mutable) === true) threatFlags.push("MUTABLE_METADATA");
    if (toTriState(raw.closable) === true) threatFlags.push("CLOSABLE_ACCOUNT");
    if (toTriState(raw.non_transferable) === true) {
      threatFlags.push("NON_TRANSFERABLE");
      isHoneypot = true;
    }
    if (raw.trusted_token === 0 || raw.trusted_token === "0") {
      threatFlags.push("UNVERIFIED_MINT");
    }
  } else {
    tokenName = raw.token_name ?? "EVM Token";
    tokenSymbol = raw.token_symbol ?? "TOKEN";
    isHoneypot = toTriState(raw.is_honeypot) === true;
    buyTax = normalizeGoPlusPercent(raw.buy_tax) ?? 0;
    sellTax = normalizeGoPlusPercent(raw.sell_tax) ?? 0;
    isOpenSource = toTriState(raw.is_open_source) === true;
    isMintable = toTriState(raw.is_mintable) === true;
    isProxy = toTriState(raw.is_proxy) === true;

    if (isHoneypot) threatFlags.push("HONEYPOT_DETECTED");
    if (buyTax > 10) threatFlags.push(`HIGH_BUY_TAX (${buyTax.toFixed(1)}%)`);
    if (sellTax > 10) threatFlags.push(`HIGH_SELL_TAX (${sellTax.toFixed(1)}%)`);
    if (toTriState(raw.cannot_buy) === true) threatFlags.push("CANNOT_BUY");
    if (toTriState(raw.cannot_sell_all) === true) threatFlags.push("CANNOT_SELL_ALL");
    if (!isOpenSource) threatFlags.push("CLOSED_SOURCE");
    if (isProxy) threatFlags.push("UPGRADABLE_PROXY");
    if (isMintable) threatFlags.push("MINTABLE_TOKEN");
    if (toTriState(raw.selfdestruct) === true) threatFlags.push("SELFDESTRUCT_OPCODE");
    if (toTriState(raw.transfer_pausable) === true) threatFlags.push("PAUSABLE_TRANSFERS");
  }

  const isCritical =
    isHoneypot ||
    buyTax > 25 ||
    sellTax > 25 ||
    threatFlags.includes("NON_TRANSFERABLE");

  return {
    success: true,
    address,
    chain: chainParam === "1" ? "Ethereum (Mainnet)" : "Solana (Mainnet)",
    tokenName,
    tokenSymbol,
    isHoneypot,
    buyTax,
    sellTax,
    isOpenSource,
    isMintable,
    isProxy,
    riskLevel: (isCritical ? "CRITICAL" : "LOW") as "CRITICAL" | "LOW",
    threatFlags,
    holderCount:
      raw.holder_count !== undefined && raw.holder_count !== null
        ? String(raw.holder_count)
        : undefined,
    source: "GoPlus Security API",
    timestamp: new Date().toISOString(),
  };
}

export interface ExtractedGoPlusScreenerData {
  tokenName: string | null;
  tokenSymbol: string | null;
  security: SecurityPermissionMatrix;
  holderCount: number | null;
  topHolders: HolderEntry[];
  top10HolderConcentrationPct: number | null;
}

export function extractScreenerSecuritySignals(
  chain: ScreenerChain,
  raw: GoPlusRawReport | null
): ExtractedGoPlusScreenerData {
  if (!raw) {
    return {
      tokenName: null,
      tokenSymbol: null,
      security: {
        buyTaxPct: null,
        sellTaxPct: null,
        isHoneypot: "unknown",
        cannotBuy: "unknown",
        cannotSellAll: "unknown",
        isOpenSource: "unknown",
        isProxy: "unknown",
        selfdestruct: "unknown",
        hiddenOwner: "unknown",
        transferPausable: "unknown",
        isBlacklisted: "unknown",
        isWhitelisted: "unknown",
        isMintable: "unknown",
        isFreezable: "unknown",
        isClosable: "unknown",
        isMetadataMutable: "unknown",
        nonTransferable: "unknown",
      },
      holderCount: null,
      topHolders: [],
      top10HolderConcentrationPct: null,
    };
  }

  const isSolana = chain === "solana";
  const tokenName = (isSolana ? raw.metadata?.name : raw.token_name)?.trim() || null;
  const tokenSymbol = (isSolana ? raw.metadata?.symbol : raw.token_symbol)?.trim() || null;

  const holderCountRaw =
    raw.holder_count !== undefined && raw.holder_count !== null
      ? Number(raw.holder_count)
      : NaN;
  const holderCount = Number.isFinite(holderCountRaw) && holderCountRaw >= 0 ? holderCountRaw : null;

  interface GoPlusHolderRaw {
    address?: string;
    account?: string;
    token_account?: string;
    balance?: string | number;
    percent?: string | number;
    is_locked?: number | boolean | string;
    is_contract?: number | boolean | string;
    tag?: string;
  }

  const rawHolders = Array.isArray(raw.holders)
    ? (raw.holders as GoPlusHolderRaw[])
    : [];

  const topHolders: HolderEntry[] = rawHolders
    .map((h): HolderEntry | null => {
      const pct = normalizeGoPlusPercent(h.percent);
      const addr = (h.address ?? h.account ?? h.token_account ?? "").trim();
      if (!addr || pct === null) return null;
      return {
        address: isSolana ? addr : addr.toLowerCase(),
        percent: pct,
        balance: h.balance !== undefined && h.balance !== null ? String(h.balance) : null,
        isLocked: toTriState(h.is_locked) === true,
        isContract: toTriState(h.is_contract) === true,
        tag: h.tag?.trim() || null,
      };
    })
    .filter((h): h is HolderEntry => h !== null)
    .slice(0, 10);

  const top10HolderConcentrationPct =
    topHolders.length > 0
      ? Number(
          Math.min(
            100,
            topHolders.reduce((sum, h) => sum + h.percent, 0)
          ).toFixed(2)
        )
      : null;

  if (isSolana) {
    const nonTransferable = toTriState(raw.non_transferable);
    return {
      tokenName,
      tokenSymbol,
      security: {
        buyTaxPct: null,
        sellTaxPct: null,
        isHoneypot: nonTransferable === true ? true : nonTransferable === false ? false : "unknown",
        cannotBuy: "unknown",
        cannotSellAll: nonTransferable,
        isOpenSource: "unknown",
        isProxy: "unknown",
        selfdestruct: "unknown",
        hiddenOwner: "unknown",
        transferPausable: "unknown",
        isBlacklisted: "unknown",
        isWhitelisted: "unknown",
        isMintable: toTriState(raw.mintable ?? raw.is_mintable),
        isFreezable: toTriState(raw.freezable ?? raw.is_freezable),
        isClosable: toTriState(raw.closable),
        isMetadataMutable: toTriState(raw.metadata_mutable),
        nonTransferable,
      },
      holderCount,
      topHolders,
      top10HolderConcentrationPct,
    };
  }

  return {
    tokenName,
    tokenSymbol,
    security: {
      buyTaxPct: normalizeGoPlusPercent(raw.buy_tax),
      sellTaxPct: normalizeGoPlusPercent(raw.sell_tax),
      isHoneypot: toTriState(raw.is_honeypot),
      cannotBuy: toTriState(raw.cannot_buy),
      cannotSellAll: toTriState(raw.cannot_sell_all),
      isOpenSource: toTriState(raw.is_open_source),
      isProxy: toTriState(raw.is_proxy),
      selfdestruct: toTriState(raw.selfdestruct),
      hiddenOwner: toTriState(raw.hidden_owner),
      transferPausable: toTriState(raw.transfer_pausable),
      isBlacklisted: toTriState(raw.is_blacklisted),
      isWhitelisted: toTriState(raw.is_whitelisted),
      isMintable: toTriState(raw.is_mintable),
      isFreezable: "unknown",
      isClosable: "unknown",
      isMetadataMutable: "unknown",
      nonTransferable: "unknown",
    },
    holderCount,
    topHolders,
    top10HolderConcentrationPct,
  };
}
