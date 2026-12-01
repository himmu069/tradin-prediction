/**
 * Unified Route Manifest & Path Constants
 * Connects all three integrated modules:
 * - Module A: Testing & Error Handling (Whalepath Reliability Terminal)
 * - Module B: Wallet Performance Profiler (ChainScope Solana & Ethereum)
 * - Module C: Whale Radar & Watchlist (WalletWatch Pro Alert Engine)
 */

export const APP_ROUTES = {
  HOME: '/',
  PROFILER: '/profiler',
  SOLANA: '/solana',
  ETHEREUM: '/ethereum',
  WHALE_RADAR: '/whale-radar',
  WALLETWATCH: '/walletwatch',
  TESTING_LAB: '/testing-lab',
  DIAGNOSTICS: '/diagnostics',
  CONTRACT_SCREENER: '/contract-screener',
  API: {
    WALLET_SOL: (address: string) => `/api/wallet/${address}`,
    WALLET_ETH: (address: string) => `/api/wallet/ethereum/${address}`,
    DIAGNOSTICS: '/api/diagnostics',
    RATE_LIMIT: '/api/ratelimit',
    SANITIZER: '/api/sanitizer',
    VOLATILITY: '/api/volatility',
    WALLETS: '/api/wallets',
    TRANSFERS: '/api/transfers',
    SCREENER_ANALYZE: '/api/screener/analyze',
    SCREENER_HISTORY: '/api/screener/history',
    EXPORT: (format: 'csv' | 'json', type: 'signals' | 'entities') =>
      `/api/export?format=${format}&type=${type}`,
  },
} as const;

export type AppRoute = typeof APP_ROUTES[keyof typeof APP_ROUTES];

