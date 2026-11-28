import { NextRequest, NextResponse } from "next/server";
import {
  clearQuarantineLogs,
  countQuarantineLogs,
  deleteQuarantineLog,
  getQuarantineLogs,
} from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const { searchParams } = new URL(req.url);
    const limitParam = Number(searchParams.get("limit") ?? "100");
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 500) : 100;

    const rows = getQuarantineLogs(limit);
    const totalQuarantined = countQuarantineLogs();

    const records = rows.map((row) => ({
      id: row.id,
      reason: row.reason,
      rawPayload: row.raw_payload,
      source: "SQLite Quarantine Log",
      createdAt: row.created_at,
      timestamp: Date.parse(row.created_at) || Date.now(),
    }));

    return NextResponse.json(
      {
        records,
        stats: {
          totalQuarantined,
          lastQuarantineTimestamp: records[0]?.timestamp ?? null,
          activeQuarantineVault: "SQLite Quarantine Vault (node:sqlite)",
        },
      },
      {
        headers: { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" },
      }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: "DATABASE_ERROR",
        message: err instanceof Error ? err.message : "Failed to load quarantine logs",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const { searchParams } = new URL(req.url);
    const idParam = searchParams.get("id");

    if (idParam !== null) {
      const id = Number(idParam);
      if (!Number.isInteger(id) || id <= 0) {
        return NextResponse.json(
          { error: "INVALID_ID", message: "id must be a positive integer" },
          { status: 400 }
        );
      }
      const deleted = deleteQuarantineLog(id);
      const remaining = countQuarantineLogs();
      return NextResponse.json({
        success: true,
        purgedCount: deleted,
        remaining,
      });
    }

    const purgedCount = clearQuarantineLogs();
    const remaining = countQuarantineLogs();

    return NextResponse.json({
      success: true,
      message: "Quarantine logs purged from SQLite",
      purgedCount,
      remaining,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "DATABASE_ERROR",
        message: err instanceof Error ? err.message : "Failed to purge quarantine logs",
      },
      { status: 500 }
    );
  }
}
