"use client";

import React, { useState } from "react";
import { X, RefreshCw, CheckCircle2, AlertTriangle, Activity, Radio } from "lucide-react";
import { useChainScope } from "@/utils/store";
import { playChime } from "@/utils/audio";

export function SimulationModal(): React.JSX.Element | null {
  const { simModalOpen, setSimModalOpen, chimeEnabled } = useChainScope();
  const [runningTask, setRunningTask] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!simModalOpen) return null;

  const runWatchlistSync = async () => {
    setRunningTask("sync");
    setStatusMsg(null);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/watch/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
        cache: "no-store",
      });
      const json = (await res.json().catch(() => null)) as
        | {
            ok?: boolean;
            walletsSynced?: number;
            newAlertsCount?: number;
            syncedAt?: string;
            error?: string;
          }
        | null;

      if (!res.ok || !json?.ok) {
        throw new Error(json?.error ?? `Watchlist sync failed with HTTP ${res.status}`);
      }

      if (chimeEnabled && (json.newAlertsCount ?? 0) > 0) {
        playChime(1046.5, 0.2);
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("chainscope:watchlist-refresh"));
      }

      setStatusMsg(
        `Synced ${json.walletsSynced ?? 0} watched wallet(s); detected ${json.newAlertsCount ?? 0} new alert(s).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "On-chain sync failed");
    } finally {
      setRunningTask(null);
    }
  };

  const runFreshProbes = async () => {
    setRunningTask("diagnostics");
    setStatusMsg(null);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/diagnostics?refresh=1", { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as
        | {
            healthSummary?: { passedChecks?: number; totalChecks?: number; status?: string };
            error?: string;
            message?: string;
          }
        | null;

      if (!res.ok || !json) {
        throw new Error(json?.message ?? json?.error ?? `Diagnostics HTTP ${res.status}`);
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("chainscope:diagnostics-refresh"));
      }

      const summary = json.healthSummary;
      setStatusMsg(
        `Live probes complete: ${summary?.passedChecks ?? 0}/${summary?.totalChecks ?? 0} checks passing (${summary?.status ?? "UNKNOWN"}).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Upstream probe refresh failed");
    } finally {
      setRunningTask(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#101912]/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-[#ffffff] border border-[#b2c8cd] rounded-2xl max-w-lg w-full p-6 shadow-xl relative text-[#101912]">
        <div className="flex items-center justify-between pb-4 border-b border-[#b2c8cd]">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30 flex items-center justify-center font-bold">
              <RefreshCw className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-base text-[#101912]">Live On-Chain Sync &amp; Diagnostics</h3>
              <p className="text-xs text-[#8aa2b2]">Trigger real RPC polling and SQLite persistence checks</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSimModalOpen(false)}
            className="p-1.5 rounded-lg text-[#8aa2b2] hover:text-[#101912] hover:bg-[#b2c8cd]/20 cursor-pointer transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {statusMsg && (
          <div className="mt-4 p-3 rounded-xl bg-[#6b9e75]/15 border border-[#6b9e75]/30 text-[#6b9e75] text-xs flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#6b9e75]" />
            <span>{statusMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div role="alert" className="mt-4 p-3 rounded-xl bg-[#fee2e2] border border-[#ef4444] text-[#991b1b] text-xs flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="mt-4 space-y-2.5">
          <button
            type="button"
            disabled={runningTask !== null}
            onClick={runWatchlistSync}
            className="w-full p-3.5 rounded-xl bg-[#f6f9f6] hover:bg-[#b2c8cd]/20 border border-[#b2c8cd] hover:border-[#6b9e75] text-left transition-all flex items-center justify-between group cursor-pointer disabled:opacity-60"
          >
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-lg bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30 flex items-center justify-center">
                <Radio className="w-4 h-4" />
              </div>
              <div>
                <div className="font-semibold text-xs text-[#101912] group-hover:text-[#6b9e75] transition-colors">
                  Sync Watched Wallets On-Chain (POST /api/watch/sync)
                </div>
                <div className="text-[11px] text-[#8aa2b2]">
                  Fetches real Ethereum &amp; Solana activity via Alchemy RPC into SQLite alert_events
                </div>
              </div>
            </div>
            {runningTask === "sync" ? (
              <RefreshCw className="w-4 h-4 text-[#6b9e75] animate-spin" />
            ) : (
              <span className="text-xs text-[#8aa2b2] group-hover:text-[#101912]">&rarr;</span>
            )}
          </button>

          <button
            type="button"
            disabled={runningTask !== null}
            onClick={runFreshProbes}
            className="w-full p-3.5 rounded-xl bg-[#f6f9f6] hover:bg-[#b2c8cd]/20 border border-[#b2c8cd] hover:border-[#6b9e75] text-left transition-all flex items-center justify-between group cursor-pointer disabled:opacity-60"
          >
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-lg bg-[#8aa2b2]/20 text-[#101912] border border-[#b2c8cd] flex items-center justify-center">
                <Activity className="w-4 h-4" />
              </div>
              <div>
                <div className="font-semibold text-xs text-[#101912] group-hover:text-[#6b9e75] transition-colors">
                  Refresh Upstream Provider Probes (?refresh=1)
                </div>
                <div className="text-[11px] text-[#8aa2b2]">
                  Re-probes Alchemy ETH, Alchemy SOL, Binance, GoPlus, and DexScreener
                </div>
              </div>
            </div>
            {runningTask === "diagnostics" ? (
              <RefreshCw className="w-4 h-4 text-[#6b9e75] animate-spin" />
            ) : (
              <span className="text-xs text-[#8aa2b2] group-hover:text-[#101912]">&rarr;</span>
            )}
          </button>
        </div>

        <div className="mt-5 pt-3 border-t border-[#b2c8cd] flex justify-end">
          <button
            type="button"
            onClick={() => setSimModalOpen(false)}
            className="px-4 py-2 rounded-xl bg-[#f6f9f6] hover:bg-[#b2c8cd]/20 border border-[#b2c8cd] text-[#101912] text-xs font-semibold cursor-pointer transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export default SimulationModal;
