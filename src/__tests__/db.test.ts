import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import {
  checkDatabaseHealth,
  clearAlertEvents,
  clearApiMetrics,
  clearContractScans,
  clearQuarantineLogs,
  countQuarantineLogs,
  createDatabase,
  deleteContractScan,
  deleteQuarantineLog,
  deleteWatchedWallet,
  getAlertEvents,
  getApiMetricsSummary,
  getContractScanById,
  getContractScans,
  getQuarantineLogs,
  getRecentApiMetrics,
  getWatchedWallet,
  getWatchedWallets,
  getStoredAlertTxHashesForWallet,
  insertAlertEvent,
  insertAlertEventIfNew,
  insertContractScan,
  insertQuarantineLog,
  markAlertEventRead,
  markAllAlertEventsRead,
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
    expect(tableNames).toContain("contract_scans");

    const health = checkDatabaseHealth(db);
    expect(health.ok).toBe(true);
    expect(health.latencyMs).toBeGreaterThanOrEqual(0);
    expect(health.tableCounts).toEqual({
      watchedWallets: 0,
      alertEvents: 0,
      quarantineLogs: 0,
      apiMetrics: 0,
      contractScans: 0,
    });

    const scan = insertContractScan(
      {
        id: "scan-test-1",
        chain: "ethereum",
        address: "0xdac17f958d2ee523a2206206994597c13d831ec7",
        tokenName: "Tether USD",
        tokenSymbol: "USDT",
        riskScore: 32,
        verdict: "CAUTION",
        isHoneypot: false,
        buyTax: 0,
        sellTax: 0,
        liquidityUsd: 1000000,
        resultJson: JSON.stringify({ ok: true }),
      },
      db
    );
    expect(scan.token_symbol).toBe("USDT");
    expect(getContractScans(10, undefined, db)).toHaveLength(1);
    expect(getContractScanById("scan-test-1", db)?.verdict).toBe("CAUTION");
    expect(deleteContractScan("scan-test-1", db)).toBe(1);
    expect(clearContractScans(db)).toBe(0);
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

  it("enforces composite alert uniqueness per (wallet_address, tx_hash, token_symbol) and migrates legacy schemas", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chainscope-db-migrate-"));
    tempDirs.push(dir);
    const legacyPath = path.join(dir, "legacy.db");

    // Seed a legacy DB having UNIQUE(tx_hash) alone
    const rawLegacy = new DatabaseSync(legacyPath);
    rawLegacy.exec(`
      CREATE TABLE alert_events (
        id TEXT PRIMARY KEY,
        wallet_address TEXT,
        chain TEXT,
        tx_hash TEXT UNIQUE,
        event_type TEXT,
        token_symbol TEXT,
        amount_native REAL,
        amount_usd REAL,
        timestamp TEXT,
        is_read INTEGER DEFAULT 0
      );
      INSERT INTO alert_events (id, wallet_address, chain, tx_hash, event_type, token_symbol, amount_native, amount_usd, timestamp, is_read)
      VALUES ('leg-1', '0x1111111111111111111111111111111111111111', 'ethereum', '0xshared', 'TRANSFER', 'ETH', 2, 5000, '2026-01-01T00:00:00.000Z', 0);
    `);
    rawLegacy.close();

    // Open via createDatabase -> should migrate preserving existing rows and enabling composite keys
    const migrated = createDatabase(legacyPath);
    openDbs.push(migrated);

    // Same tx_hash for a SECOND wallet must insert cleanly
    const secondWalletInsert = insertAlertEventIfNew(
      {
        id: "leg-2",
        walletAddress: "0x2222222222222222222222222222222222222222",
        chain: "ethereum",
        txHash: "0xshared",
        eventType: "TRANSFER",
        tokenSymbol: "ETH",
        amountNative: 2,
        amountUsd: 5000,
      },
      migrated
    );
    expect(secondWalletInsert.inserted).toBe(true);

    // Same tx_hash and SAME wallet for a DIFFERENT token must also insert cleanly
    const secondTokenInsert = insertAlertEventIfNew(
      {
        id: "leg-3",
        walletAddress: "0x1111111111111111111111111111111111111111",
        chain: "ethereum",
        txHash: "0xshared",
        eventType: "SWAP",
        tokenSymbol: "USDC",
        amountNative: 5000,
        amountUsd: 5000,
      },
      migrated
    );
    expect(secondTokenInsert.inserted).toBe(true);

    // Exact duplicate tuple (wallet, tx_hash, token) is ignored
    const duplicateInsert = insertAlertEventIfNew(
      {
        id: "leg-3-dup",
        walletAddress: "0x1111111111111111111111111111111111111111",
        chain: "ethereum",
        txHash: "0xshared",
        eventType: "SWAP",
        tokenSymbol: "USDC",
        amountNative: 5000,
        amountUsd: 5000,
      },
      migrated
    );
    expect(duplicateInsert.inserted).toBe(false);

    expect(getAlertEvents({}, migrated)).toHaveLength(3);
    const storedHashes = getStoredAlertTxHashesForWallet(
      "0x1111111111111111111111111111111111111111",
      "ethereum",
      migrated
    );
    expect(storedHashes.has("0xshared")).toBe(true);

    expect(markAllAlertEventsRead(true, undefined, migrated)).toBe(3);
    expect(getAlertEvents({ unreadOnly: true }, migrated)).toHaveLength(0);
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
