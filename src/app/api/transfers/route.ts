import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getAlertEvents,
  getWatchedWallets,
  markAlertEventRead,
  markAllAlertEventsRead,
  type AlertEventRow,
} from "@/lib/db";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

const PatchTransfersSchema = z.union([
  z.object({
    markAll: z.literal(true),
    isRead: z.boolean().optional(),
    walletAddress: z.string().trim().min(1).optional(),
  }),
  z.object({
    id: z.string().trim().min(1, "Alert id is required"),
    isRead: z.boolean().optional(),
  }),
]);

function formatNativeAmount(amount: number | null, symbol: string): string {
  if (amount === null || !Number.isFinite(amount)) {
    return symbol || "—";
  }
  const formatted = amount >= 1000
    ? amount.toLocaleString("en-US", { maximumFractionDigits: 2 })
    : amount >= 1
    ? amount.toLocaleString("en-US", { maximumFractionDigits: 4 })
    : amount.toFixed(6).replace(/\.?0+$/, "");
  return `${formatted} ${symbol}`.trim();
}

function serializeAlertRow(
  row: AlertEventRow,
  labelMap: Map<string, string>
) {
  const chain = row.chain ?? (row.wallet_address.startsWith("0x") ? "ethereum" : "solana");
  const walletKey = chain === "ethereum" ? row.wallet_address.toLowerCase() : row.wallet_address;
  const label =
    labelMap.get(walletKey) ??
    (chain === "ethereum" ? "Watched ETH Wallet" : "Watched SOL Wallet");
  const symbol = row.token_symbol || (chain === "ethereum" ? "ETH" : "SOL");
  const eventType = (row.event_type?.toUpperCase() || "TRANSFER") as "SWAP" | "TRANSFER" | "POOL";
  const explorerUrl =
    chain === "ethereum"
      ? `https://etherscan.io/tx/${row.tx_hash}`
      : `https://solscan.io/tx/${row.tx_hash}`;

  return {
    id: row.id,
    chain,
    eventType,
    entityLabel: label,
    address: row.wallet_address,
    walletAddress: row.wallet_address,
    token: symbol,
    tokenSymbol: symbol,
    amountNative: row.amount_native,
    amountUsd: row.amount_usd,
    tokenAmount: formatNativeAmount(row.amount_native, symbol),
    txHash: row.tx_hash,
    explorerUrl,
    timestamp: Date.parse(row.timestamp) || Date.now(),
    createdAt: row.timestamp,
    isRead: Boolean(row.is_read),
  };
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const url = new URL(req.url);
    const minUsdParam = Number(url.searchParams.get("minUsd") ?? "0");
    const minUsd = Number.isFinite(minUsdParam) && minUsdParam > 0 ? minUsdParam : undefined;
    const token = url.searchParams.get("token")?.trim() || undefined;
    const walletAddress = url.searchParams.get("walletAddress")?.trim() || undefined;
    const chain = url.searchParams.get("chain")?.trim().toLowerCase() || undefined;
    const unreadOnly = url.searchParams.get("unreadOnly") === "true" || url.searchParams.get("unreadOnly") === "1";
    const limitParam = Number(url.searchParams.get("limit") ?? "100");
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 500) : 100;

    if (chain && chain !== "ethereum" && chain !== "solana") {
      return NextResponse.json(
        { ok: false, error: "INVALID_CHAIN", message: "chain must be ethereum or solana" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const wallets = getWatchedWallets();
    const labelMap = new Map<string, string>();
    for (const w of wallets) {
      const key = w.chain === "ethereum" ? w.address.toLowerCase() : w.address;
      if (w.label) labelMap.set(key, w.label);
    }

    const rows = getAlertEvents({
      walletAddress,
      chain,
      unreadOnly,
      minUsd,
      token,
      limit,
    });

    const signals = rows.map((row) => serializeAlertRow(row, labelMap));
    const unreadCount = getAlertEvents({ unreadOnly: true, limit: 500 }).length;

    return NextResponse.json(
      {
        ok: true,
        count: signals.length,
        unreadCount,
        signals,
        timestamp: new Date().toISOString(),
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: "DATABASE_ERROR",
        message: err instanceof Error ? err.message : "Failed to load SQLite alert events",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function PATCH(req: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "INVALID_JSON", message: "Request body must be valid JSON" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = PatchTransfersSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "VALIDATION_ERROR",
        message: parsed.error.issues.map((i) => i.message).join("; "),
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    let updatedCount = 0;
    if ("markAll" in parsed.data) {
      updatedCount = markAllAlertEventsRead(
        parsed.data.isRead ?? true,
        parsed.data.walletAddress
      );
    } else {
      updatedCount = markAlertEventRead(
        parsed.data.id,
        parsed.data.isRead ?? true
      );
      if (updatedCount === 0) {
        return NextResponse.json(
          {
            ok: false,
            error: "NOT_FOUND",
            message: `Alert ${parsed.data.id} was not found`,
          },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }
    }

    const unreadCount = getAlertEvents({ unreadOnly: true, limit: 500 }).length;
    return NextResponse.json(
      {
        ok: true,
        updatedCount,
        unreadCount,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: "DATABASE_ERROR",
        message: err instanceof Error ? err.message : "Failed to update alert read state",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
