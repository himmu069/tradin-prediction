"use client";

import React, { useState } from "react";
import { X, Play, Zap, ShieldAlert, AlertTriangle, RefreshCw, CheckCircle2 } from "lucide-react";
import { useChainScope } from "@/utils/store";
import { playChime } from "@/utils/audio";

export function SimulationModal(): React.JSX.Element | null {
  const { simModalOpen, setSimModalOpen, chimeEnabled } = useChainScope();
  const [runningSim, setRunningSim] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!simModalOpen) return null;

  const triggerScenario = async (scenario: string, name: string) => {
    setRunningSim(scenario);
    setSuccessMsg(null);

    if (chimeEnabled) {
      playChime(1046.5, 0.2); // C6 notification chime
    }

    try {
      // Broadcast or call API
      await fetch('/api/volatility', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario }),
      }).catch(() => {});

      setTimeout(() => {
        setRunningSim(null);
        setSuccessMsg(`Simulated "${name}" broadcasted across all modules!`);
        setTimeout(() => setSuccessMsg(null), 3000);
      }, 700);
    } catch {
      setRunningSim(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="bg-[#0F172A] border border-slate-700/80 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-purple-600/20 text-purple-400 border border-purple-500/30 flex items-center justify-center font-bold">
              <Play className="w-4 h-4 fill-current" />
            </div>
            <div>
              <h3 className="font-bold text-base text-white">Live Platform Simulation Engine</h3>
              <p className="text-xs text-slate-400">Trigger real-time cross-module telemetry &amp; events</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSimModalOpen(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Success Alert */}
        {successMsg && (
          <div className="mt-4 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs flex items-center space-x-2 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Scenarios Grid */}
        <div className="mt-4 space-y-2.5">
          {/* Scenario 1: Mega Whale Alert */}
          <button
            type="button"
            disabled={runningSim !== null}
            onClick={() => triggerScenario("mega_whale", "Mega Whale Transfer")}
            className="w-full p-3.5 rounded-xl bg-slate-900/80 hover:bg-slate-800/80 border border-slate-800 hover:border-amber-500/40 text-left transition-all flex items-center justify-between group cursor-pointer"
          >
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center justify-center">
                <Zap className="w-4 h-4" />
              </div>
              <div>
                <div className="font-semibold text-xs text-white group-hover:text-amber-300 transition-colors">
                  Mega Whale Transfer ($2.5M USDT)
                </div>
                <div className="text-[11px] text-slate-400">Fires audio chime, updates radar tape &amp; watchlist log</div>
              </div>
            </div>
            {runningSim === "mega_whale" ? (
              <RefreshCw className="w-4 h-4 text-amber-400 animate-spin" />
            ) : (
              <span className="text-xs text-slate-400 group-hover:text-white">Trigger &rarr;</span>
            )}
          </button>

          {/* Scenario 2: Flash Crash Volatility */}
          <button
            type="button"
            disabled={runningSim !== null}
            onClick={() => triggerScenario("flash_crash", "Flash Crash & Circuit Breaker")}
            className="w-full p-3.5 rounded-xl bg-slate-900/80 hover:bg-slate-800/80 border border-slate-800 hover:border-rose-500/40 text-left transition-all flex items-center justify-between group cursor-pointer"
          >
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/20 flex items-center justify-center">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <div className="font-semibold text-xs text-white group-hover:text-rose-300 transition-colors">
                  Flash Crash &amp; Circuit Breaker
                </div>
                <div className="text-[11px] text-slate-400">Trips half-open circuit breaker, backoff timeline &amp; stale cache</div>
              </div>
            </div>
            {runningSim === "flash_crash" ? (
              <RefreshCw className="w-4 h-4 text-rose-400 animate-spin" />
            ) : (
              <span className="text-xs text-slate-400 group-hover:text-white">Trigger &rarr;</span>
            )}
          </button>

          {/* Scenario 3: Zero-Trust EVM Sanitizer Quarantine */}
          <button
            type="button"
            disabled={runningSim !== null}
            onClick={() => triggerScenario("malicious_block", "Toxic Block Quarantine")}
            className="w-full p-3.5 rounded-xl bg-slate-900/80 hover:bg-slate-800/80 border border-slate-800 hover:border-purple-500/40 text-left transition-all flex items-center justify-between group cursor-pointer"
          >
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20 flex items-center justify-center">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div>
                <div className="font-semibold text-xs text-white group-hover:text-purple-300 transition-colors">
                  Toxic Block Quarantine &amp; Sanitizer Test
                </div>
                <div className="text-[11px] text-slate-400">Pushes bad header block, verifies quarantine log &amp; GoPlus alert</div>
              </div>
            </div>
            {runningSim === "malicious_block" ? (
              <RefreshCw className="w-4 h-4 text-purple-400 animate-spin" />
            ) : (
              <span className="text-xs text-slate-400 group-hover:text-white">Trigger &rarr;</span>
            )}
          </button>
        </div>

        {/* Footer */}
        <div className="mt-5 pt-3 border-t border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={() => setSimModalOpen(false)}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold cursor-pointer transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export default SimulationModal;

