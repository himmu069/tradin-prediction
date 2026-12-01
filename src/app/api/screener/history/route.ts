import { NextRequest, NextResponse } from "next/server";
import {
  clearContractScans,
  deleteContractScan,
  getContractScans,
} from "@/lib/db";
import type { ContractAuditResult, ContractScanSummary, ScreenerChain, RiskVerdict } from "@/types/contract-screener";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const { searchParams } = new URL(req.url);
    const limitParam = Number(searchParams.get("limit") ?? "25");
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 200) : 25;
    const chainParam = searchParams.get("chain")?.trim().toLowerCase() || undefined;

    if (chainParam && chainParam !== "ethereum" && chainParam !== "solana") {
      return NextResponse.json(
        { ok: false, error: "INVALID_CHAIN", message: "chain must be ethereum or solana" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const rows = getContractScans(limit, chainParam);
    const scans: ContractScanSummary[] = rows.map((row) => {
      let parsedAudit: ContractAuditResult | undefined;
      try {
        parsedAudit = JSON.parse(row.result_json) as ContractAuditResult;
      } catch {
        parsedAudit = undefined;
      }

      return {
        id: row.id,
        chain: row.chain as ScreenerChain,
        address: row.address,
        tokenName: row.token_name,
        tokenSymbol: row.token_symbol,
        riskScore: row.risk_score,
        verdict: row.verdict as RiskVerdict,
        isHoneypot: Boolean(row.is_honeypot),
        buyTax: row.buy_tax,
        sellTax: row.sell_tax,
        liquidityUsd: row.liquidity_usd,
        createdAt: row.created_at,
        audit: parsedAudit,
      };
    });

    return NextResponse.json(
      {
        ok: true,
        count: scans.length,
        scans,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: "DATABASE_ERROR",
        message: err instanceof Error ? err.message : "Failed to load contract scan history",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const { searchParams } = new URL(req.url);
    const idParam = searchParams.get("id")?.trim();

    if (idParam) {
      const deletedCount = deleteContractScan(idParam);
      if (deletedCount === 0) {
        return NextResponse.json(
          {
            ok: false,
            error: "NOT_FOUND",
            message: `Contract scan ${idParam} was not found`,
          },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }

      const remaining = getContractScans(100).length;
      return NextResponse.json(
        {
          ok: true,
          deletedId: idParam,
          deletedCount,
          remaining,
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const purgedCount = clearContractScans();
    return NextResponse.json(
      {
        ok: true,
        purgedCount,
        remaining: 0,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: "DATABASE_ERROR",
        message: err instanceof Error ? err.message : "Failed to delete contract scan history",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
