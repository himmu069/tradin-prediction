import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  fetchWithResilience,
  isValidChainAddress,
  UpstreamError,
} from "@/lib/resilience";

interface GoPlusEVMResult {
  is_honeypot?: string;
  buy_tax?: string;
  sell_tax?: string;
  cannot_buy?: string;
  cannot_sell_all?: string;
  is_open_source?: string;
  is_proxy?: string;
  is_mintable?: string;
  selfdestruct?: string;
  transfer_pausable?: string;
  token_name?: string;
  token_symbol?: string;
  holder_count?: string;
}

interface GoPlusSolanaResult {
  trusted_token?: number;
  metadata?: { name?: string; symbol?: string; description?: string };
  mintable?: { status?: string };
  freezable?: { status?: string };
  closable?: { status?: string };
  metadata_mutable?: { status?: string };
  non_transferable?: string;
  holder_count?: string;
}

const GoPlusEnvelopeSchema = z.object({
  code: z.number().optional(),
  message: z.string().optional(),
  result: z.record(z.string(), z.unknown()).nullable().optional(),
});

export async function GET(req: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(req.url);
  const rawChain = (searchParams.get("chain") ?? "1").trim().toLowerCase();
  const rawAddress = (searchParams.get("address") ?? "").trim();

  if (!rawAddress) {
    return NextResponse.json(
      { code: 0, message: "Missing required parameter: address", success: false },
      { status: 400 }
    );
  }

  const isSolana = rawChain === "solana" || rawChain === "sol";
  const isEthereum = rawChain === "1" || rawChain === "ethereum" || rawChain === "eth";

  if (!isSolana && !isEthereum) {
    return NextResponse.json(
      {
        code: 0,
        success: false,
        error: "UNSUPPORTED_CHAIN",
        message: "Only Ethereum Mainnet (1) and Solana Mainnet (solana) are supported.",
      },
      { status: 400 }
    );
  }

  if (isSolana && !isValidChainAddress(rawAddress, "solana")) {
    return NextResponse.json(
      {
        code: 0,
        message: "Please enter a valid Solana Base58 token address.",
        error: { message: "Please enter a valid Solana Base58 token address." },
        success: false,
      },
      { status: 400 }
    );
  }

  if (isEthereum && !isValidChainAddress(rawAddress, "ethereum")) {
    return NextResponse.json(
      {
        code: 0,
        message: "Please enter a valid EVM 0x contract address.",
        error: { message: "Please enter a valid EVM 0x contract address." },
        success: false,
      },
      { status: 400 }
    );
  }

  const lookupKey = isSolana ? rawAddress : rawAddress.toLowerCase();
  const targetUrl = isSolana
    ? `https://api.gopluslabs.io/api/v1/solana/token_security?contract_addresses=${encodeURIComponent(rawAddress)}`
    : `https://api.gopluslabs.io/api/v1/token_security/1?contract_addresses=${encodeURIComponent(lookupKey)}`;

  try {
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
    const rawReport = resultMap?.[lookupKey] as
      | (GoPlusEVMResult & GoPlusSolanaResult)
      | undefined;

    if (!rawReport || Object.keys(rawReport).length === 0) {
      return NextResponse.json(
        {
          code: 0,
          success: false,
          error: "CONTRACT_NOT_FOUND",
          message: "GoPlus returned no security metadata for this contract address.",
        },
        { status: 404 }
      );
    }

    const normalized = normalizeGoPlusReport(
      rawReport,
      isSolana,
      rawAddress,
      isSolana ? "solana" : "1"
    );

    return NextResponse.json({
      code: 1,
      message: "OK",
      cached: res.cached,
      latencyMs: res.latencyMs,
      result: resultMap,
      report: normalized,
      ...normalized,
    });
  } catch (err) {
    if (err instanceof UpstreamError) {
      return NextResponse.json(
        {
          code: 0,
          success: false,
          error: err.statusCode === 429 ? "UPSTREAM_RATE_LIMITED" : "UPSTREAM_UNAVAILABLE",
          message: err.message,
          provider: err.provider,
          quarantinedId: err.quarantinedId,
        },
        {
          status: err.statusCode,
          headers:
            err.statusCode === 429 && err.retryAfterSeconds
              ? { "Retry-After": String(err.retryAfterSeconds) }
              : undefined,
        }
      );
    }

    return NextResponse.json(
      {
        code: 0,
        success: false,
        error: "UPSTREAM_UNAVAILABLE",
        message: err instanceof Error ? err.message : "GoPlus security check failed",
      },
      { status: 502 }
    );
  }
}

function normalizeGoPlusReport(
  raw: GoPlusEVMResult & GoPlusSolanaResult,
  isSolana: boolean,
  address: string,
  chain: string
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
    isMintable = raw.mintable?.status === "1";

    if (raw.freezable?.status === "1") threatFlags.push("FREEZABLE_AUTHORITY");
    if (isMintable) threatFlags.push("MINTABLE_AUTHORITY");
    if (raw.metadata_mutable?.status === "1") threatFlags.push("MUTABLE_METADATA");
    if (raw.closable?.status === "1") threatFlags.push("CLOSABLE_ACCOUNT");
    if (raw.non_transferable === "1") {
      threatFlags.push("NON_TRANSFERABLE");
      isHoneypot = true;
    }
    if (raw.trusted_token === 0) threatFlags.push("UNVERIFIED_MINT");
  } else {
    tokenName = raw.token_name ?? "EVM Token";
    tokenSymbol = raw.token_symbol ?? "TOKEN";
    isHoneypot = raw.is_honeypot === "1";
    buyTax = raw.buy_tax ? parseFloat(raw.buy_tax) * 100 : 0;
    sellTax = raw.sell_tax ? parseFloat(raw.sell_tax) * 100 : 0;
    isOpenSource = raw.is_open_source === "1";
    isMintable = raw.is_mintable === "1";
    isProxy = raw.is_proxy === "1";

    if (isHoneypot) threatFlags.push("HONEYPOT_DETECTED");
    if (buyTax > 10) threatFlags.push(`HIGH_BUY_TAX (${buyTax.toFixed(1)}%)`);
    if (sellTax > 10) threatFlags.push(`HIGH_SELL_TAX (${sellTax.toFixed(1)}%)`);
    if (raw.cannot_buy === "1") threatFlags.push("CANNOT_BUY");
    if (raw.cannot_sell_all === "1") threatFlags.push("CANNOT_SELL_ALL");
    if (!isOpenSource) threatFlags.push("CLOSED_SOURCE");
    if (isProxy) threatFlags.push("UPGRADABLE_PROXY");
    if (isMintable) threatFlags.push("MINTABLE_TOKEN");
    if (raw.selfdestruct === "1") threatFlags.push("SELFDESTRUCT_OPCODE");
    if (raw.transfer_pausable === "1") threatFlags.push("PAUSABLE_TRANSFERS");
  }

  const isCritical =
    isHoneypot ||
    buyTax > 25 ||
    sellTax > 25 ||
    threatFlags.includes("NON_TRANSFERABLE");

  return {
    success: true,
    address,
    chain: chain === "1" ? "Ethereum (Mainnet)" : "Solana (Mainnet)",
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
    holderCount: raw.holder_count,
    source: "GoPlus Security API",
    timestamp: new Date().toISOString(),
  };
}
