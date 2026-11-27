import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { clearQuarantineLogs, closeDb, recordApiMetric } from "@/lib/db";
import { POST as sanitizePost } from "@/app/api/sanitize/route";
import {
  DELETE as quarantineDelete,
  GET as quarantineGet,
} from "@/app/api/quarantine/route";
import { collectDiagnostics, GET as diagnosticsGet } from "@/app/api/diagnostics/route";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "chainscope-routes-test-"));
const tempDbPath = path.join(tempDir, "test-chainscope.db");
const originalDbEnv = process.env.CHAINSCOPE_DB_PATH;
const originalEthUrl = process.env.ETH_RPC_URL;
const originalSolUrl = process.env.SOLANA_RPC_URL;
const originalAlchemyKey = process.env.ALCHEMY_API_KEY;

beforeEach(() => {
  process.env.CHAINSCOPE_DB_PATH = tempDbPath;
  closeDb();
  clearQuarantineLogs();
});

afterAll(() => {
  closeDb();
  if (originalDbEnv === undefined) delete process.env.CHAINSCOPE_DB_PATH;
  else process.env.CHAINSCOPE_DB_PATH = originalDbEnv;

  if (originalEthUrl === undefined) delete process.env.ETH_RPC_URL;
  else process.env.ETH_RPC_URL = originalEthUrl;

  if (originalSolUrl === undefined) delete process.env.SOLANA_RPC_URL;
  else process.env.SOLANA_RPC_URL = originalSolUrl;

  if (originalAlchemyKey === undefined) delete process.env.ALCHEMY_API_KEY;
  else process.env.ALCHEMY_API_KEY = originalAlchemyKey;

  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("/api/sanitize and /api/quarantine route handlers", () => {
  it("persists rejected payloads to SQLite quarantine_logs and supports GET/DELETE", async () => {
    const batch = [
      {
        chainId: "solana",
        dexId: "raydium",
        pairAddress: "So11111111111111111111111111111111111111112",
        baseToken: {
          address: "So11111111111111111111111111111111111111112",
          symbol: "SOL",
        },
        priceUsd: 184.6,
        liquidityUsd: 2500000,
      },
      { chainId: "solana", priceUsd: -5 },
      { bad: "<script>alert(1)</script>" },
    ];

    const sanitizeReq = new NextRequest("http://localhost:3000/api/sanitize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ records: batch }),
    });

    const sanitizeRes = await sanitizePost(sanitizeReq);
    expect(sanitizeRes.status).toBe(200);
    const sanitizeBody = await sanitizeRes.json();
    expect(sanitizeBody.total).toBe(3);
    expect(sanitizeBody.accepted).toBe(1);
    expect(sanitizeBody.quarantined).toBe(2);
    expect(sanitizeBody.quarantinedRecords).toHaveLength(2);

    // Verify GET /api/quarantine returns the 2 rows persisted in SQLite
    const getRes = await quarantineGet(
      new NextRequest("http://localhost:3000/api/quarantine")
    );
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.stats.totalQuarantined).toBe(2);
    expect(getBody.records).toHaveLength(2);

    const firstId = getBody.records[0].id as number;
    const deleteOneRes = await quarantineDelete(
      new NextRequest(`http://localhost:3000/api/quarantine?id=${firstId}`, {
        method: "DELETE",
      })
    );
    expect(deleteOneRes.status).toBe(200);
    const deleteOneBody = await deleteOneRes.json();
    expect(deleteOneBody.purgedCount).toBe(1);
    expect(deleteOneBody.remaining).toBe(1);

    // Purge remaining rows
    const purgeRes = await quarantineDelete(
      new NextRequest("http://localhost:3000/api/quarantine", {
        method: "DELETE",
      })
    );
    expect(purgeRes.status).toBe(200);
    const purgeBody = await purgeRes.json();
    expect(purgeBody.purgedCount).toBe(1);
    expect(purgeBody.remaining).toBe(0);
  });

  it("returns HTTP 400 for malformed JSON body", async () => {
    const req = new NextRequest("http://localhost:3000/api/sanitize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad-json",
    });
    const res = await sanitizePost(req);
    expect(res.status).toBe(400);
  });
});

describe("/api/diagnostics route handler", () => {
  it("reports real SQLite health, real api_metrics, and honest probe states without Redis/Postgres", async () => {
    recordApiMetric({ provider: "binance", statusCode: 200, latencyMs: 30, cacheHit: false });
    recordApiMetric({ provider: "binance", statusCode: 200, latencyMs: 1, cacheHit: true });

    process.env.ETH_RPC_URL = "https://eth-mainnet.example.com";
    process.env.SOLANA_RPC_URL = "https://sol-mainnet.example.com";

    const mockFetcher = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes("eth-mainnet")) {
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x1450000" }), {
          status: 200,
        });
      }
      if (url.includes("sol-mainnet")) {
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "ok" }), {
          status: 200,
        });
      }
      if (url.includes("gopluslabs")) {
        return new Response("gateway error", { status: 503 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const diag = await collectDiagnostics({ fetcher: mockFetcher });

    expect(diag.sqlite.ok).toBe(true);
    expect(diag.providers.alchemyEth.status).toBe("online");
    expect(diag.providers.alchemySol.status).toBe("online");
    expect(diag.providers.binance.status).toBe("online");
    expect(diag.providers.goPlus.status).toBe("offline");
    expect(diag.providers.dexScreener.status).toBe("online");
    expect(diag.health.status).toBe("degraded");
    expect(diag.cache.hits).toBe(1);
    expect(diag.cache.misses).toBe(1);
    expect(diag.cache.hitRate).toBe("50.0%");

    const serialized = JSON.stringify(diag);
    expect(serialized).not.toContain("Redis");
    expect(serialized).not.toContain("Postgres");
  });

  it("reports unconfigured RPCs honestly and serves HTTP 200 from GET handler", async () => {
    delete process.env.ETH_RPC_URL;
    delete process.env.SOLANA_RPC_URL;
    delete process.env.ALCHEMY_API_KEY;

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    );

    try {
      const res = await diagnosticsGet();
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.sqlite.ok).toBe(true);
      expect(body.providers.alchemyEth.configured).toBe(false);
      expect(body.providers.alchemyEth.status).toBe("not configured");
      expect(body.providers.alchemySol.configured).toBe(false);
      expect(body.providers.alchemySol.status).toBe("not configured");
      expect(body.providers.binance.status).toBe("online");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
