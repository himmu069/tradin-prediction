import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { clearQuarantineLogs, closeDb, insertQuarantineLog, recordApiMetric } from "@/lib/db";
import { POST as sanitizePost } from "@/app/api/sanitize/route";
import { POST as sanitizerPost } from "@/app/api/sanitizer/route";
import {
  DELETE as quarantineDelete,
  GET as quarantineGet,
} from "@/app/api/quarantine/route";
import {
  clearDiagnosticsProbeCache,
  collectDiagnostics,
  GET as diagnosticsGet,
} from "@/app/api/diagnostics/route";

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
  clearDiagnosticsProbeCache();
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

  it("persists Bad Addresses preset from Tab2 across reload in quarantine and diagnostics, and clears on DELETE", async () => {
    const badAddresses = [
      { chainId: "solana", pairAddress: "invalid_addr", baseToken: { address: "bad" } },
    ];

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    );

    try {
      const sanitizeReq = new NextRequest("http://localhost:3000/api/sanitize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ records: badAddresses, schemaType: "tokenPair" }),
      });

      const sanitizeRes = await sanitizePost(sanitizeReq);
      expect(sanitizeRes.status).toBe(200);
      expect(sanitizeRes.headers.get("cache-control")).toContain("no-store");
      const sanitizeBody = await sanitizeRes.json();
      expect(sanitizeBody.accepted).toBe(0);
      expect(sanitizeBody.quarantined).toBe(1);

      const getRes1 = await quarantineGet(new NextRequest("http://localhost:3000/api/quarantine"));
      expect(getRes1.status).toBe(200);
      expect(getRes1.headers.get("cache-control")).toContain("no-store");
      const getBody1 = await getRes1.json();
      expect(getBody1.stats.totalQuarantined).toBe(1);
      expect(getBody1.records).toHaveLength(1);
      expect(String(getBody1.records[0].rawPayload)).toContain("invalid_addr");

      const diagRes1 = await diagnosticsGet();
      expect(diagRes1.status).toBe(200);
      expect(diagRes1.headers.get("cache-control")).toContain("no-store");
      const diagBody1 = await diagRes1.json();
      expect(diagBody1.quarantine.quarantinedCount).toBe(1);
      expect(diagBody1.sqlite.tableCounts.quarantineLogs).toBe(1);

      // Simulate full server/connection reload backed by the same SQLite file
      closeDb();

      const getResAfterReload = await quarantineGet(
        new NextRequest("http://localhost:3000/api/quarantine")
      );
      expect(getResAfterReload.status).toBe(200);
      const getBodyAfterReload = await getResAfterReload.json();
      expect(getBodyAfterReload.stats.totalQuarantined).toBe(1);
      expect(getBodyAfterReload.records).toHaveLength(1);

      const diagResAfterReload = await diagnosticsGet();
      expect(diagResAfterReload.status).toBe(200);
      const diagBodyAfterReload = await diagResAfterReload.json();
      expect(diagBodyAfterReload.quarantine.quarantinedCount).toBe(1);
      expect(diagBodyAfterReload.sqlite.tableCounts.quarantineLogs).toBe(1);

      const purgeRes = await quarantineDelete(
        new NextRequest("http://localhost:3000/api/quarantine", { method: "DELETE" })
      );
      expect(purgeRes.status).toBe(200);

      const getResAfterDelete = await quarantineGet(
        new NextRequest("http://localhost:3000/api/quarantine")
      );
      const getBodyAfterDelete = await getResAfterDelete.json();
      expect(getBodyAfterDelete.stats.totalQuarantined).toBe(0);
      expect(getBodyAfterDelete.records).toHaveLength(0);

      const diagResAfterDelete = await diagnosticsGet();
      const diagBodyAfterDelete = await diagResAfterDelete.json();
      expect(diagBodyAfterDelete.quarantine.quarantinedCount).toBe(0);
      expect(diagBodyAfterDelete.sqlite.tableCounts.quarantineLogs).toBe(0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("persists Bad Addresses via /api/sanitizer and fails loud (HTTP 500) if SQLite write fails", async () => {
    const badAddresses = [
      { chainId: "solana", pairAddress: "invalid_addr", baseToken: { address: "bad" } },
    ];

    const sanitizerReq = new NextRequest("http://localhost:3000/api/sanitizer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: JSON.stringify(badAddresses) }),
    });
    const sanitizerRes = await sanitizerPost(sanitizerReq);
    expect(sanitizerRes.status).toBe(200);
    const sanitizerBody = await sanitizerRes.json();
    expect(sanitizerBody.quarantined).toBe(true);
    expect(sanitizerBody.quarantinedCount).toBe(1);
    expect(sanitizerBody.totalQuarantined).toBe(1);

    const getRes = await quarantineGet(new NextRequest("http://localhost:3000/api/quarantine"));
    const getBody = await getRes.json();
    expect(getBody.stats.totalQuarantined).toBe(1);

    // Force SQLite write failure by pointing CHAINSCOPE_DB_PATH at an existing directory
    closeDb();
    process.env.CHAINSCOPE_DB_PATH = tempDir;

    const failSanitizeRes = await sanitizePost(
      new NextRequest("http://localhost:3000/api/sanitize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ records: badAddresses, schemaType: "tokenPair" }),
      })
    );
    expect(failSanitizeRes.status).toBe(500);
    const failSanitizeBody = await failSanitizeRes.json();
    expect(failSanitizeBody.ok).toBe(false);

    const failSanitizerRes = await sanitizerPost(
      new NextRequest("http://localhost:3000/api/sanitizer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ records: badAddresses }),
      })
    );
    expect(failSanitizerRes.status).toBe(500);
    const failSanitizerBody = await failSanitizerRes.json();
    expect(failSanitizerBody.ok).toBe(false);

    process.env.CHAINSCOPE_DB_PATH = tempDbPath;
    closeDb();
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

  it("caches the 5 upstream provider probes for 30s while always returning fresh SQLite counts, and supports ?refresh=1", async () => {
    process.env.ETH_RPC_URL = "https://eth-mainnet.example.com";
    process.env.SOLANA_RPC_URL = "https://sol-mainnet.example.com";

    const originalFetch = globalThis.fetch;
    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "ok" }), { status: 200 })
    );
    globalThis.fetch = fetchMock;

    try {
      // First request probes all 5 providers
      const res1 = await diagnosticsGet(new Request("http://localhost:3000/api/diagnostics"));
      expect(res1.status).toBe(200);
      const body1 = await res1.json();
      expect(body1.probesCached).toBe(false);
      expect(body1.quarantine.quarantinedCount).toBe(0);
      expect(fetchMock).toHaveBeenCalledTimes(5);

      // Mutate SQLite directly without ?refresh=1
      insertQuarantineLog({ bad: "cache-test" }, "test reason");

      // Second request within 30s reuses cached upstream probes (still 5 calls) but sees new SQLite count
      const res2 = await diagnosticsGet(new Request("http://localhost:3000/api/diagnostics"));
      expect(res2.status).toBe(200);
      const body2 = await res2.json();
      expect(body2.probesCached).toBe(true);
      expect(body2.quarantine.quarantinedCount).toBe(1);
      expect(fetchMock).toHaveBeenCalledTimes(5);

      // Explicit ?refresh=1 bypasses the 30s probe cache and re-probes all 5 providers
      const res3 = await diagnosticsGet(
        new Request("http://localhost:3000/api/diagnostics?refresh=1")
      );
      expect(res3.status).toBe(200);
      const body3 = await res3.json();
      expect(body3.probesCached).toBe(false);
      expect(body3.quarantine.quarantinedCount).toBe(1);
      expect(fetchMock).toHaveBeenCalledTimes(10);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
