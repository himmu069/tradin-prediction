import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  deleteWatchedWallet,
  getWatchedWallets,
  upsertWatchedWallet,
  type WatchedWalletRow,
} from "@/lib/db";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

export const ETH_WALLET_REGEX = /^0x[a-fA-F0-9]{40}$/;
export const SOL_WALLET_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const PostWalletBodySchema = z.object({
  address: z.string().trim().min(1, "Wallet address is required"),
  chain: z.enum(["ethereum", "solana"]).optional(),
  label: z.string().trim().max(80, "Label must be 80 characters or fewer").optional(),
  minUsd: z.coerce.number().finite().min(0, "minUsd must be >= 0").optional(),
  min_usd: z.coerce.number().finite().min(0, "min_usd must be >= 0").optional(),
  minThreshold: z.coerce.number().finite().min(0, "minThreshold must be >= 0").optional(),
  tokenFilter: z.union([z.string(), z.array(z.string())]).nullable().optional(),
  token_filter: z.union([z.string(), z.array(z.string())]).nullable().optional(),
  tokens: z.union([z.string(), z.array(z.string())]).nullable().optional(),
});

function inferOrVerifyChain(
  address: string,
  requestedChain?: "ethereum" | "solana"
): { chain: "ethereum" | "solana"; normalizedAddress: string } | { error: string } {
  const isEth = ETH_WALLET_REGEX.test(address);
  const isSol = SOL_WALLET_REGEX.test(address);

  if (requestedChain === "ethereum") {
    if (!isEth) {
      return {
        error: "Invalid Ethereum address. Expected a 42-character 0x hexadecimal address.",
      };
    }
    return { chain: "ethereum", normalizedAddress: address.toLowerCase() };
  }

  if (requestedChain === "solana") {
    if (!isSol) {
      return {
        error: "Invalid Solana address. Expected a 32–44 character Base58 public key.",
      };
    }
    return { chain: "solana", normalizedAddress: address };
  }

  if (isEth) {
    return { chain: "ethereum", normalizedAddress: address.toLowerCase() };
  }
  if (isSol) {
    return { chain: "solana", normalizedAddress: address };
  }

  return {
    error:
      "Address must be a valid Ethereum (0x...) or Solana (Base58 32–44 char) address.",
  };
}

function normalizeTokenFilter(raw: string | string[] | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const list = Array.isArray(raw) ? raw : raw.split(/[\s,;]+/);
  const cleaned = Array.from(
    new Set(
      list
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s.length > 0 && s !== "ALL")
    )
  );
  return cleaned.length > 0 ? cleaned.join(",") : null;
}

export function serializeWatchedWallet(row: WatchedWalletRow) {
  const tokens = row.token_filter
    ? row.token_filter
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
    : [];

  return {
    id: row.address,
    address: row.address,
    chain: row.chain,
    label: row.label ?? (row.chain === "ethereum" ? "ETH Wallet" : "SOL Wallet"),
    minUsd: row.min_usd,
    min_usd: row.min_usd,
    minThreshold: row.min_usd,
    tokenFilter: row.token_filter,
    token_filter: row.token_filter,
    tokens,
    createdAt: Date.parse(row.created_at) || Date.now(),
    created_at: row.created_at,
  };
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  try {
    const { searchParams } = new URL(req.url);
    const chainParam = searchParams.get("chain")?.trim().toLowerCase();
    if (chainParam && chainParam !== "ethereum" && chainParam !== "solana") {
      return NextResponse.json(
        { ok: false, error: "INVALID_CHAIN", message: "chain must be ethereum or solana" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const rows = getWatchedWallets(chainParam || undefined);
    const wallets = rows.map(serializeWatchedWallet);

    return NextResponse.json(
      {
        ok: true,
        count: wallets.length,
        wallets,
        entities: wallets,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: "DATABASE_ERROR",
        message: err instanceof Error ? err.message : "Failed to load watched wallets",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "INVALID_JSON", message: "Request body must be valid JSON" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = PostWalletBodySchema.safeParse(rawBody);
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

  const resolved = inferOrVerifyChain(parsed.data.address, parsed.data.chain);
  if ("error" in resolved) {
    return NextResponse.json(
      { ok: false, error: "INVALID_ADDRESS", message: resolved.error },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const minUsd =
    parsed.data.minUsd ?? parsed.data.min_usd ?? parsed.data.minThreshold ?? 0;
  const tokenFilter = normalizeTokenFilter(
    parsed.data.tokenFilter ?? parsed.data.token_filter ?? parsed.data.tokens
  );
  const label =
    parsed.data.label && parsed.data.label.length > 0
      ? parsed.data.label
      : resolved.chain === "ethereum"
      ? "Watched ETH Wallet"
      : "Watched SOL Wallet";

  try {
    const saved = upsertWatchedWallet({
      address: resolved.normalizedAddress,
      chain: resolved.chain,
      label,
      minUsd,
      tokenFilter,
    });
    const serialized = serializeWatchedWallet(saved);
    const all = getWatchedWallets().map(serializeWatchedWallet);

    return NextResponse.json(
      {
        ok: true,
        wallet: serialized,
        entity: serialized,
        totalCount: all.length,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: "DATABASE_WRITE_FAILED",
        message: err instanceof Error ? err.message : "Failed to save watched wallet",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  try {
    const url = new URL(req.url);
    let address = url.searchParams.get("address")?.trim() ?? "";
    if (!address) {
      const body = (await req.json().catch(() => null)) as { address?: string } | null;
      address = body?.address?.trim() ?? "";
    }

    if (!address) {
      return NextResponse.json(
        { ok: false, error: "MISSING_ADDRESS", message: "Missing wallet address" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (!ETH_WALLET_REGEX.test(address) && !SOL_WALLET_REGEX.test(address)) {
      return NextResponse.json(
        {
          ok: false,
          error: "INVALID_ADDRESS",
          message: "Address must be a valid Ethereum or Solana wallet address",
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const deletedCount = deleteWatchedWallet(address);
    if (deletedCount === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: "NOT_FOUND",
          message: `Wallet ${address} is not in the SQLite watchlist`,
        },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const remaining = getWatchedWallets().map(serializeWatchedWallet);
    return NextResponse.json(
      {
        ok: true,
        deletedAddress: address,
        deletedCount,
        remainingCount: remaining.length,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: "DATABASE_ERROR",
        message: err instanceof Error ? err.message : "Failed to delete watched wallet",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
