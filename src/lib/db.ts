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
  wallet_address: string;
  chain: string | null;
  tx_hash: string;
  event_type: string | null;
  token_symbol: string;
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
    contractScans: number;
  };
  error?: string;
}

export interface ContractScanRow {
  id: string;
  chain: string;
  address: string;
  token_name: string | null;
  token_symbol: string | null;
  risk_score: number;
  verdict: string;
  is_honeypot: number;
  buy_tax: number | null;
  sell_tax: number | null;
  liquidity_usd: number | null;
  result_json: string;
  created_at: string;
}

export interface ContractScanInput {
  id: string;
  chain: string;
  address: string;
  tokenName?: string | null;
  tokenSymbol?: string | null;
  riskScore: number;
  verdict: string;
  isHoneypot: boolean;
  buyTax?: number | null;
  sellTax?: number | null;
  liquidityUsd?: number | null;
  resultJson: string;
  createdAt?: string;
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
      wallet_address TEXT NOT NULL DEFAULT '',
      chain TEXT,
      tx_hash TEXT NOT NULL,
      event_type TEXT,
      token_symbol TEXT NOT NULL DEFAULT '',
      amount_native REAL,
      amount_usd REAL,
      timestamp TEXT,
      is_read INTEGER DEFAULT 0,
      UNIQUE(wallet_address, tx_hash, token_symbol)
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

    CREATE TABLE IF NOT EXISTS contract_scans (
      id TEXT PRIMARY KEY,
      chain TEXT NOT NULL,
      address TEXT NOT NULL,
      token_name TEXT,
      token_symbol TEXT,
      risk_score INTEGER NOT NULL,
      verdict TEXT NOT NULL,
      is_honeypot INTEGER NOT NULL DEFAULT 0,
      buy_tax REAL,
      sell_tax REAL,
      liquidity_usd REAL,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_alert_events_wallet ON alert_events(wallet_address);
    CREATE INDEX IF NOT EXISTS idx_alert_events_timestamp ON alert_events(timestamp);
    CREATE INDEX IF NOT EXISTS idx_alert_events_wallet_tx ON alert_events(wallet_address, tx_hash);
    CREATE INDEX IF NOT EXISTS idx_api_metrics_provider ON api_metrics(provider);
    CREATE INDEX IF NOT EXISTS idx_api_metrics_created_at ON api_metrics(created_at);
    CREATE INDEX IF NOT EXISTS idx_quarantine_created_at ON quarantine_logs(created_at);
    CREATE INDEX IF NOT EXISTS idx_contract_scans_chain_addr ON contract_scans(chain, address);
    CREATE INDEX IF NOT EXISTS idx_contract_scans_created_at ON contract_scans(created_at);
  `);

  migrateAlertEventsCompositeUnique(db);
}

/**
 * Safely migrates legacy alert_events tables (which had UNIQUE(tx_hash) alone)
 * to composite uniqueness UNIQUE(wallet_address, tx_hash, token_symbol).
 */
function migrateAlertEventsCompositeUnique(db: DatabaseSync): void {
  const tableMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'alert_events'")
    .get() as { sql?: string } | undefined;

  const createSql = tableMeta?.sql ?? "";
  if (!createSql || /UNIQUE\s*\(\s*wallet_address\s*,\s*tx_hash\s*,\s*token_symbol\s*\)/i.test(createSql)) {
    return;
  }

  db.exec(`
    BEGIN;
    DROP TABLE IF EXISTS alert_events_legacy;
    ALTER TABLE alert_events RENAME TO alert_events_legacy;
    CREATE TABLE alert_events (
      id TEXT PRIMARY KEY,
      wallet_address TEXT NOT NULL DEFAULT '',
      chain TEXT,
      tx_hash TEXT NOT NULL,
      event_type TEXT,
      token_symbol TEXT NOT NULL DEFAULT '',
      amount_native REAL,
      amount_usd REAL,
      timestamp TEXT,
      is_read INTEGER DEFAULT 0,
      UNIQUE(wallet_address, tx_hash, token_symbol)
    );
    INSERT OR IGNORE INTO alert_events (
      id, wallet_address, chain, tx_hash, event_type, token_symbol, amount_native, amount_usd, timestamp, is_read
    )
    SELECT
      id,
      COALESCE(wallet_address, ''),
      chain,
      tx_hash,
      event_type,
      COALESCE(token_symbol, ''),
      amount_native,
      amount_usd,
      timestamp,
      COALESCE(is_read, 0)
    FROM alert_events_legacy;
    DROP TABLE alert_events_legacy;
    CREATE INDEX IF NOT EXISTS idx_alert_events_wallet ON alert_events(wallet_address);
    CREATE INDEX IF NOT EXISTS idx_alert_events_timestamp ON alert_events(timestamp);
    CREATE INDEX IF NOT EXISTS idx_alert_events_wallet_tx ON alert_events(wallet_address, tx_hash);
    COMMIT;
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
    const contractScansCount = (
      db.prepare("SELECT COUNT(*) AS count FROM contract_scans").get() as { count: number }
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
        contractScans: contractScansCount,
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
  const normalizedAddress =
    input.chain === "ethereum" || input.address.trim().startsWith("0x")
      ? input.address.trim().toLowerCase()
      : input.address.trim();

  const stmt = db.prepare(`
    INSERT INTO watched_wallets (address, chain, label, min_usd, token_filter, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(address) DO UPDATE SET
      chain = excluded.chain,
      label = excluded.label,
      min_usd = excluded.min_usd,
      token_filter = excluded.token_filter
  `);
  const res = stmt.run(
    normalizedAddress,
    input.chain,
    input.label ?? null,
    input.minUsd ?? 0,
    input.tokenFilter ?? null,
    createdAt
  );
  if (Number(res.changes) < 1) {
    throw new Error(`SQLite upsertWatchedWallet affected 0 rows for ${normalizedAddress}`);
  }
  const saved = getWatchedWallet(normalizedAddress, db);
  if (!saved) {
    throw new Error(`SQLite failed to read back watched wallet ${normalizedAddress}`);
  }
  checkpointWalQuietly(db);
  return saved;
}

export function getWatchedWallet(
  address: string,
  db: DatabaseSync = getDb()
): WatchedWalletRow | null {
  const trimmed = address.trim();
  const row = db
    .prepare(
      trimmed.startsWith("0x")
        ? "SELECT address, chain, label, min_usd, token_filter, created_at FROM watched_wallets WHERE LOWER(address) = LOWER(?)"
        : "SELECT address, chain, label, min_usd, token_filter, created_at FROM watched_wallets WHERE address = ?"
    )
    .get(trimmed) as unknown as WatchedWalletRow | undefined;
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
  const trimmed = address.trim();
  const res = db
    .prepare(
      trimmed.startsWith("0x")
        ? "DELETE FROM watched_wallets WHERE LOWER(address) = LOWER(?)"
        : "DELETE FROM watched_wallets WHERE address = ?"
    )
    .run(trimmed);
  checkpointWalQuietly(db);
  return Number(res.changes);
}

// --- alert_events CRUD ---

function normalizeAlertWallet(walletAddress?: string | null): string {
  const trimmed = (walletAddress ?? "").trim();
  if (!trimmed) return "";
  return trimmed.startsWith("0x") ? trimmed.toLowerCase() : trimmed;
}

function normalizeAlertToken(tokenSymbol?: string | null): string {
  return (tokenSymbol ?? "").trim().toUpperCase();
}

export function insertAlertEvent(
  input: AlertEventInput,
  db: DatabaseSync = getDb()
): AlertEventRow {
  const timestamp = input.timestamp ?? new Date().toISOString();
  const isRead = input.isRead ? 1 : 0;
  const walletAddress = normalizeAlertWallet(input.walletAddress);
  const tokenSymbol = normalizeAlertToken(input.tokenSymbol);

  db.prepare(`
    INSERT INTO alert_events (
      id, wallet_address, chain, tx_hash, event_type, token_symbol, amount_native, amount_usd, timestamp, is_read
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(wallet_address, tx_hash, token_symbol) DO UPDATE SET
      chain = COALESCE(excluded.chain, alert_events.chain),
      event_type = excluded.event_type,
      amount_native = excluded.amount_native,
      amount_usd = excluded.amount_usd,
      timestamp = excluded.timestamp
  `).run(
    input.id,
    walletAddress,
    input.chain ?? null,
    input.txHash,
    input.eventType ?? null,
    tokenSymbol,
    input.amountNative ?? null,
    input.amountUsd ?? null,
    timestamp,
    isRead
  );

  const row = db
    .prepare(
      "SELECT id, wallet_address, chain, tx_hash, event_type, token_symbol, amount_native, amount_usd, timestamp, is_read FROM alert_events WHERE wallet_address = ? AND tx_hash = ? AND token_symbol = ?"
    )
    .get(walletAddress, input.txHash, tokenSymbol) as unknown as AlertEventRow;

  checkpointWalQuietly(db);
  return row;
}

export function insertAlertEventIfNew(
  input: AlertEventInput,
  db: DatabaseSync = getDb()
): { inserted: boolean; row: AlertEventRow } {
  const timestamp = input.timestamp ?? new Date().toISOString();
  const isRead = input.isRead ? 1 : 0;
  const walletAddress = normalizeAlertWallet(input.walletAddress);
  const tokenSymbol = normalizeAlertToken(input.tokenSymbol);

  const res = db
    .prepare(`
      INSERT INTO alert_events (
        id, wallet_address, chain, tx_hash, event_type, token_symbol, amount_native, amount_usd, timestamp, is_read
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(wallet_address, tx_hash, token_symbol) DO NOTHING
    `)
    .run(
      input.id,
      walletAddress,
      input.chain ?? null,
      input.txHash,
      input.eventType ?? null,
      tokenSymbol,
      input.amountNative ?? null,
      input.amountUsd ?? null,
      timestamp,
      isRead
    );

  const inserted = Number(res.changes) > 0;
  const row = db
    .prepare(
      "SELECT id, wallet_address, chain, tx_hash, event_type, token_symbol, amount_native, amount_usd, timestamp, is_read FROM alert_events WHERE wallet_address = ? AND tx_hash = ? AND token_symbol = ?"
    )
    .get(walletAddress, input.txHash, tokenSymbol) as unknown as AlertEventRow;

  if (inserted) {
    checkpointWalQuietly(db);
  }
  return { inserted, row };
}

export function getStoredAlertTxHashesForWallet(
  walletAddress: string,
  chain?: string,
  db: DatabaseSync = getDb()
): Set<string> {
  const normalized = normalizeAlertWallet(walletAddress);
  const rows = (
    chain
      ? db
          .prepare(
            "SELECT DISTINCT tx_hash FROM alert_events WHERE LOWER(wallet_address) = LOWER(?) AND chain = ?"
          )
          .all(normalized, chain)
      : db
          .prepare(
            "SELECT DISTINCT tx_hash FROM alert_events WHERE LOWER(wallet_address) = LOWER(?)"
          )
          .all(normalized)
  ) as Array<{ tx_hash: string }>;
  return new Set(rows.map((r) => r.tx_hash));
}

export function getAlertEvents(
  options: {
    walletAddress?: string;
    chain?: string;
    unreadOnly?: boolean;
    minUsd?: number;
    token?: string;
    limit?: number;
  } = {},
  db: DatabaseSync = getDb()
): AlertEventRow[] {
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (options.walletAddress) {
    conditions.push("LOWER(wallet_address) = LOWER(?)");
    params.push(options.walletAddress.trim());
  }
  if (options.chain) {
    conditions.push("chain = ?");
    params.push(options.chain);
  }
  if (options.unreadOnly) {
    conditions.push("is_read = 0");
  }
  if (typeof options.minUsd === "number" && Number.isFinite(options.minUsd) && options.minUsd > 0) {
    conditions.push("amount_usd IS NOT NULL AND amount_usd >= ?");
    params.push(options.minUsd);
  }
  if (options.token && options.token.trim() !== "" && options.token.trim().toUpperCase() !== "ALL") {
    conditions.push("UPPER(token_symbol) = UPPER(?)");
    params.push(options.token.trim());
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
  checkpointWalQuietly(db);
  return Number(res.changes);
}

export function markAllAlertEventsRead(
  isRead = true,
  walletAddress?: string,
  db: DatabaseSync = getDb()
): number {
  const targetState = isRead ? 1 : 0;
  const res = walletAddress
    ? db
        .prepare("UPDATE alert_events SET is_read = ? WHERE LOWER(wallet_address) = LOWER(?)")
        .run(targetState, walletAddress.trim())
    : db.prepare("UPDATE alert_events SET is_read = ?").run(targetState);
  checkpointWalQuietly(db);
  return Number(res.changes);
}

export function clearAlertEvents(db: DatabaseSync = getDb()): number {
  const res = db.prepare("DELETE FROM alert_events").run();
  checkpointWalQuietly(db);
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

// --- contract_scans CRUD ---

export function insertContractScan(
  input: ContractScanInput,
  db: DatabaseSync = getDb()
): ContractScanRow {
  const createdAt = input.createdAt ?? new Date().toISOString();
  const normalizedAddr =
    input.chain === "ethereum" || input.address.trim().startsWith("0x")
      ? input.address.trim().toLowerCase()
      : input.address.trim();

  const res = db
    .prepare(`
      INSERT INTO contract_scans (
        id, chain, address, token_name, token_symbol, risk_score, verdict,
        is_honeypot, buy_tax, sell_tax, liquidity_usd, result_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      input.id,
      input.chain,
      normalizedAddr,
      input.tokenName ?? null,
      input.tokenSymbol ?? null,
      Math.round(input.riskScore),
      input.verdict,
      input.isHoneypot ? 1 : 0,
      input.buyTax ?? null,
      input.sellTax ?? null,
      input.liquidityUsd ?? null,
      input.resultJson,
      createdAt
    );

  if (Number(res.changes) !== 1) {
    throw new Error(`SQLite INSERT into contract_scans affected 0 rows for ${normalizedAddr}`);
  }

  const row = getContractScanById(input.id, db);
  if (!row) {
    throw new Error(`SQLite failed to read back inserted contract_scans row ${input.id}`);
  }
  checkpointWalQuietly(db);
  return row;
}

export function getContractScans(
  limit = 25,
  chain?: string,
  db: DatabaseSync = getDb()
): ContractScanRow[] {
  const safeLimit = Math.max(1, Math.min(limit, 200));
  if (chain) {
    return db
      .prepare(`
        SELECT id, chain, address, token_name, token_symbol, risk_score, verdict,
               is_honeypot, buy_tax, sell_tax, liquidity_usd, result_json, created_at
        FROM contract_scans
        WHERE chain = ?
        ORDER BY created_at DESC
        LIMIT ?
      `)
      .all(chain, safeLimit) as unknown as ContractScanRow[];
  }
  return db
    .prepare(`
      SELECT id, chain, address, token_name, token_symbol, risk_score, verdict,
             is_honeypot, buy_tax, sell_tax, liquidity_usd, result_json, created_at
      FROM contract_scans
      ORDER BY created_at DESC
      LIMIT ?
    `)
    .all(safeLimit) as unknown as ContractScanRow[];
}

export function getContractScanById(
  id: string,
  db: DatabaseSync = getDb()
): ContractScanRow | null {
  const row = db
    .prepare(`
      SELECT id, chain, address, token_name, token_symbol, risk_score, verdict,
             is_honeypot, buy_tax, sell_tax, liquidity_usd, result_json, created_at
      FROM contract_scans
      WHERE id = ?
    `)
    .get(id) as unknown as ContractScanRow | undefined;
  return row ?? null;
}

export function deleteContractScan(
  id: string,
  db: DatabaseSync = getDb()
): number {
  const res = db.prepare("DELETE FROM contract_scans WHERE id = ?").run(id);
  checkpointWalQuietly(db);
  return Number(res.changes);
}

export function clearContractScans(db: DatabaseSync = getDb()): number {
  const res = db.prepare("DELETE FROM contract_scans").run();
  checkpointWalQuietly(db);
  return Number(res.changes);
}
