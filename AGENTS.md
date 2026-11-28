# ChainScope OS — Workspace Agent Rules

## 1. Zero Fake Data / Fail-Loud Policy
- **NEVER** write silent mock fallbacks inside `catch` blocks or error paths (e.g., no `generateFallbackSolanaProfile`, no seeded deterministic fake transaction loops, no `Math.sin` synthetic candles, no `Math.random()` block hashes or durations).
- On upstream API or RPC failure, return explicit **HTTP `502` / `503` / `429`** JSON error responses and render a visible error state with a **Retry** button in the UI.
- **NEVER** hardcode fake infrastructure or telemetry status (e.g., `"Redis ONLINE"`, `"Postgres ONLINE"`, `"4s Polling"`, static ETH gas/SOL TPS/block height, or fake test coverage percentages). Only report real observed state.

## 2. Architecture Boundaries
- **Active Codebase:** Strictly `src/` (Next.js App Router + TypeScript).
- **Quarantine Legacy Code:** **NEVER** import from `_extracted/`.
- **Supported Chains:** **Solana Mainnet** and **Ethereum Mainnet** only.
- **Persistence:** Use Node's built-in `node:sqlite` (`DatabaseSync`) stored at `./data/chainscope.db`.
- **Secrets Hygiene:** **NEVER** hardcode or commit API keys or `.env*` secrets; configure secrets exclusively via `.env.local` (ignored by Git).

## 3. Execution Discipline
- Output a concise **Implementation Plan** before editing code.
- After every coding task, run `npm run build` and `npm test` and report the exact terminal output.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
