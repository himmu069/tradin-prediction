import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb } from "@/lib/db";
import { getRateLimiter, getResilienceCache } from "@/lib/resilience";
import {
  analyzeWalletTransactions,
  computeTradeFrequencyPerDay,
  resolveSolanaTokenSymbol,
} from "@/lib/wallet-analytics";
import { GET as ethWalletGet } from "@/app/api/wallet/ethereum/[address]/route";
import { GET as solWalletGet } from "@/app/api/wallet/[address]/route";
import { GET as leaderboardGet } from "@/app/api/leaderboard/route";
import type { AnalyzedTransaction } from "@/types/wallet-profiler";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "chainscope-m1-test-"));
const tempDbPath = path.join(tempDir, "m1-test.db");

const originalDbPath = process.env.CHAINSCOPE_DB_PATH;
const originalAlchemyKey = process.env.ALCHEMY_API_KEY;
const originalEthRpc = process.env.ETH_RPC_URL;
const originalSolRpc = process.env.SOLANA_RPC_URL;
const originalFetch = globalThis.fetch;

beforeEach(() => {
  process.env.CHAINSCOPE_DB_PATH = tempDbPath;
  closeDb();
  getResilienceCache().clear();
  getRateLimiter().reset();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

afterAll(() => {
  closeDb();
  if (originalDbPath === undefined) delete process.env.CHAINSCOPE_DB_PATH;
  else process.env.CHAINSCOPE_DB_PATH = originalDbPath;

  if (originalAlchemyKey === undefined) delete process.env.ALCHEMY_API_KEY;
  else process.env.ALCHEMY_API_KEY = originalAlchemyKey;

  if (originalEthRpc === undefined) delete process.env.ETH_RPC_URL;
  else process.env.ETH_RPC_URL = originalEthRpc;

  if (originalSolRpc === undefined) delete process.env.SOLANA_RPC_URL;
  else process.env.SOLANA_RPC_URL = originalSolRpc;

  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("src/lib/wallet-analytics.ts", () => {
  it("computes real FIFO realizedPnl, winRate, tradeFrequencyPerDay, and holding duration", () => {
    const t0 = 1_700_000_000;
    const t1 = t0 + 12 * 3600; // +12h
    const t2 = t0 + 24 * 3600; // +24h (1 day total span)
    const t3 = t0 + 48 * 3600; // +48h (2 days total span)

    const txs: AnalyzedTransaction[] = [
      // Buy 100 JUP for 1.0 SOL at t0
      {
        signature: "tx1",
        slot: 1,
        blockTime: t0,
        timestamp: new Date(t0 * 1000).toISOString(),
        feeSol: 0.000005,
        status: "success",
        preBalanceSol: 10,
        postBalanceSol: 9,
        solChange: -1.0,
        isWin: false,
        err: null,
        tokenChanges: [
          {
            mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
            symbol: "JUP",
            preAmount: 0,
            postAmount: 100,
            delta: 100,
            decimals: 6,
          },
        ],
      },
      // Sell 100 JUP for 1.5 SOL at t1 (held 12h, +0.5 SOL profit)
      {
        signature: "tx2",
        slot: 2,
        blockTime: t1,
        timestamp: new Date(t1 * 1000).toISOString(),
        feeSol: 0.000005,
        status: "success",
        preBalanceSol: 9,
        postBalanceSol: 10.5,
        solChange: 1.5,
        isWin: true,
        err: null,
        tokenChanges: [
          {
            mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
            symbol: "JUP",
            preAmount: 100,
            postAmount: 0,
            delta: -100,
            decimals: 6,
          },
        ],
      },
      // Buy 50 BONK for 2.0 SOL at t2
      {
        signature: "tx3",
        slot: 3,
        blockTime: t2,
        timestamp: new Date(t2 * 1000).toISOString(),
        feeSol: 0.000005,
        status: "success",
        preBalanceSol: 10.5,
        postBalanceSol: 8.5,
        solChange: -2.0,
        isWin: false,
        err: null,
        tokenChanges: [
          {
            mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
            symbol: "BONK",
            preAmount: 0,
            postAmount: 50,
            delta: 50,
            decimals: 5,
          },
        ],
      },
      // Sell 50 BONK for 1.2 SOL at t3 (held 24h, -0.8 SOL loss)
      {
        signature: "tx4",
        slot: 4,
        blockTime: t3,
        timestamp: new Date(t3 * 1000).toISOString(),
        feeSol: 0.000005,
        status: "success",
        preBalanceSol: 8.5,
        postBalanceSol: 9.7,
        solChange: 1.2,
        isWin: true,
        err: null,
        tokenChanges: [
          {
            mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
            symbol: "BONK",
            preAmount: 50,
            postAmount: 0,
            delta: -50,
            decimals: 5,
          },
        ],
      },
    ];

    const summary = analyzeWalletTransactions(txs);
    expect(summary.realizedPnl).toBeCloseTo(-0.3, 5);
    expect(summary.netFlow).toBeCloseTo(-0.3, 5);
    expect(summary.winRate).toBe(50);
    expect(summary.avgHoldingDurationHours).toBe(18); // (12h + 24h) / 2
    expect(summary.tradeFrequencyPerDay).toBe(2); // 4 txs over 2.0 days
    expect(summary.tokenPnl).toHaveLength(2);
    expect(summary.tokenPnl.find((t) => t.symbol === "JUP")?.estimatedPnlSol).toBeCloseTo(
      0.5,
      5
    );
    expect(summary.tokenPnl.find((t) => t.symbol === "BONK")?.estimatedPnlSol).toBeCloseTo(
      -0.8,
      5
    );
  });

  it("returns null for unprovable cost basis, holding duration, and single-tx frequency", () => {
    const singleTx: AnalyzedTransaction[] = [
      {
        signature: "tx-only",
        slot: 1,
        blockTime: 1_700_000_000,
        timestamp: new Date(1_700_000_000 * 1000).toISOString(),
        feeSol: 0.001,
        status: "success",
        preBalanceSol: null,
        postBalanceSol: null,
        solChange: 2.5,
        isWin: true,
        err: null,
        tokenChanges: [
          {
            mint: "0xtoken",
            symbol: "USDC",
            preAmount: 0,
            postAmount: 500,
            delta: 500,
            decimals: 6,
          },
        ],
      },
    ];

    expect(computeTradeFrequencyPerDay(singleTx)).toBeNull();

    const summary = analyzeWalletTransactions(singleTx);
    expect(summary.netFlow).toBe(2.5);
    expect(summary.realizedPnl).toBeNull();
    expect(summary.winRate).toBeNull();
    expect(summary.consistencyScore).toBeNull();
    expect(summary.tradeFrequencyPerDay).toBeNull();
    expect(summary.avgHoldingDurationHours).toBeNull();
    expect(summary.tokenPnl[0]?.estimatedPnlSol).toBeNull();
  });

  it("resolves known Solana mints and truncates unknown mints", () => {
    expect(resolveSolanaTokenSymbol("So11111111111111111111111111111111111111112")).toBe(
      "WSOL"
    );
    expect(resolveSolanaTokenSymbol("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN")).toBe(
      "JUP"
    );
    expect(
      resolveSolanaTokenSymbol("7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU")
    ).toBe("7xKX...gAsU");
  });
});

describe("GET /api/wallet/ethereum/[address]", () => {
  const TEST_ETH_WALLET = "0x1111111111111111111111111111111111111111";

  it("returns HTTP 503 when ALCHEMY_API_KEY and ETH_RPC_URL are missing", async () => {
    delete process.env.ALCHEMY_API_KEY;
    delete process.env.ETH_RPC_URL;

    const res = await ethWalletGet(
      new NextRequest(`http://localhost:3000/api/wallet/ethereum/${TEST_ETH_WALLET}`),
      { params: Promise.resolve({ address: TEST_ETH_WALLET }) }
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body).toMatchObject({
      ok: false,
      provider: "alchemy_eth",
      statusCode: 503,
    });
  });

  it("queries inbound + outbound external/internal/erc20 transfers (maxCount 0x19) and receipts", async () => {
    process.env.ETH_RPC_URL = "https://eth-mainnet.example.com/v2/test";
    const capturedTransferParams: Array<Record<string, unknown>> = [];
    const receiptBatchSizes: number[] = [];

    const mockFetch = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.includes("api.binance.com")) {
        return new Response(JSON.stringify({ lastPrice: "3200.50" }), { status: 200 });
      }
      const parsedBody = JSON.parse(String(init?.body ?? "{}"));
      if (Array.isArray(parsedBody)) {
        receiptBatchSizes.push(parsedBody.length);
        return new Response(
          JSON.stringify(
            parsedBody.map((item) => ({
              jsonrpc: "2.0",
              id: item.id,
              result: {
                transactionHash: item.params[0],
                status: "0x1",
                gasUsed: "0x5208", // 21000
                effectiveGasPrice: "0x4a817c800", // 20 gwei
              },
            }))
          ),
          { status: 200 }
        );
      }

      if (parsedBody.method === "eth_getBalance") {
        return new Response(
          JSON.stringify({ jsonrpc: "2.0", id: parsedBody.id, result: "0x1bc16d674ec80000" }), // 2 ETH
          { status: 200 }
        );
      }

      if (parsedBody.method === "alchemy_getAssetTransfers") {
        const params = parsedBody.params[0] as Record<string, unknown>;
        capturedTransferParams.push(params);
        if (params.fromAddress) {
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: parsedBody.id,
              result: {
                transfers: [
                  {
                    blockNum: "0x100",
                    uniqueId: "out-eth-1",
                    hash: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                    from: TEST_ETH_WALLET,
                    to: "0xrouter",
                    value: 1.0,
                    asset: "ETH",
                    category: "external",
                    metadata: { blockTimestamp: "2026-11-20T00:00:00.000Z" },
                  },
                  {
                    blockNum: "0x101",
                    uniqueId: "out-uni-2",
                    hash: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
                    from: TEST_ETH_WALLET,
                    to: "0xrouter",
                    value: 100,
                    asset: "UNI",
                    category: "erc20",
                    rawContract: { address: "0x1f9840a85d5af5bf1d1762f925bdaddc4201f984", decimal: "0x12" },
                    metadata: { blockTimestamp: "2026-11-21T00:00:00.000Z" },
                  },
                ],
              },
            }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: parsedBody.id,
            result: {
              transfers: [
                {
                  blockNum: "0x100",
                  uniqueId: "in-uni-1",
                  hash: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
                  from: "0xrouter",
                  to: TEST_ETH_WALLET,
                  value: 100,
                  asset: "UNI",
                  category: "erc20",
                  rawContract: { address: "0x1f9840a85d5af5bf1d1762f925bdaddc4201f984", decimal: "0x12" },
                  metadata: { blockTimestamp: "2026-11-20T00:00:00.000Z" },
                },
                {
                  blockNum: "0x101",
                  uniqueId: "in-eth-internal-2",
                  hash: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
                  from: "0xrouter",
                  to: TEST_ETH_WALLET,
                  value: 1.4,
                  asset: "ETH",
                  category: "internal",
                  metadata: { blockTimestamp: "2026-11-21T00:00:00.000Z" },
                },
              ],
            },
          }),
          { status: 200 }
        );
      }

      return new Response("unexpected", { status: 400 });
    });

    globalThis.fetch = mockFetch;

    const res = await ethWalletGet(
      new NextRequest(`http://localhost:3000/api/wallet/ethereum/${TEST_ETH_WALLET}`),
      { params: Promise.resolve({ address: TEST_ETH_WALLET }) }
    );
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(capturedTransferParams).toHaveLength(2);
    for (const p of capturedTransferParams) {
      expect(p.maxCount).toBe("0x19");
      expect(p.category).toEqual(["external", "internal", "erc20"]);
    }
    expect(receiptBatchSizes).toEqual([2]);

    expect(body.nativeSymbol).toBe("ETH");
    expect(body.netFlow).toBeCloseTo(0.4, 5);
    expect(body.realizedPnl).toBeCloseTo(0.4, 5);
    expect(body.avgHoldingDurationHours).toBe(24);
    expect(body.tradeFrequencyPerDay).toBe(2);
    expect(body.winRate).toBe(100);
    expect(body.nativePriceUsd).toBe(3200.5);
    expect(body.unrealizedEstimateUsd).toBeCloseTo(6401, 1);
    expect(body.recentTransactions[0].preBalanceSol).toBeNull();
    expect(body.recentTransactions[0].feeSol).toBeCloseTo(0.00042, 6);
  });

  it("still returns on-chain profile when optional Binance ETH/USD fails, and fails loud when Alchemy RPC fails", async () => {
    process.env.ETH_RPC_URL = "https://eth-mainnet.example.com/v2/test";

    // Case 1: Only Binance fails -> 200 with nativePriceUsd: null & priceWarning
    globalThis.fetch = vi.fn<typeof fetch>(async (input, init) => {
      if (String(input).includes("api.binance.com")) {
        return new Response("down", { status: 503 });
      }
      const parsedBody = JSON.parse(String(init?.body ?? "{}"));
      if (parsedBody.method === "eth_getBalance") {
        return new Response(JSON.stringify({ jsonrpc: "2.0", result: "0x0" }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ jsonrpc: "2.0", result: { transfers: [] } }),
        { status: 200 }
      );
    });

    const partialRes = await ethWalletGet(
      new NextRequest(`http://localhost:3000/api/wallet/ethereum/${TEST_ETH_WALLET}`),
      { params: Promise.resolve({ address: TEST_ETH_WALLET }) }
    );
    expect(partialRes.status).toBe(200);
    const partialBody = await partialRes.json();
    expect(partialBody.nativePriceUsd).toBeNull();
    expect(partialBody.unrealizedEstimateUsd).toBeNull();
    expect(partialBody.priceWarning).toContain("Binance");

    // Case 2: Alchemy fails -> explicit HTTP 503
    getResilienceCache().clear();
    getRateLimiter().reset();
    globalThis.fetch = vi.fn<typeof fetch>(
      async () => new Response("Alchemy down", { status: 503 })
    );

    const failRes = await ethWalletGet(
      new NextRequest(`http://localhost:3000/api/wallet/ethereum/${TEST_ETH_WALLET}`),
      { params: Promise.resolve({ address: TEST_ETH_WALLET }) }
    );
    expect(failRes.status).toBe(503);
    const failBody = await failRes.json();
    expect(failBody).toMatchObject({
      ok: false,
      provider: "alchemy_eth",
      statusCode: 503,
    });
  });
});

describe("GET /api/wallet/[address] (Solana)", () => {
  const TEST_SOL_WALLET = "DfXygSm4jCyNCybVYYK6DwvWqjKee8pbDmJGcLWNDXjh";

  it("returns HTTP 503 when SOLANA_RPC_URL and ALCHEMY_API_KEY are missing", async () => {
    delete process.env.SOLANA_RPC_URL;
    delete process.env.ALCHEMY_API_KEY;

    const res = await solWalletGet(
      new NextRequest(`http://localhost:3000/api/wallet/${TEST_SOL_WALLET}`),
      { params: Promise.resolve({ address: TEST_SOL_WALLET }) }
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body).toMatchObject({
      ok: false,
      provider: "alchemy_sol",
      statusCode: 503,
    });
  });

  it("parses preTokenBalances & postTokenBalances, caps signatures at 25, uses maxSupportedTransactionVersion 1, and chunks getTransaction <= 5", async () => {
    process.env.SOLANA_RPC_URL = "https://solana-mainnet.example.com/v2/test";
    let capturedSigLimit: number | undefined;
    const txChunkSizes: number[] = [];
    const capturedTxVersions: Array<number | undefined> = [];

    const sigs = Array.from({ length: 7 }, (_, i) => ({
      signature: `sig-${i}`,
      slot: 300_000_000 + i,
      blockTime: 1_700_000_000 + i * 3600,
    }));

    globalThis.fetch = vi.fn<typeof fetch>(async (input, init) => {
      if (String(input).includes("api.binance.com")) {
        return new Response(JSON.stringify({ lastPrice: "150.00" }), { status: 200 });
      }
      const parsed = JSON.parse(String(init?.body ?? "{}"));
      if (Array.isArray(parsed)) {
        txChunkSizes.push(parsed.length);
        for (const reqItem of parsed) {
          capturedTxVersions.push(reqItem.params[1]?.maxSupportedTransactionVersion);
        }
        return new Response(
          JSON.stringify(
            parsed.map((reqItem) => {
              const sig = reqItem.params[0] as string;
              const idx = Number(sig.split("-")[1]);
              // tx 0 buys 100 JUP for 1 SOL; tx 1 sells 100 JUP for 1.4 SOL; tx 2-6 transfer unknown SPL token
              const isBuyJup = idx === 0;
              const isSellJup = idx === 1;
              return {
                jsonrpc: "2.0",
                id: reqItem.id,
                result: {
                  slot: 300_000_000 + idx,
                  blockTime: 1_700_000_000 + idx * 3600,
                  transaction: {
                    message: { accountKeys: [TEST_SOL_WALLET] },
                  },
                  meta: {
                    err: null,
                    fee: 5000,
                    preBalances: [5_000_000_000],
                    postBalances: [
                      isBuyJup
                        ? 4_000_000_000
                        : isSellJup
                        ? 6_400_000_000
                        : 5_000_000_000,
                    ],
                    preTokenBalances: isBuyJup
                      ? []
                      : isSellJup
                      ? [
                          {
                            accountIndex: 1,
                            mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
                            owner: TEST_SOL_WALLET,
                            uiTokenAmount: { amount: "100000000", decimals: 6, uiAmount: 100 },
                          },
                        ]
                      : [],
                    postTokenBalances: isBuyJup
                      ? [
                          {
                            accountIndex: 1,
                            mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
                            owner: TEST_SOL_WALLET,
                            uiTokenAmount: { amount: "100000000", decimals: 6, uiAmount: 100 },
                          },
                        ]
                      : isSellJup
                      ? [] // account emptied/closed in sell tx!
                      : [
                          {
                            accountIndex: 2,
                            mint: "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU",
                            owner: TEST_SOL_WALLET,
                            uiTokenAmount: { amount: "1000000", decimals: 6, uiAmount: 1 },
                          },
                        ],
                  },
                },
              };
            })
          ),
          { status: 200 }
        );
      }

      if (parsed.method === "getSignaturesForAddress") {
        capturedSigLimit = parsed.params[1]?.limit;
        return new Response(JSON.stringify({ jsonrpc: "2.0", result: sigs }), {
          status: 200,
        });
      }
      if (parsed.method === "getBalance") {
        return new Response(
          JSON.stringify({ jsonrpc: "2.0", result: { value: 3_000_000_000 } }),
          { status: 200 }
        );
      }
      return new Response("unexpected", { status: 400 });
    });

    const res = await solWalletGet(
      new NextRequest(`http://localhost:3000/api/wallet/${TEST_SOL_WALLET}`),
      { params: Promise.resolve({ address: TEST_SOL_WALLET }) }
    );
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(capturedSigLimit).toBe(25);
    expect(txChunkSizes).toEqual([5, 2]);
    expect(capturedTxVersions).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(body.realizedPnl).toBeCloseTo(0.4, 5);
    expect(body.avgHoldingDurationHours).toBe(1);
    expect(body.tokenPnl.some((t: { symbol: string }) => t.symbol === "JUP")).toBe(true);
    expect(body.tokenPnl.some((t: { symbol: string }) => t.symbol === "7xKX...gAsU")).toBe(
      true
    );
  });

  it("skips a single errored batch item when other transactions succeed, and fails loud when all items error", async () => {
    process.env.SOLANA_RPC_URL = "https://solana-mainnet.example.com/v2/test";
    const sigs = [
      { signature: "sig-ok", slot: 300_000_001, blockTime: 1_700_000_000 },
      { signature: "sig-err", slot: 300_000_002, blockTime: 1_700_003_600 },
    ];

    // Case 1: 1 succeeded, 1 unsupported/errored item -> still 200 with 1 parsed tx
    globalThis.fetch = vi.fn<typeof fetch>(async (input, init) => {
      if (String(input).includes("api.binance.com")) {
        return new Response(JSON.stringify({ lastPrice: "150.00" }), { status: 200 });
      }
      const parsed = JSON.parse(String(init?.body ?? "{}"));
      if (Array.isArray(parsed)) {
        return new Response(
          JSON.stringify([
            {
              jsonrpc: "2.0",
              id: parsed[0].id,
              result: {
                slot: 300_000_001,
                blockTime: 1_700_000_000,
                transaction: { message: { accountKeys: [TEST_SOL_WALLET] } },
                meta: {
                  err: null,
                  fee: 5000,
                  preBalances: [2_000_000_000],
                  postBalances: [3_000_000_000],
                  preTokenBalances: [],
                  postTokenBalances: [],
                },
              },
            },
            {
              jsonrpc: "2.0",
              id: parsed[1].id,
              error: { code: -32015, message: "Unsupported transaction version" },
            },
          ]),
          { status: 200 }
        );
      }
      if (parsed.method === "getSignaturesForAddress") {
        return new Response(JSON.stringify({ jsonrpc: "2.0", result: sigs }), {
          status: 200,
        });
      }
      return new Response(
        JSON.stringify({ jsonrpc: "2.0", result: { value: 3_000_000_000 } }),
        { status: 200 }
      );
    });

    const partialRes = await solWalletGet(
      new NextRequest(`http://localhost:3000/api/wallet/${TEST_SOL_WALLET}`),
      { params: Promise.resolve({ address: TEST_SOL_WALLET }) }
    );
    expect(partialRes.status).toBe(200);
    const partialBody = await partialRes.json();
    expect(partialBody.totalTransactions).toBe(1);
    expect(partialBody.netFlow).toBe(1);

    // Case 2: All batch items return rate-limit error -> fail loud 429
    getResilienceCache().clear();
    getRateLimiter().reset();
    globalThis.fetch = vi.fn<typeof fetch>(async (input, init) => {
      if (String(input).includes("api.binance.com")) {
        return new Response(JSON.stringify({ lastPrice: "150.00" }), { status: 200 });
      }
      const parsed = JSON.parse(String(init?.body ?? "{}"));
      if (Array.isArray(parsed)) {
        return new Response(
          JSON.stringify(
            parsed.map((item) => ({
              jsonrpc: "2.0",
              id: item.id,
              error: { code: -32429, message: "Batch item rate limited" },
            }))
          ),
          { status: 200 }
        );
      }
      if (parsed.method === "getSignaturesForAddress") {
        return new Response(JSON.stringify({ jsonrpc: "2.0", result: sigs }), {
          status: 200,
        });
      }
      return new Response(
        JSON.stringify({ jsonrpc: "2.0", result: { value: 3_000_000_000 } }),
        { status: 200 }
      );
    });

    const allErrRes = await solWalletGet(
      new NextRequest(`http://localhost:3000/api/wallet/${TEST_SOL_WALLET}`),
      { params: Promise.resolve({ address: TEST_SOL_WALLET }) }
    );
    expect(allErrRes.status).toBe(429);
    const allErrBody = await allErrRes.json();
    expect(allErrBody).toMatchObject({ ok: false, provider: "alchemy_sol", statusCode: 429 });
  });

  it("fails loud with HTTP 502 when Solana RPC fails", async () => {
    process.env.SOLANA_RPC_URL = "https://solana-mainnet.example.com/v2/test";
    globalThis.fetch = vi.fn<typeof fetch>(
      async () => new Response("bad gateway", { status: 502 })
    );

    const res = await solWalletGet(
      new NextRequest(`http://localhost:3000/api/wallet/${TEST_SOL_WALLET}`),
      { params: Promise.resolve({ address: TEST_SOL_WALLET }) }
    );
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body).toMatchObject({ ok: false, provider: "alchemy_sol", statusCode: 502 });
  });
});

describe("GET /api/leaderboard", () => {
  it("deduplicates tokens by highest 24h volume liquid pool and excludes zero-liquidity pools", async () => {
    globalThis.fetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes("/tokens/v1/solana/")) {
        return new Response(
          JSON.stringify([
            // Zero-liquidity pool with bogus volume should be excluded
            {
              chainId: "solana",
              dexId: "unknown",
              pairAddress: "dead-liq-pair",
              baseToken: {
                address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
                name: "Jupiter",
                symbol: "JUP",
              },
              priceUsd: "1.10",
              volume: { h24: 999_999_999 },
              liquidity: { usd: 0 },
              priceChange: { h24: 10 },
            },
            // Lower-volume JUP pool
            {
              chainId: "solana",
              dexId: "orca",
              pairAddress: "jup-orca-low",
              baseToken: {
                address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
                name: "Jupiter",
                symbol: "JUP",
              },
              priceUsd: "1.12",
              volume: { h24: 1_000_000 },
              liquidity: { usd: 500_000 },
              priceChange: { h24: 4.5 },
            },
            // Higher-volume JUP pool (winner for JUP!)
            {
              chainId: "solana",
              dexId: "raydium",
              pairAddress: "jup-ray-top",
              baseToken: {
                address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
                name: "Jupiter",
                symbol: "JUP",
              },
              priceUsd: "1.13",
              volume: { h24: 12_000_000 },
              liquidity: { usd: 3_500_000 },
              priceChange: { h24: 5.2 },
            },
          ]),
          { status: 200 }
        );
      }

      return new Response(
        JSON.stringify([
          {
            chainId: "ethereum",
            dexId: "uniswap",
            pairAddress: "weth-uni-top",
            baseToken: {
              address: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
              name: "Wrapped Ether",
              symbol: "WETH",
            },
            priceUsd: "3200.00",
            volume: { h24: 28_000_000 },
            liquidity: { usd: 45_000_000 },
            priceChange: { h24: 2.1 },
          },
        ]),
        { status: 200 }
      );
    });

    const res = await leaderboardGet(
      new NextRequest("http://localhost:3000/api/leaderboard?chain=all")
    );
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.ok).toBe(true);
    expect(body.entries).toHaveLength(2);
    expect(body.entries[0].symbol).toBe("WETH");
    expect(body.entries[0].rank).toBe(1);
    expect(body.entries[1].symbol).toBe("JUP");
    expect(body.entries[1].pairAddress).toBe("jup-ray-top");
    expect(body.entries[1].rank).toBe(2);
    expect(body.entries[0].volumeSharePct + body.entries[1].volumeSharePct).toBeCloseTo(
      100,
      1
    );
  });

  it("returns explicit HTTP 503 when DexScreener fails", async () => {
    globalThis.fetch = vi.fn<typeof fetch>(
      async () => new Response("upstream error", { status: 503 })
    );

    const res = await leaderboardGet(
      new NextRequest("http://localhost:3000/api/leaderboard?chain=solana")
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body).toMatchObject({ ok: false, provider: "dexscreener", statusCode: 503 });
  });
});
