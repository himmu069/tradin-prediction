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
      playChime(1046.5, 0.2);
    }

    try {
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
    <div className="fixed inset-0 z-50 bg-[#101912]/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-[#ffffff] border border-[#b2c8cd] rounded-2xl max-w-lg w-full p-6 shadow-xl relative text-[#101912]">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[#b2c8cd]">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30 flex items-center justify-center font-bold">
              <Play className="w-4 h-4 fill-current" />
            </div>
            <div>
              <h3 className="font-bold text-base text-[#101912]">Live Platform Simulation Engine</h3>
              <p className="text-xs text-[#8aa2b2]">Trigger real-time cross-module telemetry &amp; events</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSimModalOpen(false)}
            className="p-1.5 rounded-lg text-[#8aa2b2] hover:text-[#101912] hover:bg-[#b2c8cd]/20 cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Success Alert */}
        {successMsg && (
          <div className="mt-4 p-3 rounded-xl bg-[#6b9e75]/15 border border-[#6b9e75]/30 text-[#6b9e75] text-xs flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#6b9e75]" />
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
            className="w-full p-3.5 rounded-xl bg-[#f6f9f6] hover:bg-[#b2c8cd]/20 border border-[#b2c8cd] hover:border-[#6b9e75] text-left transition-all flex items-center justify-between group cursor-pointer"
          >
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-lg bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30 flex items-center justify-center">
                <Zap className="w-4 h-4" />
              </div>
              <div>
                <div className="font-semibold text-xs text-[#101912] group-hover:text-[#6b9e75] transition-colors">
                  Mega Whale Transfer ($2.5M USDT)
                </div>
                <div className="text-[11px] text-[#8aa2b2]">Fires audio chime, updates radar tape &amp; watchlist log</div>
              </div>
            </div>
            {runningSim === "mega_whale" ? (
              <RefreshCw className="w-4 h-4 text-[#6b9e75] animate-spin" />
            ) : (
              <span className="text-xs text-[#8aa2b2] group-hover:text-[#101912]">&rarr;</span>
            )}
          </button>

          {/* Scenario 2: Flash Crash Volatility */}
          <button
            type="button"
            disabled={runningSim !== null}
            onClick={() => triggerScenario("flash_crash", "Flash Crash & Circuit Breaker")}
            className="w-full p-3.5 rounded-xl bg-[#f6f9f6] hover:bg-[#b2c8cd]/20 border border-[#b2c8cd] hover:border-[#6b9e75] text-left transition-all flex items-center justify-between group cursor-pointer"
          >
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-lg bg-[#8aa2b2]/20 text-[#8aa2b2] border border-[#8aa2b2]/40 flex items-center justify-center">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <div className="font-semibold text-xs text-[#101912] group-hover:text-[#6b9e75] transition-colors">
                  Flash Crash &amp; Circuit Breaker
                </div>
                <div className="text-[11px] text-[#8aa2b2]">Trips circuit breaker, backoff timeline &amp; stale cache</div>
              </div>
            </div>
            {runningSim === "flash_crash" ? (
              <RefreshCw className="w-4 h-4 text-[#8aa2b2] animate-spin" />
            ) : (
              <span className="text-xs text-[#8aa2b2] group-hover:text-[#101912]">&rarr;</span>
            )}
          </button>

          {/* Scenario 3: Zero-Trust EVM Sanitizer Quarantine */}
          <button
            type="button"
            disabled={runningSim !== null}
            onClick={() => triggerScenario("malicious_block", "Toxic Block Quarantine")}
            className="w-full p-3.5 rounded-xl bg-[#f6f9f6] hover:bg-[#b2c8cd]/20 border border-[#b2c8cd] hover:border-[#6b9e75] text-left transition-all flex items-center justify-between group cursor-pointer"
          >
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-lg bg-[#6b9e75]/15 text-[#6b9e75] border border-[#6b9e75]/30 flex items-center justify-center">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div>
                <div className="font-semibold text-xs text-[#101912] group-hover:text-[#6b9e75] transition-colors">
                  Toxic Block Quarantine &amp; Sanitizer Test
                </div>
                <div className="text-[11px] text-[#8aa2b2]">Pushes bad header block, verifies quarantine log</div>
              </div>
            </div>
            {runningSim === "malicious_block" ? (
              <RefreshCw className="w-4 h-4 text-[#6b9e75] animate-spin" />
            ) : (
              <span className="text-xs text-[#8aa2b2] group-hover:text-[#101912]">&rarr;</span>
            )}
          </button>
        </div>

        {/* Footer */}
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
