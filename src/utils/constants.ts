import { TimeFrame } from "@/types";

export const PAGE_SIZE = 10;

export const TIME_FRAME_OPTIONS: { key: TimeFrame; label: string; seconds: number | null }[] = [
  { key: "24h", label: "24 Hours", seconds: 86_400 },
  { key: "7d", label: "7 Days", seconds: 604_800 },
  { key: "30d", label: "30 Days", seconds: 2_592_000 },
  { key: "all", label: "All Recent", seconds: null },
];

export const SAMPLE_WALLETS_SOL = [
  { label: "Top Memecoin Scalper", address: "DfXygSm4jCyNCybVYYK6DwvWqjKee8pbDmJGcLWNDXjh" },
  { label: "Solana Whale Trader", address: "HN7cABqLq46Es1jh92dQQisAq662SmxELLLsHHe4YWrH" },
  { label: "DEX Arbitrage Bot", address: "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM" },
];

export const SAMPLE_WALLETS_ETH = [
  { label: "Uniswap V3 Router", address: "0xE592427A0AEce92De3Edee1F18E0157C05861564" },
  { label: "Vitalik Buterin", address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045" },
  { label: "Binance 14 Hot Wallet", address: "0x28C6c06298d514Db089934071355E5743bf21d60" },
  { label: "Wintermute Trading", address: "0x00000000ae347930bd1e7b0f35588b92280f9e75" },
];
