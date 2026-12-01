import { NextRequest, NextResponse } from "next/server";
import { isValidChainAddress, UpstreamError } from "@/lib/resilience";
import {
  fetchGoPlusRawSecurity,
  normalizeGoPlusLegacyReport,
} from "@/lib/goplus";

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

  try {
    const res = await fetchGoPlusRawSecurity(
      isSolana ? "solana" : "ethereum",
      rawAddress
    );

    if (!res.indexed || !res.rawReport) {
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

    const normalized = normalizeGoPlusLegacyReport(
      res.rawReport,
      isSolana,
      rawAddress,
      isSolana ? "solana" : "1"
    );

    return NextResponse.json({
      code: 1,
      message: "OK",
      cached: res.cached,
      latencyMs: res.latencyMs,
      result: res.resultMap,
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
