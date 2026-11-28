import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fetchWithResilience, UpstreamError } from "@/lib/resilience";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

const NETWORK_STATS_TTL_MS = 30_000;

const HexRpcResponseSchema = z.object({
  jsonrpc: z.string().optional(),
  id: z.number().optional(),
  result: z.string().optional(),
  error: z
    .object({
      code: z.number().optional(),
      message: z.string().optional(),
    })
    .optional(),
});

const SolPerfSampleSchema = z.object({
  slot: z.number().optional(),
  numTransactions: z.number(),
  samplePeriodSecs: z.number(),
});

const SolPerfRpcResponseSchema = z.object({
  jsonrpc: z.string().optional(),
  id: z.number().optional(),
  result: z.array(SolPerfSampleSchema).optional(),
  error: z
    .object({
      code: z.number().optional(),
      message: z.string().optional(),
    })
    .optional(),
});

export interface EthNetworkStat {
  status: "online" | "unavailable" | "unconfigured";
  gasGwei: number | null;
  blockNumber: number | null;
  latencyMs: number | null;
  cached: boolean;
  error?: string;
}

export interface SolNetworkStat {
  status: "online" | "unavailable" | "unconfigured";
  tps: number | null;
  slot: number | null;
  latencyMs: number | null;
  cached: boolean;
  error?: string;
}

function resolveEthRpcUrl(): string | null {
  const explicit = process.env.ETH_RPC_URL?.trim();
  if (explicit && !explicit.includes("your_copied_key_here")) return explicit;
  const apiKey = process.env.ALCHEMY_API_KEY?.trim();
  if (apiKey && apiKey !== "your_copied_key_here") {
    return `https://eth-mainnet.g.alchemy.com/v2/${apiKey}`;
  }
  return null;
}

function resolveSolRpcUrl(): string | null {
  const explicit = process.env.SOLANA_RPC_URL?.trim();
  if (explicit && !explicit.includes("your_copied_key_here")) return explicit;
  const apiKey = process.env.ALCHEMY_API_KEY?.trim();
  if (apiKey && apiKey !== "your_copied_key_here") {
    return `https://solana-mainnet.g.alchemy.com/v2/${apiKey}`;
  }
  return null;
}

async function fetchEthStats(
  bypassCache: boolean
): Promise<EthNetworkStat> {
  const rpcUrl = resolveEthRpcUrl();
  if (!rpcUrl) {
    return {
      status: "unconfigured",
      gasGwei: null,
      blockNumber: null,
      latencyMs: null,
      cached: false,
      error: "ETH_RPC_URL or ALCHEMY_API_KEY not configured",
    };
  }

  try {
    const [gasRes, blockRes] = await Promise.all([
      fetchWithResilience({
        provider: "alchemy-eth",
        url: rpcUrl,
        cacheKey: "network:eth:gasPrice",
        ttlMs: NETWORK_STATS_TTL_MS,
        bypassCache,
        timeoutMs: 4500,
        maxRetries: 1,
        schema: HexRpcResponseSchema,
        fetchInit: {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "eth_gasPrice",
            params: [],
          }),
        },
      }),
      fetchWithResilience({
        provider: "alchemy-eth",
        url: rpcUrl,
        cacheKey: "network:eth:blockNumber",
        ttlMs: NETWORK_STATS_TTL_MS,
        bypassCache,
        timeoutMs: 4500,
        maxRetries: 1,
        schema: HexRpcResponseSchema,
        fetchInit: {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 2,
            method: "eth_blockNumber",
            params: [],
          }),
        },
      }),
    ]);

    if (gasRes.data.error || blockRes.data.error) {
      throw new Error(
        gasRes.data.error?.message ??
          blockRes.data.error?.message ??
          "Ethereum RPC returned error"
      );
    }

    const gasHex = gasRes.data.result;
    const blockHex = blockRes.data.result;
    if (!gasHex || !blockHex) {
      throw new Error("Missing result in Ethereum RPC response");
    }

    const gasWei = BigInt(gasHex);
    const gasGwei = Number((Number(gasWei) / 1e9).toFixed(2));
    const blockNumber = Number(BigInt(blockHex));

    if (!Number.isFinite(gasGwei) || !Number.isFinite(blockNumber)) {
      throw new Error("Invalid numeric hex values in Ethereum RPC response");
    }

    return {
      status: "online",
      gasGwei,
      blockNumber,
      latencyMs: Math.max(gasRes.latencyMs, blockRes.latencyMs),
      cached: gasRes.cached && blockRes.cached,
    };
  } catch (err) {
    return {
      status: "unavailable",
      gasGwei: null,
      blockNumber: null,
      latencyMs: null,
      cached: false,
      error:
        err instanceof UpstreamError || err instanceof Error
          ? err.message
          : "Ethereum telemetry unavailable",
    };
  }
}

async function fetchSolStats(
  bypassCache: boolean
): Promise<SolNetworkStat> {
  const rpcUrl = resolveSolRpcUrl();
  if (!rpcUrl) {
    return {
      status: "unconfigured",
      tps: null,
      slot: null,
      latencyMs: null,
      cached: false,
      error: "SOLANA_RPC_URL or ALCHEMY_API_KEY not configured",
    };
  }

  try {
    const res = await fetchWithResilience({
      provider: "alchemy-sol",
      url: rpcUrl,
      cacheKey: "network:sol:tps",
      ttlMs: NETWORK_STATS_TTL_MS,
      bypassCache,
      timeoutMs: 4500,
      maxRetries: 1,
      schema: SolPerfRpcResponseSchema,
      fetchInit: {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getRecentPerformanceSamples",
          params: [1],
        }),
      },
    });

    if (res.data.error) {
      throw new Error(res.data.error.message ?? "Solana RPC returned error");
    }

    const sample = res.data.result?.[0];
    if (!sample || sample.samplePeriodSecs <= 0) {
      throw new Error("No valid Solana performance sample returned");
    }

    const tps = Math.round(sample.numTransactions / sample.samplePeriodSecs);
    return {
      status: "online",
      tps: Number.isFinite(tps) ? tps : null,
      slot: sample.slot ?? null,
      latencyMs: res.latencyMs,
      cached: res.cached,
    };
  } catch (err) {
    return {
      status: "unavailable",
      tps: null,
      slot: null,
      latencyMs: null,
      cached: false,
      error:
        err instanceof UpstreamError || err instanceof Error
          ? err.message
          : "Solana telemetry unavailable",
    };
  }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(req.url);
  const bypassCache =
    searchParams.get("refresh") === "1" || searchParams.get("refresh") === "true";

  const [ethereum, solana] = await Promise.all([
    fetchEthStats(bypassCache),
    fetchSolStats(bypassCache),
  ]);

  const anyOnline = ethereum.status === "online" || solana.status === "online";
  const payload = {
    ok: anyOnline,
    ethereum,
    solana,
    cached: ethereum.cached || solana.cached,
    ttlSeconds: 30,
    timestamp: new Date().toISOString(),
    ...(anyOnline
      ? {}
      : {
          error:
            "Upstream Solana & Ethereum network telemetry is unavailable or unconfigured.",
        }),
  };

  return NextResponse.json(payload, {
    status: anyOnline ? 200 : 503,
    headers: NO_STORE_HEADERS,
  });
}
