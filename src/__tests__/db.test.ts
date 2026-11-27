import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { DatabaseSync } from "node:sqlite";
import {
  checkDatabaseHealth,
  clearAlertEvents,
  clearApiMetrics,
  clearQuarantineLogs,
  countQuarantineLogs,
  createDatabase,
  deleteQuarantineLog,
  deleteWatchedWallet,
  getAlertEvents,
  getApiMetricsSummary,
  getQuarantineLogs,
  getRecentApiMetrics,
  getWatchedWallet,
  getWatchedWallets,
  insertAlertEvent,
  insertQuarantineLog,
  markAlertEventRead,
  recordApiMetric,
  upsertWatchedWallet,
} from "@/lib/db";

const openDbs: DatabaseSync[] = [];
const tempDirs: string[] = [];

function makeMemoryDb(): DatabaseSync {
  const db = createDatabase(":memory:");
  openDbs.push(db);
  return db;
}

afterEach(() => {
  while (openDbs.length > 0) {
    const db = openDbs.pop();
    try {
      db?.close();
    } catch {
      // Ignore already closed
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("src/lib/db.ts SQLite layer", () => {
  it("creates all required tables and passes health check", () => {
    const db = makeMemoryDb();
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .all() as Array<{ name: string }>;
    const tableNames = tables.map((t) => t.name);

    expect(tableNames).toContain("watched_wallets");
    expect(tableNames).toContain("alert_events");
    expect(tableNames).toContain("quarantine_logs");
    expect(tableNames).toContain("api_metrics");

    const health = checkDatabaseHealth(db);
    expect(health.ok).toBe(true);
    expect(health.latencyMs).toBeGreaterThanOrEqual(0);
    expect(health.tableCounts).toEqual({
      watchedWallets: 0,
      alertEvents: 0,
      quarantineLogs: 0,
      apiMetrics: 0,
    });
  });

  it("initializes file-backed database inside a new directory", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chainscope-db-test-"));
    tempDirs.push(dir);
    const dbFile = path.join(dir, "nested", "chainscope.db");

    const db = createDatabase(dbFile);
    openDbs.push(db);

    expect(fs.existsSync(dbFile)).toBe(true);
    expect(checkDatabaseHealth(db).ok).toBe(true);
  });

  it("performs CRUD operations on watched_wallets", () => {
    const db = makeMemoryDb();

    const solWallet = upsertWatchedWallet(
      {
        address: "So11111111111111111111111111111111111111112",
        chain: "solana",
        label: "Wrapped SOL",
        minUsd: 25000,
        tokenFilter: "SOL",
      },
      db
    );
    expect(solWallet.chain).toBe("solana");
    expect(solWallet.min_usd).toBe(25000);

    upsertWatchedWallet(
      {
        address: "0xdac17f958d2ee523a2206206994597c13d831ec7",
        chain: "ethereum",
        label: "USDT Treasury",
        minUsd: 100000,
      },
      db
    );

    // Update existing wallet on conflict
    const updated = upsertWatchedWallet(
      {
        address: "So11111111111111111111111111111111111111112",
        chain: "solana",
        label: "SOL Whale Vault",
        minUsd: 50000,
      },
      db
    );
    expect(updated.label).toBe("SOL Whale Vault");
    expect(updated.min_usd).toBe(50000);

    expect(getWatchedWallets(undefined, db)).toHaveLength(2);
    expect(getWatchedWallets("solana", db)).toHaveLength(1);
    expect(getWatchedWallet("0xdac17f958d2ee523a2206206994597c13d831ec7", db)?.label).toBe(
      "USDT Treasury"
    );

    expect(deleteWatchedWallet("So11111111111111111111111111111111111111112", db)).toBe(1);
    expect(getWatchedWallet("So11111111111111111111111111111111111111112", db)).toBeNull();
  });

  it("performs CRUD operations on alert_events with unique tx_hash", () => {
    const db = makeMemoryDb();

    const alert = insertAlertEvent(
      {
        id: "alert-1",
        walletAddress: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
        chain: "ethereum",
        txHash: "0xabc123",
        eventType: "WHALE_TRANSFER",
        tokenSymbol: "ETH",
        amountNative: 150.5,
        amountUsd: 350000,
      },
      db
    );
    expect(alert.is_read).toBe(0);

    // Duplicate tx_hash updates rather than duplicating rows
    insertAlertEvent(
      {
        id: "alert-1b",
        walletAddress: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
        chain: "ethereum",
        txHash: "0xabc123",
        eventType: "WHALE_TRANSFER",
        tokenSymbol: "ETH",
        amountNative: 155,
        amountUsd: 360000,
      },
      db
    );
    expect(getAlertEvents({}, db)).toHaveLength(1);
    expect(getAlertEvents({ unreadOnly: true }, db)).toHaveLength(1);

    expect(markAlertEventRead("alert-1", true, db)).toBe(1);
    expect(getAlertEvents({ unreadOnly: true }, db)).toHaveLength(0);
    expect(clearAlertEvents(db)).toBe(1);
    expect(getAlertEvents({}, db)).toHaveLength(0);
  });

  it("performs CRUD operations on quarantine_logs and api_metrics", () => {
    const db = makeMemoryDb();

    const q1 = insertQuarantineLog({ bad: true }, "Invalid schema field", db);
    const q2 = insertQuarantineLog("<script>alert(1)</script>", "XSS detected", db);
    expect(countQuarantineLogs(db)).toBe(2);
    expect(getQuarantineLogs(10, db).map((r) => r.id)).toEqual([q2.id, q1.id]);

    expect(deleteQuarantineLog(q1.id, db)).toBe(1);
    expect(countQuarantineLogs(db)).toBe(1);
    expect(clearQuarantineLogs(db)).toBe(1);
    expect(countQuarantineLogs(db)).toBe(0);

    recordApiMetric({ provider: "binance", statusCode: 200, latencyMs: 42, cacheHit: false }, db);
    recordApiMetric({ provider: "binance", statusCode: 200, latencyMs: 2, cacheHit: true }, db);
    recordApiMetric({ provider: "goplus", statusCode: 503, latencyMs: 120, cacheHit: false }, db);

    const recent = getRecentApiMetrics(10, db);
    expect(recent).toHaveLength(3);

    const summary = getApiMetricsSummary(db);
    expect(summary.totalRequests).toBe(3);
    expect(summary.cacheHits).toBe(1);
    expect(summary.cacheMisses).toBe(2);
    expect(summary.errorCount).toBe(1);
    expect(summary.hitRate).toBeCloseTo(1 / 3, 5);
    expect(summary.byProvider.binance?.requests).toBe(2);
    expect(summary.byProvider.goplus?.errors).toBe(1);

    expect(clearApiMetrics(db)).toBe(3);
    expect(getApiMetricsSummary(db).totalRequests).toBe(0);
  });
});
