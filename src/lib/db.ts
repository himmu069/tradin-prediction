import * as fs from "node:fs";
import * as path from "node:path";
import { DatabaseSync } from "node:sqlite";

export interface WatchedWalletRow {
  address: string;
  chain: string;
  label: string | null;
  min_usd: number;
  token_filter: string | null;
  created_at: string;
}

export interface WatchedWalletInput {
  address: string;
  chain: "solana" | "ethereum" | string;
  label?: string | null;
  minUsd?: number;
  tokenFilter?: string | null;
  createdAt?: string;
}

export interface AlertEventRow {
  id: string;
  wallet_address: string | null;
  chain: string | null;
  tx_hash: string;
  event_type: string | null;
  token_symbol: string | null;
  amount_native: number | null;
  amount_usd: number | null;
  timestamp: string;
  is_read: number;
}

export interface AlertEventInput {
  id: string;
  walletAddress?: string | null;
  chain?: string | null;
  txHash: string;
  eventType?: string | null;
  tokenSymbol?: string | null;
  amountNative?: number | null;
  amountUsd?: number | null;
  timestamp?: string;
  isRead?: boolean;
}

export interface QuarantineLogRow {
  id: number;
  raw_payload: string;
  reason: string;
  created_at: string;
}

export interface ApiMetricRow {
  id: number;
  provider: string;
  status_code: number;
  latency_ms: number;
  cache_hit: number;
  created_at: string;
}

export interface ProviderMetricsSummary {
  requests: number;
  cacheHits: number;
  cacheMisses: number;
  errors: number;
  avgLatencyMs: number;
  lastStatusCode: number | null;
  lastLatencyMs: number | null;
  lastSeenAt: string | null;
}

export interface ApiMetricsSummary {
  totalRequests: number;
  cacheHits: number;
  cacheMisses: number;
  hitRate: number;
  errorCount: number;
  avgLatencyMs: number;
  byProvider: Record<string, ProviderMetricsSummary>;
}

export interface DatabaseHealth {
  ok: boolean;
  latencyMs: number;
  path: string;
  tableCounts?: {
    watchedWallets: number;
    alertEvents: number;
    quarantineLogs: number;
    apiMetrics: number;
  };
  error?: string;
}

const DEFAULT_DB_PATH = path.resolve(process.cwd(), "data", "chainscope.db");

declare global {
  var __chainscopeDb: DatabaseSync | undefined;
  var __chainscopeDbPath: string | undefined;
}

export function resolveDatabasePath(customPath?: string): string {
  if (customPath) return customPath;
  if (process.env.CHAINSCOPE_DB_PATH && process.env.CHAINSCOPE_DB_PATH.trim().length > 0) {
    return process.env.CHAINSCOPE_DB_PATH.trim();
  }
  return DEFAULT_DB_PATH;
}

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS watched_wallets (
      address TEXT PRIMARY KEY,
      chain TEXT NOT NULL,
      label TEXT,
      min_usd REAL DEFAULT 0,
      token_filter TEXT,
      created_at TEXT
    );

    CREATE TABLE IF NOT EXISTS alert_events (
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

    CREATE TABLE IF NOT EXISTS quarantine_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      raw_payload TEXT,
      reason TEXT,
      created_at TEXT
    );

    CREATE TABLE IF NOT EXISTS api_metrics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      provider TEXT,
      status_code INTEGER,
      latency_ms INTEGER,
      cache_hit INTEGER,
      created_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_alert_events_wallet ON alert_events(wallet_address);
    CREATE INDEX IF NOT EXISTS idx_alert_events_timestamp ON alert_events(timestamp);
    CREATE INDEX IF NOT EXISTS idx_api_metrics_provider ON api_metrics(provider);
    CREATE INDEX IF NOT EXISTS idx_api_metrics_created_at ON api_metrics(created_at);
    CREATE INDEX IF NOT EXISTS idx_quarantine_created_at ON quarantine_logs(created_at);
  `);
}

/**
 * Opens and initializes a SQLite database instance via Node's built-in `node:sqlite`.
 */
export function createDatabase(dbPath?: string): DatabaseSync {
  const targetPath = resolveDatabasePath(dbPath);
  if (targetPath !== ":memory:") {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }
  const db = new DatabaseSync(targetPath);
  if (targetPath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA busy_timeout = 5000;");
  }
  initSchema(db);
  return db;
}

function checkpointWalQuietly(db: DatabaseSync): void {
  try {
    const targetPath = resolveDatabasePath();
    if (targetPath !== ":memory:") {
      db.exec("PRAGMA wal_checkpoint(PASSIVE);");
    }
  } catch {
    // Non-fatal if another reader holds a temporary lock; commit already succeeded
  }
}

/**
 * Returns the process-wide SQLite singleton backed by `./data/chainscope.db`.
 */
export function getDb(): DatabaseSync {
  const targetPath = resolveDatabasePath();
  if (globalThis.__chainscopeDb && globalThis.__chainscopeDbPath === targetPath) {
    try {
      globalThis.__chainscopeDb.prepare("SELECT 1").get();
      return globalThis.__chainscopeDb;
    } catch {
      // Handle closed or stale connection after HMR/reload by reopening
      try {
        globalThis.__chainscopeDb.close();
      } catch {
        // Ignore close error
      }
      globalThis.__chainscopeDb = undefined;
    }
  }

  if (globalThis.__chainscopeDb) {
    try {
      globalThis.__chainscopeDb.close();
    } catch {
      // Ignore close error on path swap
    }
  }
  globalThis.__chainscopeDb = createDatabase(targetPath);
  globalThis.__chainscopeDbPath = targetPath;
  return globalThis.__chainscopeDb;
}

export function closeDb(): void {
  if (globalThis.__chainscopeDb) {
    try {
      globalThis.__chainscopeDb.close();
    } finally {
      globalThis.__chainscopeDb = undefined;
      globalThis.__chainscopeDbPath = undefined;
    }
  }
}

export function checkDatabaseHealth(db: DatabaseSync = getDb()): DatabaseHealth {
  const dbPath = resolveDatabasePath();
  const started = performance.now();
  try {
    const ping = db.prepare("SELECT 1 AS ok").get() as { ok: number } | undefined;
    if (!ping || ping.ok !== 1) {
      return {
        ok: false,
        latencyMs: Math.round(performance.now() - started),
        path: dbPath,
        error: "SQLite SELECT 1 check returned unexpected result",
      };
    }

    const watchedCount = (
      db.prepare("SELECT COUNT(*) AS count FROM watched_wallets").get() as { count: number }
    ).count;
    const alertCount = (
      db.prepare("SELECT COUNT(*) AS count FROM alert_events").get() as { count: number }
    ).count;
    const quarantineCount = (
      db.prepare("SELECT COUNT(*) AS count FROM quarantine_logs").get() as { count: number }
    ).count;
    const metricsCount = (
      db.prepare("SELECT COUNT(*) AS count FROM api_metrics").get() as { count: number }
    ).count;

    return {
      ok: true,
      latencyMs: Math.max(0, Math.round(performance.now() - started)),
      path: dbPath,
      tableCounts: {
        watchedWallets: watchedCount,
        alertEvents: alertCount,
        quarantineLogs: quarantineCount,
        apiMetrics: metricsCount,
      },
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - started),
      path: dbPath,
      error: err instanceof Error ? err.message : "Unknown SQLite error",
    };
  }
}

// --- watched_wallets CRUD ---

export function upsertWatchedWallet(
  input: WatchedWalletInput,
  db: DatabaseSync = getDb()
): WatchedWalletRow {
  const createdAt = input.createdAt ?? new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO watched_wallets (address, chain, label, min_usd, token_filter, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(address) DO UPDATE SET
      chain = excluded.chain,
      label = excluded.label,
      min_usd = excluded.min_usd,
      token_filter = excluded.token_filter
  `);
  stmt.run(
    input.address,
    input.chain,
    input.label ?? null,
    input.minUsd ?? 0,
    input.tokenFilter ?? null,
    createdAt
  );
  return getWatchedWallet(input.address, db)!;
}

export function getWatchedWallet(
  address: string,
  db: DatabaseSync = getDb()
): WatchedWalletRow | null {
  const row = db
    .prepare(
      "SELECT address, chain, label, min_usd, token_filter, created_at FROM watched_wallets WHERE address = ?"
    )
    .get(address) as unknown as WatchedWalletRow | undefined;
  return row ?? null;
}

export function getWatchedWallets(
  chain?: string,
  db: DatabaseSync = getDb()
): WatchedWalletRow[] {
  if (chain) {
    return db
      .prepare(
        "SELECT address, chain, label, min_usd, token_filter, created_at FROM watched_wallets WHERE chain = ? ORDER BY created_at DESC"
      )
      .all(chain) as unknown as WatchedWalletRow[];
  }
  return db
    .prepare(
      "SELECT address, chain, label, min_usd, token_filter, created_at FROM watched_wallets ORDER BY created_at DESC"
    )
    .all() as unknown as WatchedWalletRow[];
}

export function deleteWatchedWallet(address: string, db: DatabaseSync = getDb()): number {
  const res = db.prepare("DELETE FROM watched_wallets WHERE address = ?").run(address);
  return Number(res.changes);
}

// --- alert_events CRUD ---

export function insertAlertEvent(
  input: AlertEventInput,
  db: DatabaseSync = getDb()
): AlertEventRow {
  const timestamp = input.timestamp ?? new Date().toISOString();
  const isRead = input.isRead ? 1 : 0;
  db.prepare(`
    INSERT INTO alert_events (
      id, wallet_address, chain, tx_hash, event_type, token_symbol, amount_native, amount_usd, timestamp, is_read
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(tx_hash) DO UPDATE SET
      event_type = excluded.event_type,
      token_symbol = excluded.token_symbol,
      amount_native = excluded.amount_native,
      amount_usd = excluded.amount_usd,
      timestamp = excluded.timestamp
  `).run(
    input.id,
    input.walletAddress ?? null,
    input.chain ?? null,
    input.txHash,
    input.eventType ?? null,
    input.tokenSymbol ?? null,
    input.amountNative ?? null,
    input.amountUsd ?? null,
    timestamp,
    isRead
  );

  return db
    .prepare(
      "SELECT id, wallet_address, chain, tx_hash, event_type, token_symbol, amount_native, amount_usd, timestamp, is_read FROM alert_events WHERE tx_hash = ?"
    )
    .get(input.txHash) as unknown as AlertEventRow;
}

export function getAlertEvents(
  options: {
    walletAddress?: string;
    chain?: string;
    unreadOnly?: boolean;
    limit?: number;
  } = {},
  db: DatabaseSync = getDb()
): AlertEventRow[] {
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (options.walletAddress) {
    conditions.push("wallet_address = ?");
    params.push(options.walletAddress);
  }
  if (options.chain) {
    conditions.push("chain = ?");
    params.push(options.chain);
  }
  if (options.unreadOnly) {
    conditions.push("is_read = 0");
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const limit = Math.max(1, Math.min(options.limit ?? 100, 500));
  params.push(limit);

  return db
    .prepare(
      `SELECT id, wallet_address, chain, tx_hash, event_type, token_symbol, amount_native, amount_usd, timestamp, is_read
       FROM alert_events ${whereClause}
       ORDER BY timestamp DESC
       LIMIT ?`
    )
    .all(...params) as unknown as AlertEventRow[];
}

export function markAlertEventRead(
  id: string,
  isRead = true,
  db: DatabaseSync = getDb()
): number {
  const res = db
    .prepare("UPDATE alert_events SET is_read = ? WHERE id = ?")
    .run(isRead ? 1 : 0, id);
  return Number(res.changes);
}

export function clearAlertEvents(db: DatabaseSync = getDb()): number {
  const res = db.prepare("DELETE FROM alert_events").run();
  return Number(res.changes);
}

// --- quarantine_logs CRUD ---

export function insertQuarantineLog(
  rawPayload: unknown,
  reason: string,
  db: DatabaseSync = getDb(),
  createdAt = new Date().toISOString()
): QuarantineLogRow {
  const serialized =
    typeof rawPayload === "string"
      ? rawPayload
      : JSON.stringify(rawPayload ?? null);
  const res = db
    .prepare(
      "INSERT INTO quarantine_logs (raw_payload, reason, created_at) VALUES (?, ?, ?)"
    )
    .run(serialized, reason, createdAt);
  if (Number(res.changes) !== 1) {
    throw new Error("SQLite INSERT into quarantine_logs affected 0 rows");
  }
  const insertedId = Number(res.lastInsertRowid);
  const row = db
    .prepare("SELECT id, raw_payload, reason, created_at FROM quarantine_logs WHERE id = ?")
    .get(insertedId) as unknown as QuarantineLogRow | undefined;
  if (!row) {
    throw new Error(`SQLite failed to read back inserted quarantine_logs row #${insertedId}`);
  }
  checkpointWalQuietly(db);
  return row;
}

export function getQuarantineLogs(
  limit = 100,
  db: DatabaseSync = getDb()
): QuarantineLogRow[] {
  const safeLimit = Math.max(1, Math.min(limit, 500));
  return db
    .prepare(
      "SELECT id, raw_payload, reason, created_at FROM quarantine_logs ORDER BY id DESC LIMIT ?"
    )
    .all(safeLimit) as unknown as QuarantineLogRow[];
}

export function countQuarantineLogs(db: DatabaseSync = getDb()): number {
  const row = db
    .prepare("SELECT COUNT(*) AS count FROM quarantine_logs")
    .get() as { count: number };
  return row.count;
}

export function deleteQuarantineLog(id: number, db: DatabaseSync = getDb()): number {
  const res = db.prepare("DELETE FROM quarantine_logs WHERE id = ?").run(id);
  checkpointWalQuietly(db);
  return Number(res.changes);
}

export function clearQuarantineLogs(db: DatabaseSync = getDb()): number {
  const res = db.prepare("DELETE FROM quarantine_logs").run();
  checkpointWalQuietly(db);
  return Number(res.changes);
}

// --- api_metrics CRUD ---

export function recordApiMetric(
  input: {
    provider: string;
    statusCode: number;
    latencyMs: number;
    cacheHit: boolean;
    createdAt?: string;
  },
  db: DatabaseSync = getDb()
): ApiMetricRow {
  const createdAt = input.createdAt ?? new Date().toISOString();
  const res = db
    .prepare(
      "INSERT INTO api_metrics (provider, status_code, latency_ms, cache_hit, created_at) VALUES (?, ?, ?, ?, ?)"
    )
    .run(
      input.provider,
      input.statusCode,
      Math.max(0, Math.round(input.latencyMs)),
      input.cacheHit ? 1 : 0,
      createdAt
    );

  const insertedId = Number(res.lastInsertRowid);
  return db
    .prepare(
      "SELECT id, provider, status_code, latency_ms, cache_hit, created_at FROM api_metrics WHERE id = ?"
    )
    .get(insertedId) as unknown as ApiMetricRow;
}

export function getRecentApiMetrics(
  limit = 100,
  db: DatabaseSync = getDb()
): ApiMetricRow[] {
  const safeLimit = Math.max(1, Math.min(limit, 500));
  return db
    .prepare(
      "SELECT id, provider, status_code, latency_ms, cache_hit, created_at FROM api_metrics ORDER BY id DESC LIMIT ?"
    )
    .all(safeLimit) as unknown as ApiMetricRow[];
}

export function getApiMetricsSummary(db: DatabaseSync = getDb()): ApiMetricsSummary {
  const totals = db
    .prepare(`
      SELECT
        COUNT(*) AS totalRequests,
        COALESCE(SUM(CASE WHEN cache_hit = 1 THEN 1 ELSE 0 END), 0) AS cacheHits,
        COALESCE(SUM(CASE WHEN cache_hit = 0 THEN 1 ELSE 0 END), 0) AS cacheMisses,
        COALESCE(SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END), 0) AS errorCount,
        COALESCE(AVG(latency_ms), 0) AS avgLatencyMs
      FROM api_metrics
    `)
    .get() as {
    totalRequests: number;
    cacheHits: number;
    cacheMisses: number;
    errorCount: number;
    avgLatencyMs: number;
  };

  const perProviderRows = db
    .prepare(`
      SELECT
        provider,
        COUNT(*) AS requests,
        COALESCE(SUM(CASE WHEN cache_hit = 1 THEN 1 ELSE 0 END), 0) AS cacheHits,
        COALESCE(SUM(CASE WHEN cache_hit = 0 THEN 1 ELSE 0 END), 0) AS cacheMisses,
        COALESCE(SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END), 0) AS errors,
        COALESCE(AVG(latency_ms), 0) AS avgLatencyMs
      FROM api_metrics
      GROUP BY provider
    `)
    .all() as Array<{
    provider: string;
    requests: number;
    cacheHits: number;
    cacheMisses: number;
    errors: number;
    avgLatencyMs: number;
  }>;

  const latestRows = db
    .prepare(`
      SELECT m.provider, m.status_code, m.latency_ms, m.created_at
      FROM api_metrics m
      INNER JOIN (
        SELECT provider, MAX(id) AS max_id
        FROM api_metrics
        GROUP BY provider
      ) latest ON m.id = latest.max_id
    `)
    .all() as Array<{
    provider: string;
    status_code: number;
    latency_ms: number;
    created_at: string;
  }>;

  const latestByProvider = new Map(latestRows.map((r) => [r.provider, r]));
  const byProvider: Record<string, ProviderMetricsSummary> = {};

  for (const row of perProviderRows) {
    const latest = latestByProvider.get(row.provider);
    byProvider[row.provider] = {
      requests: row.requests,
      cacheHits: row.cacheHits,
      cacheMisses: row.cacheMisses,
      errors: row.errors,
      avgLatencyMs: Math.round(row.avgLatencyMs),
      lastStatusCode: latest?.status_code ?? null,
      lastLatencyMs: latest?.latency_ms ?? null,
      lastSeenAt: latest?.created_at ?? null,
    };
  }

  const totalRequests = totals.totalRequests ?? 0;
  const cacheHits = totals.cacheHits ?? 0;
  const hitRate = totalRequests > 0 ? cacheHits / totalRequests : 0;

  return {
    totalRequests,
    cacheHits,
    cacheMisses: totals.cacheMisses ?? 0,
    hitRate,
    errorCount: totals.errorCount ?? 0,
    avgLatencyMs: Math.round(totals.avgLatencyMs ?? 0),
    byProvider,
  };
}

export function clearApiMetrics(db: DatabaseSync = getDb()): number {
  const res = db.prepare("DELETE FROM api_metrics").run();
  return Number(res.changes);
}
