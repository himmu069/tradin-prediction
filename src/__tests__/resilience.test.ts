import { afterEach, describe, expect, it, vi } from "vitest";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import {
  countQuarantineLogs,
  createDatabase,
  getApiMetricsSummary,
  getQuarantineLogs,
} from "@/lib/db";
import {
  fetchWithResilience,
  ProviderRateLimiter,
  sanitizeRecordsBatch,
  TtlCache,
  UpstreamError,
  validateWithQuarantine,
} from "@/lib/resilience";

const openDbs: DatabaseSync[] = [];

function makeMemoryDb(): DatabaseSync {
  const db = createDatabase(":memory:");
  openDbs.push(db);
  return db;
}

afterEach(() => {
  while (openDbs.length > 0) {
    try {
      openDbs.pop()?.close();
    } catch {
      // Ignore
    }
  }
});

describe("src/lib/resilience.ts", () => {
  it("stores, retrieves, and expires entries in TtlCache", () => {
    const cache = new TtlCache();
    expect(cache.get("k1", 1000).hit).toBe(false);

    cache.set("k1", { price: 123.45 }, 5000, 1000);
    const hit = cache.get<{ price: number }>("k1", 4000);
    expect(hit.hit).toBe(true);
    if (hit.hit) {
      expect(hit.value.price).toBe(123.45);
      expect(hit.ageMs).toBe(3000);
      expect(hit.ttlRemainingMs).toBe(2000);
    }

    const expired = cache.get("k1", 6000);
    expect(expired.hit).toBe(false);

    const stats = cache.stats();
    expect(stats.hits).toBe(1);
    expect(stats.misses).toBe(2);
    expect(stats.entries).toBe(0);
  });

  it("enforces token-bucket rate limit and refills over time", () => {
    const limiter = new ProviderRateLimiter();
    expect(limiter.consume("binance", 2, 1, 1, 1000).allowed).toBe(true);
    expect(limiter.consume("binance", 2, 1, 1, 1000).allowed).toBe(true);

    const blocked = limiter.consume("binance", 2, 1, 1, 1000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    // After 1.1s at 1 token/sec refill, 1 token should be available
    const refilled = limiter.consume("binance", 2, 1, 1, 2100);
    expect(refilled.allowed).toBe(true);
  });

  it("retries 429 and 5xx responses with exponential backoff and caches final 200", async () => {
    const db = makeMemoryDb();
    const cache = new TtlCache();
    const rateLimiter = new ProviderRateLimiter();
    const delays: number[] = [];

    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("rate limited", { status: 429 }))
      .mockResolvedValueOnce(new Response("bad gateway", { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ symbol: "SOLUSDT", price: 145.25 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

    const PriceSchema = z.object({ symbol: z.string(), price: z.number() });

    const first = await fetchWithResilience({
      provider: "binance",
      url: "https://api.binance.com/api/v3/ticker/24hr?symbol=SOLUSDT",
      cacheKey: "sol",
      ttlMs: 10_000,
      maxRetries: 2,
      baseDelayMs: 100,
      pacingMs: 0,
      rateLimit: { capacity: 10, refillPerSecond: 10 },
      schema: PriceSchema,
      cache,
      rateLimiter,
      db,
      fetcher: mockFetch,
      sleepFn: async (ms) => {
        delays.push(ms);
      },
    });

    expect(first.cached).toBe(false);
    expect(first.attempts).toBe(3);
    expect(first.data).toEqual({ symbol: "SOLUSDT", price: 145.25 });
    expect(delays).toEqual([100, 200]);

    // Second call hits TTL cache without calling upstream fetch
    const second = await fetchWithResilience({
      provider: "binance",
      url: "https://api.binance.com/api/v3/ticker/24hr?symbol=SOLUSDT",
      cacheKey: "sol",
      ttlMs: 10_000,
      pacingMs: 0,
      rateLimit: { capacity: 10, refillPerSecond: 10 },
      schema: PriceSchema,
      cache,
      rateLimiter,
      db,
      fetcher: mockFetch,
    });

    expect(second.cached).toBe(true);
    expect(second.cacheTier).toBe("L1");
    expect(mockFetch).toHaveBeenCalledTimes(3);

    const metrics = getApiMetricsSummary(db);
    expect(metrics.totalRequests).toBe(4); // 429 + 503 + 200 + cache hit
    expect(metrics.cacheHits).toBe(1);
    expect(metrics.errorCount).toBe(2);
  });

  it("throws explicit UpstreamError when retries are exhausted or bucket is empty", async () => {
    const db = makeMemoryDb();
    const cache = new TtlCache();
    const rateLimiter = new ProviderRateLimiter();

    const failingFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("down", { status: 503 }));

    await expect(
      fetchWithResilience({
        provider: "goplus",
        url: "https://api.gopluslabs.io/test",
        maxRetries: 1,
        baseDelayMs: 50,
        pacingMs: 0,
        rateLimit: { capacity: 1, refillPerSecond: 0 },
        cache,
        rateLimiter,
        db,
        fetcher: failingFetch,
        sleepFn: async () => {},
      })
    ).rejects.toMatchObject({
      name: "UpstreamError",
      statusCode: 503,
      provider: "goplus",
    });

    // Next call hits exhausted token bucket -> 429 without calling fetch
    await expect(
      fetchWithResilience({
        provider: "goplus",
        url: "https://api.gopluslabs.io/test",
        rateLimit: { capacity: 1, refillPerSecond: 0 },
        cache,
        rateLimiter,
        db,
        fetcher: failingFetch,
      })
    ).rejects.toMatchObject({
      name: "UpstreamError",
      statusCode: 429,
    });
  });

  it("quarantines invalid Zod payloads into quarantine_logs", async () => {
    const db = makeMemoryDb();
    const schema = z.object({ price: z.number().positive() });

    const invalid = validateWithQuarantine(schema, { price: -10 }, {
      source: "unit-test",
      db,
    });
    expect(invalid.ok).toBe(false);
    expect(countQuarantineLogs(db)).toBe(1);

    const malformedFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ price: "not-a-number" }), { status: 200 })
      );

    let thrown: unknown;
    try {
      await fetchWithResilience({
        provider: "dexscreener",
        url: "https://api.dexscreener.com/test",
        pacingMs: 0,
        rateLimit: false,
        schema,
        cache: new TtlCache(),
        rateLimiter: new ProviderRateLimiter(),
        db,
        fetcher: malformedFetch,
      });
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(UpstreamError);
    expect((thrown as UpstreamError).statusCode).toBe(502);
    expect((thrown as UpstreamError).quarantinedId).toBeGreaterThan(0);
    expect(countQuarantineLogs(db)).toBe(2);
    expect(getQuarantineLogs(10, db)[0]?.reason).toContain("dexscreener");
  });

  it("sanitizes valid records and quarantines invalid/malicious/duplicate records", () => {
    const db = makeMemoryDb();
    const validRecord = {
      chainId: "solana",
      dexId: "raydium",
      pairAddress: "So11111111111111111111111111111111111111112",
      baseToken: {
        address: "So11111111111111111111111111111111111111112",
        symbol: "SOL",
      },
      priceUsd: 150.25,
      liquidityUsd: 1000000,
    };

    const result = sanitizeRecordsBatch(
      [
        validRecord,
        validRecord, // duplicate
        null,
        { chainId: "solana", pairAddress: "bad_addr", baseToken: { address: "bad" }, priceUsd: -1, liquidityUsd: 0 },
        { chainId: "ethereum", pairAddress: "<script>alert(1)</script>" },
      ],
      { db }
    );

    expect(result.total).toBe(5);
    expect(result.accepted).toBe(1);
    expect(result.quarantined).toBe(4);
    expect(countQuarantineLogs(db)).toBe(4);
  });
});
