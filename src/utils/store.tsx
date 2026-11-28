"use client";

import React, { createContext, useContext, useState, useCallback } from "react";
import { ActiveModuleType, ChainType } from "@/types";

interface ChainScopeContextType {
  activeModule: ActiveModuleType;
  setActiveModule: (module: ActiveModuleType) => void;
  activeChain: ChainType;
  setActiveChain: (chain: ChainType) => void;
  isSidebarOpen: boolean;
  setIsSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  chimeEnabled: boolean;
  setChimeEnabled: (enabled: boolean) => void;
  toggleChime: () => void;
  simModalOpen: boolean;
  setSimModalOpen: (open: boolean) => void;
  unreadSignalsCount: number;
  setUnreadSignalsCount: (count: number) => void;
  selectedWalletAddress: string | null;
  setSelectedWalletAddress: (address: string | null) => void;
  autoAnalyze: boolean;
  setAutoAnalyze: (auto: boolean) => void;
}

const ChainScopeContext = createContext<ChainScopeContextType | undefined>(undefined);

export function ChainScopeProvider({ children }: { children: React.ReactNode }) {
  const [activeModule, setActiveModule] = useState<ActiveModuleType>("whale-radar");
  const [activeChain, setActiveChain] = useState<ChainType>("solana");
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(false);
  const [chimeEnabled, setChimeEnabled] = useState<boolean>(true);
  const [simModalOpen, setSimModalOpen] = useState<boolean>(false);
  const [unreadSignalsCount, setUnreadSignalsCount] = useState<number>(0);
  const [selectedWalletAddress, setSelectedWalletAddress] = useState<string | null>(null);
  const [autoAnalyze, setAutoAnalyze] = useState<boolean>(false);

  const toggleSidebar = useCallback(() => setIsSidebarOpen((prev) => !prev), []);
  const toggleChime = useCallback(() => setChimeEnabled((prev) => !prev), []);

  return (
    <ChainScopeContext.Provider
      value={{
        activeModule,
        setActiveModule,
        activeChain,
        setActiveChain,
        isSidebarOpen,
        setIsSidebarOpen,
        toggleSidebar,
        chimeEnabled,
        setChimeEnabled,
        toggleChime,
        simModalOpen,
        setSimModalOpen,
        unreadSignalsCount,
        setUnreadSignalsCount,
        selectedWalletAddress,
        setSelectedWalletAddress,
        autoAnalyze,
        setAutoAnalyze,
      }}
    >
      {children}
    </ChainScopeContext.Provider>
  );
}

export function useChainScope(): ChainScopeContextType {
  const context = useContext(ChainScopeContext);
  if (!context) {
    throw new Error("useChainScope must be used within a ChainScopeProvider");
  }
  return context;
}

