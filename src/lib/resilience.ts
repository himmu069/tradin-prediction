import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { getDb, insertQuarantineLog, recordApiMetric } from "./db";

export interface CacheEntry<T> {
  value: T;
  createdAt: number;
  expiresAt: number;
}

export type CacheLookupResult<T> =
  | { hit: true; value: T; ageMs: number; ttlRemainingMs: number }
  | { hit: false };

/**
 * In-memory TTL cache tracking real hits and misses.
 */
export class TtlCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private hitCount = 0;
  private missCount = 0;

  get<T>(key: string, now = Date.now()): CacheLookupResult<T> {
    const entry = this.store.get(key);
    if (!entry) {
      this.missCount++;
      return { hit: false };
    }
    if (entry.expiresAt <= now) {
      this.store.delete(key);
      this.missCount++;
      return { hit: false };
    }
    this.hitCount++;
    return {
      hit: true,
      value: entry.value as T,
      ageMs: Math.max(0, now - entry.createdAt),
      ttlRemainingMs: Math.max(0, entry.expiresAt - now),
    };
  }

  set<T>(key: string, value: T, ttlMs: number, now = Date.now()): void {
    if (ttlMs <= 0) return;
    this.store.set(key, {
      value,
      createdAt: now,
      expiresAt: now + ttlMs,
    });
  }

  delete(key: string): boolean {
    return this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
    this.hitCount = 0;
    this.missCount = 0;
  }

  pruneExpired(now = Date.now()): number {
    let removed = 0;
    for (const [k, v] of Array.from(this.store.entries())) {
      if (v.expiresAt <= now) {
        this.store.delete(k);
        removed++;
      }
    }
    return removed;
  }

  stats(): { entries: number; hits: number; misses: number; hitRate: number } {
    this.pruneExpired();
    const total = this.hitCount + this.missCount;
    return {
      entries: this.store.size,
      hits: this.hitCount,
      misses: this.missCount,
      hitRate: total > 0 ? this.hitCount / total : 0,
    };
  }
}

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  resetInMs: number;
}

interface BucketState {
  tokens: number;
  lastRefillMs: number;
}

/**
 * Per-provider token-bucket rate limiter and outbound pacing coordinator.
 */
export class ProviderRateLimiter {
  private readonly buckets = new Map<string, BucketState>();
  private readonly nextOutboundAt = new Map<string, number>();

  consume(
    key: string,
    capacity: number,
    refillPerSecond: number,
    cost = 1,
    now = Date.now()
  ): RateLimitDecision {
    const existing = this.buckets.get(key);
    let tokens = existing ? existing.tokens : capacity;
    if (existing) {
      const elapsedSec = Math.max(0, (now - existing.lastRefillMs) / 1000);
      tokens = Math.min(capacity, existing.tokens + elapsedSec * refillPerSecond);
    }

    if (tokens >= cost) {
      const remainingTokens = tokens - cost;
      this.buckets.set(key, { tokens: remainingTokens, lastRefillMs: now });
      const missing = Math.max(0, capacity - remainingTokens);
      const resetInMs =
        refillPerSecond > 0 ? Math.ceil((missing / refillPerSecond) * 1000) : 0;
      return {
        allowed: true,
        limit: capacity,
        remaining: Math.floor(remainingTokens),
        retryAfterSeconds: 0,
        resetInMs,
      };
    }

    this.buckets.set(key, { tokens, lastRefillMs: now });
    const deficit = cost - tokens;
    const waitMs =
      refillPerSecond > 0 ? Math.ceil((deficit / refillPerSecond) * 1000) : 1000;
    return {
      allowed: false,
      limit: capacity,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)),
      resetInMs: waitMs,
    };
  }

  inspect(
    key: string,
    capacity: number,
    refillPerSecond: number,
    now = Date.now()
  ): RateLimitDecision {
    const existing = this.buckets.get(key);
    if (!existing) {
      return {
        allowed: true,
        limit: capacity,
        remaining: capacity,
        retryAfterSeconds: 0,
        resetInMs: 0,
      };
    }
    const elapsedSec = Math.max(0, (now - existing.lastRefillMs) / 1000);
    const tokens = Math.min(capacity, existing.tokens + elapsedSec * refillPerSecond);
    const missing = Math.max(0, capacity - tokens);
    return {
      allowed: tokens >= 1,
      limit: capacity,
      remaining: Math.floor(tokens),
      retryAfterSeconds:
        tokens >= 1 || refillPerSecond <= 0
          ? 0
          : Math.max(1, Math.ceil((1 - tokens) / refillPerSecond)),
      resetInMs:
        refillPerSecond > 0 ? Math.ceil((missing / refillPerSecond) * 1000) : 0,
    };
  }

  async pace(
    provider: string,
    minIntervalMs: number,
    sleepFn: (ms: number) => Promise<void> = defaultSleep
  ): Promise<void> {
    if (minIntervalMs <= 0) return;
    const now = Date.now();
    const scheduled = this.nextOutboundAt.get(provider) ?? now;
    const startAt = Math.max(now, scheduled);
    this.nextOutboundAt.set(provider, startAt + minIntervalMs);
    const waitMs = startAt - now;
    if (waitMs > 0) {
      await sleepFn(waitMs);
    }
  }

  reset(key?: string): void {
    if (key) {
      this.buckets.delete(key);
      this.nextOutboundAt.delete(key);
    } else {
      this.buckets.clear();
      this.nextOutboundAt.clear();
    }
  }
}

export const PROVIDER_PACING_MS: Record<string, number> = {
  binance: 50,
  dexscreener: 100,
  goplus: 100,
  "alchemy-eth": 25,
  "alchemy-sol": 25,
};

export const PROVIDER_BUCKETS: Record<string, { capacity: number; refillPerSecond: number }> = {
  binance: { capacity: 15, refillPerSecond: 5 },
  dexscreener: { capacity: 15, refillPerSecond: 5 },
  goplus: { capacity: 12, refillPerSecond: 4 },
  "alchemy-eth": { capacity: 25, refillPerSecond: 10 },
  "alchemy-sol": { capacity: 25, refillPerSecond: 10 },
};

declare global {
  var __chainscopeCache: TtlCache | undefined;
  var __chainscopeRateLimiter: ProviderRateLimiter | undefined;
  var __chainscopeInFlight: Map<string, Promise<unknown>> | undefined;
}

export function getResilienceCache(): TtlCache {
  if (!globalThis.__chainscopeCache) {
    globalThis.__chainscopeCache = new TtlCache();
  }
  return globalThis.__chainscopeCache;
}

export function getRateLimiter(): ProviderRateLimiter {
  if (!globalThis.__chainscopeRateLimiter) {
    globalThis.__chainscopeRateLimiter = new ProviderRateLimiter();
  }
  return globalThis.__chainscopeRateLimiter;
}

function getInFlightMap(): Map<string, Promise<unknown>> {
  if (!globalThis.__chainscopeInFlight) {
    globalThis.__chainscopeInFlight = new Map();
  }
  return globalThis.__chainscopeInFlight;
}

export class UpstreamError extends Error {
  readonly statusCode: 429 | 502 | 503;
  readonly provider: string;
  readonly retryAfterSeconds?: number;
  readonly quarantinedId?: number;
  readonly details?: unknown;

  constructor(
    statusCode: 429 | 502 | 503,
    provider: string,
    message: string,
    options: {
      retryAfterSeconds?: number;
      quarantinedId?: number;
      details?: unknown;
    } = {}
  ) {
    super(message);
    this.name = "UpstreamError";
    this.statusCode = statusCode;
    this.provider = provider;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.quarantinedId = options.quarantinedId;
    this.details = options.details;
  }
}

export function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function safeRecordMetric(
  input: {
    provider: string;
    statusCode: number;
    latencyMs: number;
    cacheHit: boolean;
  },
  db?: DatabaseSync
): void {
  try {
    recordApiMetric(input, db ?? getDb());
  } catch {
    // Do not mask upstream results if metrics persistence cannot write
  }
}

export type QuarantineValidationResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      reason: string;
      issues: z.ZodIssue[];
      quarantinedId: number;
    };

/**
 * Validates any payload against a Zod schema; rejected payloads are persisted to `quarantine_logs`.
 */
export function validateWithQuarantine<T>(
  schema: z.ZodType<T>,
  payload: unknown,
  options: { source: string; db?: DatabaseSync }
): QuarantineValidationResult<T> {
  const parsed = schema.safeParse(payload);
  if (parsed.success) {
    return { ok: true, data: parsed.data };
  }

  const issueSummary = parsed.error.issues
    .slice(0, 5)
    .map((issue) => {
      const loc = issue.path.length > 0 ? issue.path.join(".") : "root";
      return `${loc}: ${issue.message}`;
    })
    .join("; ");

  const reason = `${options.source} schema validation failed: ${issueSummary}`;
  const row = insertQuarantineLog(payload, reason, options.db ?? getDb());

  return {
    ok: false,
    reason,
    issues: parsed.error.issues,
    quarantinedId: row.id,
  };
}

export interface FetchWithResilienceOptions<T> {
  provider: string;
  url: string;
  fetchInit?: RequestInit;
  cacheKey?: string;
  ttlMs?: number;
  bypassCache?: boolean;
  rateLimit?: { capacity: number; refillPerSecond: number } | false;
  pacingMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
  schema?: z.ZodType<T>;
  cache?: TtlCache;
  rateLimiter?: ProviderRateLimiter;
  db?: DatabaseSync;
  fetcher?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
  coalesceInFlight?: boolean;
}

export interface ResilientFetchResult<T> {
  data: T;
  cached: boolean;
  cacheTier: "L1" | null;
  latencyMs: number;
  statusCode: number;
  attempts: number;
  source: string;
  rateLimit: RateLimitDecision | null;
}

function parseRetryAfterSeconds(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const numeric = Number(headerVal);
  if (Number.isFinite(numeric) && numeric >= 0) {
    return Math.min(numeric, 10);
  }
  return null;
}

/**
 * Executes an upstream HTTP request with:
 * 1. Per-provider token-bucket throttling
 * 2. In-memory TTL cache + optional in-flight coalescing
 * 3. Per-provider outbound pacing
 * 4. Exponential backoff retries on 429 / 5xx / transient timeouts
 * 5. Zod schema validation (quarantining malformed payloads to SQLite)
 * 6. Real `api_metrics` logging
 */
export async function fetchWithResilience<T = unknown>(
  options: FetchWithResilienceOptions<T>
): Promise<ResilientFetchResult<T>> {
  const cache = options.cache ?? getResilienceCache();
  const rateLimiter = options.rateLimiter ?? getRateLimiter();
  const fetcher = options.fetcher ?? globalThis.fetch;
  const sleepFn = options.sleepFn ?? defaultSleep;
  const db = options.db;

  const bucketConfig =
    options.rateLimit === false
      ? null
      : options.rateLimit ?? PROVIDER_BUCKETS[options.provider] ?? { capacity: 15, refillPerSecond: 5 };

  let rateDecision: RateLimitDecision | null = null;
  if (bucketConfig) {
    rateDecision = rateLimiter.consume(
      options.provider,
      bucketConfig.capacity,
      bucketConfig.refillPerSecond
    );
    if (!rateDecision.allowed) {
      safeRecordMetric(
        {
          provider: options.provider,
          statusCode: 429,
          latencyMs: 0,
          cacheHit: false,
        },
        db
      );
      throw new UpstreamError(
        429,
        options.provider,
        `Rate limit bucket exhausted for ${options.provider}`,
        {
          retryAfterSeconds: rateDecision.retryAfterSeconds,
          details: rateDecision,
        }
      );
    }
  }

  const ttlMs = options.ttlMs ?? 0;
  if (options.cacheKey && ttlMs > 0 && !options.bypassCache) {
    const t0 = performance.now();
    const lookup = cache.get<T>(options.cacheKey);
    if (lookup.hit) {
      const latencyMs = Math.max(0, Math.round(performance.now() - t0));
      safeRecordMetric(
        {
          provider: options.provider,
          statusCode: 200,
          latencyMs,
          cacheHit: true,
        },
        db
      );
      return {
        data: lookup.value,
        cached: true,
        cacheTier: "L1",
        latencyMs,
        statusCode: 200,
        attempts: 0,
        source: options.provider,
        rateLimit: rateDecision,
      };
    }
  }

  const runUpstream = async (): Promise<{ data: T; latencyMs: number; attempts: number }> => {
    const maxRetries = options.maxRetries ?? 2;
    const baseDelayMs = options.baseDelayMs ?? 250;
    const timeoutMs = options.timeoutMs ?? 6000;
    const pacingMs =
      options.pacingMs ?? PROVIDER_PACING_MS[options.provider] ?? 50;

    let lastError: UpstreamError | null = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      await rateLimiter.pace(options.provider, pacingMs, sleepFn);
      const started = performance.now();

      try {
        const timeoutSignal = AbortSignal.timeout(timeoutMs);
        const signal = options.fetchInit?.signal
          ? AbortSignal.any([options.fetchInit.signal, timeoutSignal])
          : timeoutSignal;

        const response = await fetcher(options.url, {
          ...options.fetchInit,
          signal,
        });

        const latencyMs = Math.max(0, Math.round(performance.now() - started));

        if (response.status === 429 || response.status >= 500) {
          safeRecordMetric(
            {
              provider: options.provider,
              statusCode: response.status,
              latencyMs,
              cacheHit: false,
            },
            db
          );

          const mappedStatus: 429 | 502 | 503 =
            response.status === 429
              ? 429
              : response.status === 503
              ? 503
              : 502;
          const retryAfter = parseRetryAfterSeconds(response.headers.get("Retry-After"));
          lastError = new UpstreamError(
            mappedStatus,
            options.provider,
            `${options.provider} upstream returned HTTP ${response.status}`,
            { retryAfterSeconds: retryAfter ?? undefined }
          );

          if (attempt < maxRetries) {
            const backoffMs =
              retryAfter !== null
                ? Math.max(10, retryAfter * 1000)
                : baseDelayMs * Math.pow(2, attempt);
            await sleepFn(backoffMs);
            continue;
          }
          throw lastError;
        }

        if (!response.ok) {
          safeRecordMetric(
            {
              provider: options.provider,
              statusCode: response.status,
              latencyMs,
              cacheHit: false,
            },
            db
          );
          throw new UpstreamError(
            502,
            options.provider,
            `${options.provider} returned HTTP ${response.status}`,
            { details: { upstreamStatus: response.status } }
          );
        }

        let parsedJson: unknown;
        try {
          parsedJson = await response.json();
        } catch (parseErr) {
          const quarantined = insertQuarantineLog(
            { url: options.url, error: "Invalid JSON response" },
            `${options.provider} returned malformed JSON: ${
              parseErr instanceof Error ? parseErr.message : "parse error"
            }`,
            db ?? getDb()
          );
          safeRecordMetric(
            {
              provider: options.provider,
              statusCode: 502,
              latencyMs,
              cacheHit: false,
            },
            db
          );
          throw new UpstreamError(
            502,
            options.provider,
            `${options.provider} returned invalid JSON payload`,
            { quarantinedId: quarantined.id }
          );
        }

        let validatedData: T;
        if (options.schema) {
          const check = validateWithQuarantine(options.schema, parsedJson, {
            source: options.provider,
            db,
          });
          if ("reason" in check) {
            safeRecordMetric(
              {
                provider: options.provider,
                statusCode: 502,
                latencyMs,
                cacheHit: false,
              },
              db
            );
            throw new UpstreamError(
              502,
              options.provider,
              check.reason,
              { quarantinedId: check.quarantinedId, details: check.issues }
            );
          }
          validatedData = check.data;
        } else {
          validatedData = parsedJson as T;
        }

        if (options.cacheKey && ttlMs > 0) {
          cache.set(options.cacheKey, validatedData, ttlMs);
        }

        safeRecordMetric(
          {
            provider: options.provider,
            statusCode: 200,
            latencyMs,
            cacheHit: false,
          },
          db
        );

        return {
          data: validatedData,
          latencyMs,
          attempts: attempt + 1,
        };
      } catch (err) {
        if (err instanceof UpstreamError) {
          if (err.statusCode === 502 && err.quarantinedId !== undefined) {
            throw err;
          }
          if (err.details && typeof err.details === "object" && "upstreamStatus" in err.details) {
            throw err;
          }
          lastError = err;
          if (attempt >= maxRetries) {
            throw err;
          }
          continue;
        }

        const latencyMs = Math.max(0, Math.round(performance.now() - started));
        const isTimeout =
          err instanceof Error &&
          (err.name === "TimeoutError" || err.name === "AbortError");
        const statusCode: 502 | 503 = isTimeout ? 503 : 502;
        safeRecordMetric(
          {
            provider: options.provider,
            statusCode,
            latencyMs,
            cacheHit: false,
          },
          db
        );

        lastError = new UpstreamError(
          statusCode,
          options.provider,
          err instanceof Error
            ? `${options.provider} request failed: ${err.message}`
            : `${options.provider} request failed`
        );

        if (attempt < maxRetries) {
          await sleepFn(baseDelayMs * Math.pow(2, attempt));
          continue;
        }
        throw lastError;
      }
    }

    throw (
      lastError ??
      new UpstreamError(502, options.provider, `${options.provider} failed`)
    );
  };

  const shouldCoalesce =
    Boolean(options.cacheKey) &&
    ttlMs > 0 &&
    !options.bypassCache &&
    (options.coalesceInFlight ?? true);

  if (shouldCoalesce && options.cacheKey) {
    const inFlightMap = getInFlightMap();
    const existingPromise = inFlightMap.get(options.cacheKey) as
      | Promise<{ data: T; latencyMs: number; attempts: number }>
      | undefined;

    if (existingPromise) {
      const waitStarted = performance.now();
      const sharedResult = await existingPromise;
      const waitLatency = Math.max(0, Math.round(performance.now() - waitStarted));
      safeRecordMetric(
        {
          provider: options.provider,
          statusCode: 200,
          latencyMs: waitLatency,
          cacheHit: true,
        },
        db
      );
      return {
        data: sharedResult.data,
        cached: true,
        cacheTier: "L1",
        latencyMs: waitLatency,
        statusCode: 200,
        attempts: 0,
        source: options.provider,
        rateLimit: rateDecision,
      };
    }

    const promise = runUpstream().finally(() => {
      inFlightMap.delete(options.cacheKey!);
    });
    inFlightMap.set(options.cacheKey, promise);
    const outcome = await promise;
    return {
      data: outcome.data,
      cached: false,
      cacheTier: null,
      latencyMs: outcome.latencyMs,
      statusCode: 200,
      attempts: outcome.attempts,
      source: options.provider,
      rateLimit: rateDecision,
    };
  }

  const outcome = await runUpstream();
  return {
    data: outcome.data,
    cached: false,
    cacheTier: null,
    latencyMs: outcome.latencyMs,
    statusCode: 200,
    attempts: outcome.attempts,
    source: options.provider,
    rateLimit: rateDecision,
  };
}

// --- Shared Sanitization Schemas & Batch Validator ---

const EVM_ADDRESS_REGEX = /^0x[a-fA-F0-9]{40}$/;
const SOLANA_BASE58_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const XSS_PATTERN = /<script|javascript:|onload=|onerror=/i;
const MALFORMED_HEX_PATTERN = /0x[0-9a-fA-F]*[^0-9a-fA-F\s"'\],}:]/;

export function isValidChainAddress(address: string, chainId?: string): boolean {
  if (chainId === "solana") return SOLANA_BASE58_REGEX.test(address);
  if (chainId === "ethereum" || chainId === "1") return EVM_ADDRESS_REGEX.test(address);
  return SOLANA_BASE58_REGEX.test(address) || EVM_ADDRESS_REGEX.test(address);
}

const TokenDescriptorSchema = z
  .object({
    address: z.string().min(1),
    name: z.string().min(1).max(120).optional(),
    symbol: z.string().min(1).max(40).optional(),
  })
  .strict();

export const TokenPairPayloadSchema = z
  .object({
    chainId: z.enum(["solana", "ethereum"]),
    dexId: z.string().min(1).max(64).optional(),
    pairAddress: z.string().min(1),
    baseToken: TokenDescriptorSchema,
    quoteToken: TokenDescriptorSchema.optional(),
    priceUsd: z.number().finite().nonnegative(),
    liquidityUsd: z.number().finite().nonnegative(),
    volume24hUsd: z.number().finite().nonnegative().optional(),
    timestamp: z.number().finite().positive().optional(),
  })
  .superRefine((val, ctx) => {
    if (!isValidChainAddress(val.pairAddress, val.chainId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["pairAddress"],
        message: `Invalid ${val.chainId} address format`,
      });
    }
    if (!isValidChainAddress(val.baseToken.address, val.chainId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["baseToken", "address"],
        message: `Invalid ${val.chainId} baseToken address`,
      });
    }
    if (val.quoteToken && !isValidChainAddress(val.quoteToken.address, val.chainId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["quoteToken", "address"],
        message: `Invalid ${val.chainId} quoteToken address`,
      });
    }
  });

export interface SanitizeBatchItemError {
  id: number;
  index: number;
  reason: string;
  source: string;
  record: unknown;
}

export interface SanitizeBatchResult {
  total: number;
  accepted: number;
  quarantined: number;
  acceptedRecords: Array<z.infer<typeof TokenPairPayloadSchema>>;
  quarantinedRecords: SanitizeBatchItemError[];
}

/**
 * Sanitizes an array of unknown records using Zod + security checks + batch duplicate detection,
 * logging every rejected record to `quarantine_logs`.
 */
export function sanitizeRecordsBatch(
  records: unknown[],
  options: { source?: string; db?: DatabaseSync } = {}
): SanitizeBatchResult {
  const source = options.source ?? "Zero-Trust Payload Sanitizer";
  const db = options.db ?? getDb();
  const seenKeys = new Set<string>();
  const acceptedRecords: Array<z.infer<typeof TokenPairPayloadSchema>> = [];
  const quarantinedRecords: SanitizeBatchItemError[] = [];

  records.forEach((record, index) => {
    let serialized: string;
    try {
      serialized = JSON.stringify(record);
    } catch {
      const reason = "UNSERIALIZABLE_PAYLOAD: Record cannot be serialized to JSON";
      const row = insertQuarantineLog(String(record), reason, db);
      quarantinedRecords.push({ id: row.id, index, reason, source, record });
      return;
    }

    if (typeof serialized !== "string") {
      const reason = "NULL_OR_UNDEFINED_RECORD: Payload is empty or undefined";
      const row = insertQuarantineLog(record, reason, db);
      quarantinedRecords.push({ id: row.id, index, reason, source, record });
      return;
    }

    if (XSS_PATTERN.test(serialized)) {
      const reason = "XSS_INJECTION_DETECTED: Script or event handler pattern blocked";
      const row = insertQuarantineLog(record, reason, db);
      quarantinedRecords.push({ id: row.id, index, reason, source, record });
      return;
    }

    if (MALFORMED_HEX_PATTERN.test(serialized)) {
      const reason = "MALFORMED_HEX_SEQUENCE: Non-hex character detected inside 0x literal";
      const row = insertQuarantineLog(record, reason, db);
      quarantinedRecords.push({ id: row.id, index, reason, source, record });
      return;
    }

    if (seenKeys.has(serialized)) {
      const reason = "DUPLICATE_RECORD: Duplicate payload detected within batch";
      const row = insertQuarantineLog(record, reason, db);
      quarantinedRecords.push({ id: row.id, index, reason, source, record });
      return;
    }
    seenKeys.add(serialized);

    const validation = validateWithQuarantine(TokenPairPayloadSchema, record, {
      source,
      db,
    });
    if ("reason" in validation) {
      quarantinedRecords.push({
        id: validation.quarantinedId,
        index,
        reason: validation.reason,
        source,
        record,
      });
      return;
    }

    acceptedRecords.push(validation.data);
  });

  return {
    total: records.length,
    accepted: acceptedRecords.length,
    quarantined: quarantinedRecords.length,
    acceptedRecords,
    quarantinedRecords,
  };
}
