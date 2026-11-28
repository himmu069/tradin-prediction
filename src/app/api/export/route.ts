import { NextRequest, NextResponse } from "next/server";
import { getAlertEvents, getWatchedWallets } from "@/lib/db";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  const raw = String(value);
  const formulaSafe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  const escaped = formulaSafe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const url = new URL(req.url);
    const type = (url.searchParams.get("type") ?? "signals").toLowerCase();
    const format = (url.searchParams.get("format") ?? "json").toLowerCase();
    const walletAddress = url.searchParams.get("walletAddress")?.trim() || undefined;
    const chain = url.searchParams.get("chain")?.trim().toLowerCase() || undefined;
    const unreadOnly = url.searchParams.get("unreadOnly") === "true" || url.searchParams.get("unreadOnly") === "1";

    if (type !== "signals" && type !== "entities") {
      return NextResponse.json(
        { ok: false, error: "INVALID_TYPE", message: "type must be signals or entities" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (format !== "csv" && format !== "json") {
      return NextResponse.json(
        { ok: false, error: "INVALID_FORMAT", message: "format must be csv or json" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (type === "entities") {
      const wallets = getWatchedWallets(chain);
      if (format === "csv") {
        const header = "address,chain,label,min_usd,token_filter,created_at\n";
        const rows = wallets
          .map((w) =>
            [
              escapeCsvCell(w.address),
              escapeCsvCell(w.chain),
              escapeCsvCell(w.label ?? ""),
              w.min_usd,
              escapeCsvCell(w.token_filter ?? ""),
              escapeCsvCell(w.created_at),
            ].join(",")
          )
          .join("\n");
        return new NextResponse(header + rows, {
          status: 200,
          headers: {
            ...NO_STORE_HEADERS,
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": 'attachment; filename="watched_wallets.csv"',
          },
        });
      }

      return NextResponse.json(wallets, { status: 200, headers: NO_STORE_HEADERS });
    }

    const alerts = getAlertEvents({
      walletAddress,
      chain,
      unreadOnly,
      limit: 500,
    });

    if (format === "csv") {
      const header =
        "id,wallet_address,chain,tx_hash,event_type,token_symbol,amount_native,amount_usd,timestamp,is_read\n";
      const rows = alerts
        .map((a) =>
          [
            escapeCsvCell(a.id),
            escapeCsvCell(a.wallet_address),
            escapeCsvCell(a.chain ?? ""),
            escapeCsvCell(a.tx_hash),
            escapeCsvCell(a.event_type ?? ""),
            escapeCsvCell(a.token_symbol),
            a.amount_native ?? "",
            a.amount_usd ?? "",
            escapeCsvCell(a.timestamp),
            a.is_read ? "YES" : "NO",
          ].join(",")
        )
        .join("\n");

      return new NextResponse(header + rows, {
        status: 200,
        headers: {
          ...NO_STORE_HEADERS,
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="alert_events.csv"',
        },
      });
    }

    return NextResponse.json(alerts, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: "DATABASE_ERROR",
        message: err instanceof Error ? err.message : "Failed to export SQLite records",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
