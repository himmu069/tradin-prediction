import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { clearContractScans, closeDb } from "@/lib/db";
import { getRateLimiter, getResilienceCache } from "@/lib/resilience";
import {
  extractScreenerSecuritySignals,
  normalizeGoPlusPercent,
} from "@/lib/goplus";
import { evaluateContractRisk } from "@/lib/contract-risk";
import { POST as analyzePost } from "@/app/api/screener/analyze/route";
import {
  DELETE as historyDelete,
  GET as historyGet,
} from "@/app/api/screener/history/route";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "chainscope-screener-test-"));
const tempDbPath = path.join(tempDir, "test-screener.db");
const originalDbEnv = process.env.CHAINSCOPE_DB_PATH;
const originalEthUrl = process.env.ETH_RPC_URL;
const originalSolUrl = process.env.SOLANA_RPC_URL;
const originalAlchemyKey = process.env.ALCHEMY_API_KEY;

const ETH_USDT = "0xdac17f958d2ee523a2206206994597c13d831ec7";
const ETH_UNI = "0x1f9840a85d5af5bf1d1762f925bdaddc4201f984";
const SOL_USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SOL_CUSTOM = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const SPL_TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";

beforeEach(() => {
  process.env.CHAINSCOPE_DB_PATH = tempDbPath;
  delete process.env.ETH_RPC_URL;
  delete process.env.SOLANA_RPC_URL;
  delete process.env.ALCHEMY_API_KEY;
  closeDb();
  clearContractScans();
  getResilienceCache().clear();
  getRateLimiter().reset();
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

describe("contract-risk.ts & goplus.ts normalization", () => {
  it("normalizes GoPlus 0..1 ratios to 0..100% accurately (0.20 => 20% > 15%)", () => {
    expect(normalizeGoPlusPercent("0.20")).toBe(20);
    expect(normalizeGoPlusPercent("1")).toBe(100);
    expect(normalizeGoPlusPercent("0")).toBe(0);
    expect(normalizeGoPlusPercent("")).toBeNull();
    expect(normalizeGoPlusPercent(null)).toBeNull();

    const extracted = extractScreenerSecuritySignals("ethereum", {
      token_name: "Tax Token",
      token_symbol: "TAX",
      is_honeypot: "0",
      is_open_source: "1",
      buy_tax: "0.05",
      sell_tax: "0.20",
      cannot_sell_all: "0",
      holders: [
        { address: "0x1111111111111111111111111111111111111111", percent: "0.35" },
        { address: "0x2222222222222222222222222222222222222222", percent: "0.20" },
      ],
    });

    expect(extracted.security.buyTaxPct).toBe(5);
    expect(extracted.security.sellTaxPct).toBe(20);
    expect(extracted.top10HolderConcentrationPct).toBe(55);

    const risk = evaluateContractRisk({
      chain: "ethereum",
      goPlusIndexed: true,
      security: extracted.security,
      onChain: { chain: "ethereum", verifiedContract: true, bytecodeBytes: 1200 },
      top10HolderConcentrationPct: extracted.top10HolderConcentrationPct,
      marketData: {
        pairCount: 1,
        totalLiquidityUsd: 100_000,
        totalVolume24hUsd: 50_000,
        earliestPairCreatedAt: Date.now() - 30 * 86_400_000,
        pairAgeHours: 720,
        topPool: null,
        pools: [],
      },
    });

    const sellFactor = risk.factors.find((f) => f.id === "eth_sell_tax");
    expect(sellFactor?.status).toBe("triggered");
    expect(sellFactor?.points).toBe(30);
    expect(risk.verdict).toBe("CAUTION");
  });

  it("scores a blue-chip Ethereum token as SAFE and confirmed honeypots as CRITICAL_HONEYPOT", () => {
    const safeExtracted = extractScreenerSecuritySignals("ethereum", {
      token_name: "Uniswap",
      token_symbol: "UNI",
      is_honeypot: "0",
      is_open_source: "1",
      buy_tax: "0",
      sell_tax: "0",
      cannot_buy: "0",
      cannot_sell_all: "0",
      is_proxy: "0",
      selfdestruct: "0",
      hidden_owner: "0",
      transfer_pausable: "0",
      is_blacklisted: "0",
      is_whitelisted: "0",
      holders: [{ address: ETH_UNI, percent: "0.12" }],
    });

    const safeRisk = evaluateContractRisk({
      chain: "ethereum",
      goPlusIndexed: true,
      security: safeExtracted.security,
      onChain: { chain: "ethereum", verifiedContract: true, bytecodeBytes: 8500 },
      top10HolderConcentrationPct: safeExtracted.top10HolderConcentrationPct,
      marketData: {
        pairCount: 3,
        totalLiquidityUsd: 25_000_000,
        totalVolume24hUsd: 8_000_000,
        earliestPairCreatedAt: Date.now() - 365 * 86_400_000,
        pairAgeHours: 8760,
        topPool: null,
        pools: [],
      },
    });
    expect(safeRisk.verdict).toBe("SAFE");
    expect(safeRisk.riskScore).toBe(0);

    const trapRisk = evaluateContractRisk({
      chain: "ethereum",
      goPlusIndexed: true,
      security: { ...safeExtracted.security, isHoneypot: true, sellTaxPct: 99 },
      onChain: { chain: "ethereum", verifiedContract: true, bytecodeBytes: 1800 },
      top10HolderConcentrationPct: 20,
      marketData: null,
    });
    expect(trapRisk.verdict).toBe("CRITICAL_HONEYPOT");
    expect(trapRisk.riskScore).toBeGreaterThanOrEqual(85);
  });

  it("caps centralized stablecoin controls below CRITICAL_HONEYPOT and never marks unindexed contracts SAFE", () => {
    // Active Solana mint/freeze/closable/mutable controls (centralized stablecoin traits, not honeypot)
    const usdcLike = evaluateContractRisk({
      chain: "solana",
      goPlusIndexed: true,
      security: {
        buyTaxPct: null,
        sellTaxPct: null,
        isHoneypot: false,
        cannotBuy: "unknown",
        cannotSellAll: false,
        isOpenSource: "unknown",
        isProxy: "unknown",
        selfdestruct: "unknown",
        hiddenOwner: "unknown",
        transferPausable: "unknown",
        isBlacklisted: "unknown",
        isWhitelisted: "unknown",
        isMintable: true,
        isFreezable: true,
        isClosable: true,
        isMetadataMutable: true,
        nonTransferable: false,
      },
      onChain: {
        chain: "solana",
        verifiedContract: true,
        mintAuthority: "2wmVCSfPxGPjrnMMn7rchp4uaeoTqN39mXFC2zhPdri9",
        freezeAuthority: "3sNxb7thZ123456789abcdefghij",
      },
      top10HolderConcentrationPct: 90,
      marketData: {
        pairCount: 1,
        totalLiquidityUsd: 5000,
        totalVolume24hUsd: 1000,
        earliestPairCreatedAt: Date.now() - 3600_000,
        pairAgeHours: 1,
        topPool: null,
        pools: [],
      },
    });
    // Even with >75 raw points, centralized non-honeypot traits never escalate to CRITICAL_HONEYPOT
    expect(usdcLike.verdict).toBe("HIGH_RISK");
    expect(usdcLike.riskScore).toBeLessThanOrEqual(74);

    // Empty GoPlus / unindexed or unknown critical fields never return SAFE
    const unindexed = evaluateContractRisk({
      chain: "ethereum",
      goPlusIndexed: false,
      security: extractScreenerSecuritySignals("ethereum", null).security,
      onChain: { chain: "ethereum", verifiedContract: true, bytecodeBytes: 2500 },
      top10HolderConcentrationPct: null,
      marketData: null,
    });
    expect(unindexed.verdict).not.toBe("SAFE");
    expect(unindexed.verdict).toBe("CAUTION");
    expect(unindexed.unknownSignalsCount).toBeGreaterThan(0);
    expect(unindexed.warnings[0]).toContain("unindexed");
  });
});

describe("POST /api/screener/analyze and /api/screener/history", () => {
  it("validates inputs, rejects Ethereum EOA (eth_getCode === '0x'), and fails loud when RPC missing", async () => {
    // Missing RPC env returns HTTP 503
    const missingRpcRes = await analyzePost(
      new NextRequest("http://localhost:3000/api/screener/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chain: "ethereum", address: ETH_USDT }),
      })
    );
    expect(missingRpcRes.status).toBe(503);
    expect((await missingRpcRes.json()).ok).toBe(false);

    // Invalid Base58 / ETH address rejected with HTTP 400
    const badAddrRes = await analyzePost(
      new NextRequest("http://localhost:3000/api/screener/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chain: "solana", address: "0x1234" }),
      })
    );
    expect(badAddrRes.status).toBe(400);

    // EOA rejection on eth_getCode === "0x"
    process.env.ETH_RPC_URL = "https://eth-mainnet.example.com";
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes("eth-mainnet")) {
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x" }), {
          status: 200,
        });
      }
      if (url.includes("gopluslabs")) {
        return new Response(JSON.stringify({ code: 1, result: {} }), { status: 200 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });

    try {
      const eoaRes = await analyzePost(
        new NextRequest("http://localhost:3000/api/screener/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chain: "ethereum", address: ETH_USDT }),
        })
      );
      expect(eoaRes.status).toBe(400);
      const eoaBody = await eoaRes.json();
      expect(eoaBody.message).toBe(
        "Address is an EOA wallet (or EIP-7702 delegated EOA), not a deployed smart contract"
      );

      // EIP-7702 23-byte delegated EOA bytecode (0xef0100 + 20-byte delegate address) must also reject HTTP 400 and never persist to SQLite
      getResilienceCache().clear();
      globalThis.fetch = vi.fn<typeof fetch>(async (input) => {
        const url = String(input);
        if (url.includes("eth-mainnet")) {
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: 1,
              // 3 bytes magic/version (ef0100) + 20-byte delegated address (40 hex chars) = 23 bytes
              result: "0xef01001111111111111111111111111111111111111111",
            }),
            { status: 200 }
          );
        }
        if (url.includes("gopluslabs")) {
          return new Response(JSON.stringify({ code: 1, result: {} }), { status: 200 });
        }
        return new Response(JSON.stringify([]), { status: 200 });
      });

      const eip7702Res = await analyzePost(
        new NextRequest("http://localhost:3000/api/screener/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chain: "ethereum",
            address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
          }),
        })
      );
      expect(eip7702Res.status).toBe(400);
      const eip7702Body = await eip7702Res.json();
      expect(eip7702Body.message).toBe(
        "Address is an EOA wallet (or EIP-7702 delegated EOA), not a deployed smart contract"
      );

      const histAfterRejectedEoa = await historyGet(
        new NextRequest("http://localhost:3000/api/screener/history")
      );
      expect((await histAfterRejectedEoa.json()).count).toBe(0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("handles nested Solana GoPlus { status: '1' }, case-sensitive Base58 lookup, live getAccountInfo, and DexScreener v1 Pair[] array, then persists to SQLite history", async () => {
    process.env.SOLANA_RPC_URL = "https://sol-mainnet.example.com";

    const originalFetch = globalThis.fetch;
    let goPlusUrlRequested = "";

    globalThis.fetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes("sol-mainnet")) {
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            result: {
              value: {
                owner: SPL_TOKEN_PROGRAM,
                data: {
                  parsed: {
                    type: "mint",
                    info: {
                      decimals: 6,
                      supply: "5000000000000",
                      mintAuthority: "2wmVCSfPxGPjrnMMn7rchp4uaeoTqN39mXFC2zhPdri9",
                      freezeAuthority: null,
                      isInitialized: true,
                    },
                  },
                },
              },
            },
          }),
          { status: 200 }
        );
      }

      if (url.includes("gopluslabs")) {
        goPlusUrlRequested = url;
        return new Response(
          JSON.stringify({
            code: 1,
            result: {
              // Exact case-sensitive Base58 key required
              [SOL_USDC]: {
                metadata: { name: "USD Coin", symbol: "USDC" },
                mintable: { status: "1" },
                freezable: { status: "0" },
                closable: { status: "0" },
                metadata_mutable: { status: "1" },
                non_transferable: "0",
                holder_count: "2150000",
                holders: [
                  { account: SOL_CUSTOM, percent: "0.18", is_locked: 1 },
                  { account: "HN7cABqLq46Es1jh92dQQisAq662SmxELLLsHHe4YWrH", percent: "0.09" },
                ],
              },
            },
          }),
          { status: 200 }
        );
      }

      if (url.includes("dexscreener")) {
        // DexScreener v1 returns a top-level Pair[] array directly
        return new Response(
          JSON.stringify([
            {
              chainId: "solana",
              dexId: "raydium",
              pairAddress: "58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2",
              pairCreatedAt: Date.now() - 48 * 3_600_000,
              baseToken: { address: SOL_USDC, symbol: "USDC", name: "USD Coin" },
              quoteToken: { address: "So111", symbol: "SOL" },
              priceUsd: "1.00",
              liquidity: { usd: 8500000 },
              volume: { h24: 42000000 },
              priceChange: { h24: 0.02 },
            },
          ]),
          { status: 200 }
        );
      }

      return new Response("not found", { status: 404 });
    });

    try {
      const res = await analyzePost(
        new NextRequest("http://localhost:3000/api/screener/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chain: "solana", address: SOL_USDC }),
        })
      );

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.ok).toBe(true);
      expect(goPlusUrlRequested).toContain(SOL_USDC); // Never lowercased Base58!

      const audit = body.audit;
      expect(audit.tokenSymbol).toBe("USDC");
      expect(audit.onChain.programName).toBe("SPL Token");
      expect(audit.onChain.mintAuthority).toBe("2wmVCSfPxGPjrnMMn7rchp4uaeoTqN39mXFC2zhPdri9");
      expect(audit.onChain.freezeAuthority).toBeNull();
      expect(audit.security.isMintable).toBe(true);
      expect(audit.security.isFreezable).toBe(false);
      expect(audit.security.isMetadataMutable).toBe(true);
      expect(audit.top10HolderConcentrationPct).toBe(27);
      expect(audit.marketData).not.toBeNull();
      expect(audit.marketData.totalLiquidityUsd).toBe(8500000);
      expect(audit.marketData.topPool.dexId).toBe("raydium");
      expect(audit.verdict).toBe("CAUTION");

      // Simulate reload via closeDb() and verify GET/DELETE /api/screener/history
      closeDb();
      const histRes = await historyGet(new NextRequest("http://localhost:3000/api/screener/history"));
      expect(histRes.status).toBe(200);
      const histBody = await histRes.json();
      expect(histBody.count).toBe(1);
      expect(histBody.scans[0].address).toBe(SOL_USDC);

      const delOne = await historyDelete(
        new NextRequest(`http://localhost:3000/api/screener/history?id=${histBody.scans[0].id}`, {
          method: "DELETE",
        })
      );
      expect(delOne.status).toBe(200);
      expect((await delOne.json()).remaining).toBe(0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("handles empty GoPlus {} as CAUTION (never SAFE), tolerates DexScreener failure with marketData: null, and fails loud (502) when GoPlus/RPC fails", async () => {
    process.env.ETH_RPC_URL = "https://eth-mainnet.example.com";
    const originalFetch = globalThis.fetch;

    // Case 1: Empty GoPlus {} + DexScreener 503 outage -> HTTP 200 CAUTION + marketData: null
    globalThis.fetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes("eth-mainnet")) {
        return new Response(
          JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x6080604052" }),
          { status: 200 }
        );
      }
      if (url.includes("gopluslabs")) {
        return new Response(JSON.stringify({ code: 1, result: {} }), { status: 200 });
      }
      return new Response("DexScreener down", { status: 503 });
    });

    try {
      const degradedRes = await analyzePost(
        new NextRequest("http://localhost:3000/api/screener/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chain: "ethereum", address: ETH_UNI }),
        })
      );
      expect(degradedRes.status).toBe(200);
      const degradedBody = await degradedRes.json();
      expect(degradedBody.audit.goPlusIndexed).toBe(false);
      expect(degradedBody.audit.marketData).toBeNull();
      expect(degradedBody.audit.verdict).toBe("CAUTION");
      expect(degradedBody.audit.verdict).not.toBe("SAFE");
      expect(degradedBody.audit.warnings.length).toBeGreaterThanOrEqual(2);

      // Case 2: GoPlus 502 outage -> fail loud HTTP 502
      getResilienceCache().clear();
      globalThis.fetch = vi.fn<typeof fetch>(async (input) => {
        const url = String(input);
        if (url.includes("eth-mainnet")) {
          return new Response(
            JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x6080604052" }),
            { status: 200 }
          );
        }
        return new Response("Bad Gateway", { status: 502 });
      });

      const failRes = await analyzePost(
        new NextRequest("http://localhost:3000/api/screener/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chain: "ethereum", address: ETH_UNI }),
        })
      );
      expect(failRes.status).toBe(502);
      expect((await failRes.json()).ok).toBe(false);

      // Clear history endpoint works
      const clearRes = await historyDelete(
        new NextRequest("http://localhost:3000/api/screener/history", { method: "DELETE" })
      );
      expect(clearRes.status).toBe(200);
      expect((await clearRes.json()).purgedCount).toBe(1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("queries DexScreener /token-pairs/v1, deduplicates pools, sums totalLiquidity/volume24h, and restricts topPoolPrice to base-matched pools", async () => {
    process.env.ETH_RPC_URL = "https://eth-mainnet.example.com";
    const originalFetch = globalThis.fetch;
    let dexUrlRequested = "";
    const now = Date.now();
    const oldestCreated = now - 200 * 3_600_000;

    globalThis.fetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes("eth-mainnet")) {
        return new Response(
          JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x6080604052" }),
          { status: 200 }
        );
      }
      if (url.includes("gopluslabs")) {
        return new Response(
          JSON.stringify({
            code: 1,
            result: {
              [ETH_USDT]: {
                token_name: "Tether USD",
                token_symbol: "USDT",
                is_honeypot: "0",
                is_open_source: "1",
                buy_tax: "0",
                sell_tax: "0",
                cannot_sell_all: "0",
                holders: [{ address: ETH_UNI, percent: "0.10" }],
              },
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes("dexscreener")) {
        dexUrlRequested = url;
        return new Response(
          JSON.stringify([
            // Pool 1 (highest liquidity): USDT is quoteToken, baseToken is WETH ($3200) -> MUST NOT be used as USDT price
            {
              chainId: "ethereum",
              dexId: "uniswap",
              pairAddress: "0xPoolHighLiqQuoteSide",
              pairCreatedAt: now - 48 * 3_600_000,
              baseToken: { address: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", symbol: "WETH" },
              quoteToken: { address: ETH_USDT, symbol: "USDT" },
              priceUsd: "3200.00",
              liquidity: { usd: 50_000_000 },
              volume: { h24: 20_000_000 },
            },
            // Duplicate of Pool 1 with different casing -> must deduplicate cleanly
            {
              chainId: "ethereum",
              dexId: "uniswap",
              pairAddress: "0xpoolhighliqquoteside",
              pairCreatedAt: now - 48 * 3_600_000,
              baseToken: { address: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", symbol: "WETH" },
              quoteToken: { address: ETH_USDT, symbol: "USDT" },
              priceUsd: "3200.00",
              liquidity: { usd: 50_000_000 },
              volume: { h24: 20_000_000 },
            },
            // Pool 2 (lower liquidity, base-matched): baseToken IS ETH_USDT ($1.0002) -> topPoolPrice MUST use $1.0002
            {
              chainId: "ethereum",
              dexId: "curve",
              pairAddress: "0xPoolBaseMatched",
              pairCreatedAt: oldestCreated,
              baseToken: { address: ETH_USDT.toUpperCase().replace("0X", "0x"), symbol: "USDT" },
              quoteToken: { address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", symbol: "USDC" },
              priceUsd: "1.0002",
              liquidity: { usd: 12_000_000 },
              volume: { h24: 6_500_000 },
            },
          ]),
          { status: 200 }
        );
      }
      return new Response("not found", { status: 404 });
    });

    try {
      const res = await analyzePost(
        new NextRequest("http://localhost:3000/api/screener/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chain: "ethereum", address: ETH_USDT }),
        })
      );
      expect(res.status).toBe(200);
      expect(dexUrlRequested).toContain(`/token-pairs/v1/ethereum/${ETH_USDT}`);

      const body = await res.json();
      const market = body.audit.marketData;
      expect(market.pairCount).toBe(2);
      expect(market.totalLiquidityUsd).toBe(62_000_000);
      expect(market.totalVolume24hUsd).toBe(26_500_000);
      expect(market.topPool.dexId).toBe("uniswap");
      expect(market.topPool.liquidityUsd).toBe(50_000_000);
      // Quote-side Pool 1's $3200 WETH price must NEVER overwrite USDT's base-matched $1.0002 price
      expect(market.topPoolPriceUsd).toBe(1.0002);
      expect(market.topPool.priceUsd).toBe(1.0002);
      expect(market.earliestPairCreatedAt).toBe(oldestCreated);
      expect(market.pairAgeHours).toBeGreaterThanOrEqual(199);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
