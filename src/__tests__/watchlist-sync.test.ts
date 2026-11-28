import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAlertEvents, closeDb, getDb } from "@/lib/db";
import { getRateLimiter, getResilienceCache } from "@/lib/resilience";
import { DELETE as walletsDelete, GET as walletsGet, POST as walletsPost } from "@/app/api/wallets/route";
import { POST as watchSyncPost } from "@/app/api/watch/sync/route";
import { GET as transfersGet, PATCH as transfersPatch } from "@/app/api/transfers/route";
import { GET as exportGet } from "@/app/api/export/route";
import { GET as networkStatsGet } from "@/app/api/network/stats/route";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "chainscope-watch-test-"));
const tempDbPath = path.join(tempDir, "test-watch.db");
const originalDbEnv = process.env.CHAINSCOPE_DB_PATH;
const originalEthUrl = process.env.ETH_RPC_URL;
const originalSolUrl = process.env.SOLANA_RPC_URL;
const originalAlchemyKey = process.env.ALCHEMY_API_KEY;

const ETH_WALLET_A = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const ETH_WALLET_B = "0x28C6c06298d514Db089934071355E5743bf21d60";
const SOL_WALLET = "HN7cABqLq46Es1jh92dQQisAq662SmxELLLsHHe4YWrH";
const USDC_ETH = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const USDC_SOL = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SPAM_ERC20 = "0x1111111111111111111111111111111111111111";

beforeEach(() => {
  process.env.CHAINSCOPE_DB_PATH = tempDbPath;
  delete process.env.ETH_RPC_URL;
  delete process.env.SOLANA_RPC_URL;
  delete process.env.ALCHEMY_API_KEY;
  closeDb();
  const db = getDb();
  db.prepare("DELETE FROM watched_wallets").run();
  clearAlertEvents(db);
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

describe("/api/wallets Zod validation and SQLite CRUD", () => {
  it("validates Ethereum & Solana addresses with Zod and persists across DB reopen", async () => {
    const badRes = await walletsPost(
      new NextRequest("http://localhost:3000/api/wallets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: "not_an_address", chain: "ethereum" }),
      })
    );
    expect(badRes.status).toBe(400);

    const mismatchRes = await walletsPost(
      new NextRequest("http://localhost:3000/api/wallets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: SOL_WALLET, chain: "ethereum" }),
      })
    );
    expect(mismatchRes.status).toBe(400);

    const saveEth = await walletsPost(
      new NextRequest("http://localhost:3000/api/wallets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address: ETH_WALLET_A,
          chain: "ethereum",
          label: "Vitalik",
          minUsd: 1000,
          tokenFilter: ["USDC", "ETH"],
        }),
      })
    );
    expect(saveEth.status).toBe(200);

    const saveSol = await walletsPost(
      new NextRequest("http://localhost:3000/api/wallets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address: SOL_WALLET,
          chain: "solana",
          label: "SOL Whale",
          minUsd: 500,
        }),
      })
    );
    expect(saveSol.status).toBe(200);

    // Simulate reload via closeDb()
    closeDb();
    const listRes = await walletsGet(new NextRequest("http://localhost:3000/api/wallets"));
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.count).toBe(2);

    const delRes = await walletsDelete(
      new NextRequest(`http://localhost:3000/api/wallets?address=${ETH_WALLET_A}`, {
        method: "DELETE",
      })
    );
    expect(delRes.status).toBe(200);
    expect((await delRes.json()).remainingCount).toBe(1);
  });
});

describe("POST /api/watch/sync, /api/transfers, and /api/export", () => {
  it("syncs ETH & SOL via resilience, deduplicates per (wallet, tx, token), filters spam, skips stored SOL sigs, and supports PATCH/export", async () => {
    process.env.ETH_RPC_URL = "https://eth-mainnet.example.com";
    process.env.SOLANA_RPC_URL = "https://sol-mainnet.example.com";

    // Wallet A: minUsd 1000, unfiltered tokens -> excludes unpriced spam airdrop
    await walletsPost(
      new NextRequest("http://localhost:3000/api/wallets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address: ETH_WALLET_A,
          chain: "ethereum",
          label: "Whale A",
          minUsd: 1000,
        }),
      })
    );
    // Wallet B: same txHash involvement + minUsd 0 (receives unpriced ERC-20 + USDC)
    await walletsPost(
      new NextRequest("http://localhost:3000/api/wallets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address: ETH_WALLET_B,
          chain: "ethereum",
          label: "Whale B",
          minUsd: 0,
        }),
      })
    );
    // Solana wallet
    await walletsPost(
      new NextRequest("http://localhost:3000/api/wallets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address: SOL_WALLET,
          chain: "solana",
          label: "Solana Treasury",
          minUsd: 500,
        }),
      })
    );

    let solGetTxCalls = 0;
    const ethRequests: Array<Record<string, unknown>> = [];
    const solTxVersions: number[] = [];

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.includes("api.binance.com")) {
        const price = url.includes("ETHUSDT") ? "2500.00" : "180.00";
        return new Response(JSON.stringify({ lastPrice: price }), { status: 200 });
      }

      const body = init?.body ? JSON.parse(String(init.body)) : {};

      if (url.includes("eth-mainnet")) {
        ethRequests.push(body);
        const param = body.params?.[0] ?? {};
        const sharedTx = "0xsharedtx1234";
        if (param.toAddress?.toLowerCase() === ETH_WALLET_A.toLowerCase()) {
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: 1,
              result: {
                transfers: [
                  // 0-value gas/wrapper leg on shared tx must NOT block USDC leg
                  {
                    blockNum: "0x1",
                    uniqueId: "leg-zero",
                    hash: sharedTx,
                    from: ETH_WALLET_B.toLowerCase(),
                    to: ETH_WALLET_A.toLowerCase(),
                    value: 0,
                    asset: "ETH",
                    category: "external",
                    metadata: { blockTimestamp: "2026-11-28T10:00:00.000Z" },
                  },
                  // Verified Mainnet USDC ($2500) -> passes Wallet A (minUsd 1000)
                  {
                    blockNum: "0x1",
                    uniqueId: "leg-usdc",
                    hash: sharedTx,
                    from: ETH_WALLET_B.toLowerCase(),
                    to: ETH_WALLET_A.toLowerCase(),
                    value: 2500,
                    asset: "USDC",
                    category: "erc20",
                    rawContract: { address: USDC_ETH },
                    metadata: { blockTimestamp: "2026-11-28T10:00:00.000Z" },
                  },
                  // Unpriced unknown spam token -> excluded for Wallet A (minUsd 1000)
                  {
                    blockNum: "0x1",
                    uniqueId: "leg-spam",
                    hash: sharedTx,
                    from: ETH_WALLET_B.toLowerCase(),
                    to: ETH_WALLET_A.toLowerCase(),
                    value: 99999,
                    asset: "SPAM",
                    category: "erc20",
                    rawContract: { address: SPAM_ERC20 },
                    metadata: { blockTimestamp: "2026-11-28T10:00:00.000Z" },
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
            id: 2,
            result: {
              transfers:
                param.fromAddress?.toLowerCase() === ETH_WALLET_B.toLowerCase()
                  ? [
                      {
                        blockNum: "0x1",
                        uniqueId: "leg-b-out-usdc",
                        hash: sharedTx,
                        from: ETH_WALLET_B.toLowerCase(),
                        to: ETH_WALLET_A.toLowerCase(),
                        value: 2500,
                        asset: "USDC",
                        category: "erc20",
                        rawContract: { address: USDC_ETH },
                        metadata: { blockTimestamp: "2026-11-28T10:00:00.000Z" },
                      },
                      {
                        blockNum: "0x1",
                        uniqueId: "leg-b-out-spam",
                        hash: sharedTx,
                        from: ETH_WALLET_B.toLowerCase(),
                        to: ETH_WALLET_A.toLowerCase(),
                        value: 99999,
                        asset: "SPAM",
                        category: "erc20",
                        rawContract: { address: SPAM_ERC20 },
                        metadata: { blockTimestamp: "2026-11-28T10:00:00.000Z" },
                      },
                    ]
                  : [],
            },
          }),
          { status: 200 }
        );
      }

      if (url.includes("sol-mainnet")) {
        if (Array.isArray(body)) {
          solGetTxCalls += 1;
          for (const item of body) {
            if (item.method === "getTransaction") {
              solTxVersions.push(item.params?.[1]?.maxSupportedTransactionVersion);
            }
          }
          return new Response(
            JSON.stringify([
              {
                jsonrpc: "2.0",
                id: 1,
                result: {
                  slot: 300,
                  blockTime: 1764300000,
                  transaction: {
                    signatures: ["solSigStored111"],
                    message: { accountKeys: [SOL_WALLET] },
                  },
                  meta: {
                    err: null,
                    fee: 5000,
                    preBalances: [2_000_000_000],
                    postBalances: [2_000_000_000],
                    preTokenBalances: [
                      {
                        accountIndex: 1,
                        mint: USDC_SOL,
                        owner: SOL_WALLET,
                        uiTokenAmount: { amount: "0", decimals: 6, uiAmount: 0 },
                      },
                    ],
                    postTokenBalances: [
                      {
                        accountIndex: 1,
                        mint: USDC_SOL,
                        owner: SOL_WALLET,
                        uiTokenAmount: { amount: "1200000000", decimals: 6, uiAmount: 1200 },
                      },
                    ],
                  },
                },
              },
            ]),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            result: [{ signature: "solSigStored111", slot: 300, err: null, blockTime: 1764300000 }],
          }),
          { status: 200 }
        );
      }

      return new Response("unexpected url", { status: 500 });
    });

    try {
      const sync1 = await watchSyncPost(
        new NextRequest("http://localhost:3000/api/watch/sync", { method: "POST" })
      );
      expect(sync1.status).toBe(200);
      const sync1Body = await sync1.json();
      expect(sync1Body.ok).toBe(true);
      expect(sync1Body.walletsSynced).toBe(3);

      // Verify ETH maxCount: "0x0a" & categories external+internal+erc20
      const firstEthParam = (ethRequests[0]?.params as Array<Record<string, unknown>>)?.[0];
      expect(firstEthParam?.maxCount).toBe("0x0a");
      expect(firstEthParam?.category).toEqual(["external", "internal", "erc20"]);

      // Verify Solana getTransaction used maxSupportedTransactionVersion: 1
      expect(solTxVersions).toEqual([1]);
      expect(solGetTxCalls).toBe(1);

      // Expected composite alerts: (A, USDC), (B, USDC), (B, SPAM [minUsd 0]), (SOL, USDC); (A, SPAM) excluded
      expect(sync1Body.newAlertsCount).toBe(4);
      const alertKeys = sync1Body.newAlerts.map(
        (a: { walletAddress: string; tokenSymbol: string }) =>
          `${a.walletAddress.startsWith("0x") ? a.walletAddress.toLowerCase() : a.walletAddress}:${a.tokenSymbol}`
      );
      expect(alertKeys).toContain(`${ETH_WALLET_A.toLowerCase()}:USDC`);
      expect(alertKeys).not.toContain(`${ETH_WALLET_A.toLowerCase()}:SPAM`);
      expect(alertKeys).toContain(`${ETH_WALLET_B.toLowerCase()}:USDC`);
      expect(alertKeys).toContain(`${ETH_WALLET_B.toLowerCase()}:SPAM`);
      expect(alertKeys).toContain(`${SOL_WALLET}:USDC`);

      // Second sync with TTL cache cleared: SOLANA MUST SKIP getTransaction because signature already in SQLite
      getResilienceCache().clear();
      const sync2 = await watchSyncPost(
        new NextRequest("http://localhost:3000/api/watch/sync", { method: "POST" })
      );
      expect(sync2.status).toBe(200);
      const sync2Body = await sync2.json();
      expect(sync2Body.newAlertsCount).toBe(0);
      expect(solGetTxCalls).toBe(1); // Zero additional getTransaction calls!

      // Transfers GET + PATCH
      const listRes = await transfersGet(new NextRequest("http://localhost:3000/api/transfers"));
      const listBody = await listRes.json();
      expect(listBody.count).toBe(4);
      expect(listBody.unreadCount).toBe(4);

      const firstId = listBody.signals[0].id as string;
      const patchOne = await transfersPatch(
        new NextRequest("http://localhost:3000/api/transfers", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: firstId, isRead: true }),
        })
      );
      expect(patchOne.status).toBe(200);
      expect((await patchOne.json()).unreadCount).toBe(3);

      const patchAll = await transfersPatch(
        new NextRequest("http://localhost:3000/api/transfers", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ markAll: true }),
        })
      );
      expect((await patchAll.json()).unreadCount).toBe(0);

      // Export CSV & JSON from SQLite
      const csvRes = await exportGet(
        new NextRequest("http://localhost:3000/api/export?type=signals&format=csv")
      );
      expect(csvRes.status).toBe(200);
      expect(csvRes.headers.get("content-type")).toContain("text/csv");
      const csvText = await csvRes.text();
      expect(csvText).toContain("0xsharedtx1234");
      expect(csvText).toContain("solSigStored111");

      const jsonEntitiesRes = await exportGet(
        new NextRequest("http://localhost:3000/api/export?type=entities&format=json")
      );
      expect(jsonEntitiesRes.status).toBe(200);
      const entitiesArr = await jsonEntitiesRes.json();
      expect(entitiesArr).toHaveLength(3);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("allows unpriced tokens when explicitly named in token_filter even if minUsd > 0, and surfaces partial RPC failure vs all-failed 502", async () => {
    process.env.ETH_RPC_URL = "https://eth-mainnet.example.com";
    process.env.SOLANA_RPC_URL = "https://sol-mainnet.example.com";

    // Eth wallet requires minUsd 5000 but explicitly whitelists OBSCURE in tokenFilter
    await walletsPost(
      new NextRequest("http://localhost:3000/api/wallets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address: ETH_WALLET_A,
          chain: "ethereum",
          label: "Whitelist Token",
          minUsd: 5000,
          tokenFilter: "OBSCURE",
        }),
      })
    );
    await walletsPost(
      new NextRequest("http://localhost:3000/api/wallets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address: SOL_WALLET,
          chain: "solana",
          label: "Failing Sol",
        }),
      })
    );

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.includes("api.binance.com")) {
        return new Response(JSON.stringify({ lastPrice: "2500" }), { status: 200 });
      }
      if (url.includes("sol-mainnet")) {
        return new Response("Solana upstream down", { status: 502 });
      }
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const param = body.params?.[0] ?? {};
      if (param.toAddress) {
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            result: {
              transfers: [
                {
                  blockNum: "0x2",
                  uniqueId: "leg-obscure",
                  hash: "0xobscuretx",
                  from: ETH_WALLET_B.toLowerCase(),
                  to: ETH_WALLET_A.toLowerCase(),
                  value: 42,
                  asset: "OBSCURE",
                  category: "erc20",
                  rawContract: { address: SPAM_ERC20 },
                  metadata: { blockTimestamp: "2026-11-28T11:00:00.000Z" },
                },
              ],
            },
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({ jsonrpc: "2.0", id: 2, result: { transfers: [] } }),
        { status: 200 }
      );
    });

    try {
      const partialRes = await watchSyncPost(
        new NextRequest("http://localhost:3000/api/watch/sync", { method: "POST" })
      );
      expect(partialRes.status).toBe(200);
      const partialBody = await partialRes.json();
      expect(partialBody.ok).toBe(true);
      expect(partialBody.partialFailure).toBe(true);
      expect(partialBody.walletsSynced).toBe(1);
      expect(partialBody.newAlertsCount).toBe(1);
      expect(partialBody.newAlerts[0].tokenSymbol).toBe("OBSCURE");
      expect(partialBody.newAlerts[0].amountUsd).toBeNull();
      expect(partialBody.errors).toHaveLength(1);
      expect(partialBody.errors[0].chain).toBe("solana");

      // Syncing ONLY the failing Solana wallet must fail loud with HTTP 502
      const solFailRes = await watchSyncPost(
        new NextRequest("http://localhost:3000/api/watch/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ address: SOL_WALLET }),
        })
      );
      expect(solFailRes.status).toBe(502);
      const solFailBody = await solFailRes.json();
      expect(solFailBody.ok).toBe(false);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("fails loud with HTTP 503 when RPC env keys are missing", async () => {
    await walletsPost(
      new NextRequest("http://localhost:3000/api/wallets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: ETH_WALLET_A, chain: "ethereum", label: "Eth Only" }),
      })
    );

    const res = await watchSyncPost(
      new NextRequest("http://localhost:3000/api/watch/sync", { method: "POST" })
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(String(body.error)).toContain("not configured");
  });
});

describe("/api/network/stats live telemetry & 30s cache", () => {
  it("fetches ETH gas/block & SOL TPS, caches for 30s, and fails loud (503) when unavailable", async () => {
    process.env.ETH_RPC_URL = "https://eth-mainnet.example.com";
    process.env.SOLANA_RPC_URL = "https://sol-mainnet.example.com";

    const originalFetch = globalThis.fetch;
    const mockFetch = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (url.includes("eth-mainnet")) {
        if (body.method === "eth_gasPrice") {
          return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x3b9aca00" }), { status: 200 }); // 1 Gwei
        }
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: 2, result: "0x1400000" }), { status: 200 }); // 20,971,520
      }
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: [{ slot: 310000000, numTransactions: 180000, samplePeriodSecs: 60 }],
        }),
        { status: 200 }
      );
    });
    globalThis.fetch = mockFetch;

    try {
      const res1 = await networkStatsGet(new NextRequest("http://localhost:3000/api/network/stats"));
      expect(res1.status).toBe(200);
      const b1 = await res1.json();
      expect(b1.ethereum.status).toBe("online");
      expect(b1.ethereum.gasGwei).toBe(1);
      expect(b1.ethereum.blockNumber).toBe(20971520);
      expect(b1.solana.status).toBe("online");
      expect(b1.solana.tps).toBe(3000);
      expect(mockFetch).toHaveBeenCalledTimes(3);

      // Cached second call uses 30s TTL cache
      const res2 = await networkStatsGet(new NextRequest("http://localhost:3000/api/network/stats"));
      const b2 = await res2.json();
      expect(b2.cached).toBe(true);
      expect(mockFetch).toHaveBeenCalledTimes(3);

      // Missing RPC keys fails loud (503)
      delete process.env.ETH_RPC_URL;
      delete process.env.SOLANA_RPC_URL;
      getResilienceCache().clear();
      const resFail = await networkStatsGet(new NextRequest("http://localhost:3000/api/network/stats"));
      expect(resFail.status).toBe(503);
      const bFail = await resFail.json();
      expect(bFail.ok).toBe(false);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
