# SD Studio — Sprint Log and Decisions

## Sprint S0 — Foundation
**Date:** May 18, 2026
**Status:** Complete

### Deliverables
- [x] Project scaffold (folder structure + placeholder files)
- [x] Benchmark register (all 9 tests, all skipped, expected values filled in)
- [x] Capability register v0.1
- [x] Supabase migration SQL (001_sd_studio_tables.sql) — ready to run against Supabase
- [x] package.json with all dependencies
- [x] .env.example
- [x] AGENTS.md
- [x] ADR-001 (equation parser decision)
- [x] docs/performance-envelope.md (benchmark table, current results: pending)
- [x] npm install succeeds
- [x] npm run dev starts without errors
- [x] npm run bench exits (all skipped — that is correct at S0)

### Exit gate
S0 is complete when ALL checklist items above are ticked.
S1 (Engine Core) does not begin until S0 exit gate is passed.

### Decisions made this sprint
1. **Pinned dependency versions** — Used `@vitejs/plugin-react@^4.3.0` and `vitest@^2.0.0` to maintain compatibility with Vite 5. `latest` tags caused peer dependency conflicts.
2. **Vitest config as separate file** — Created `vitest.config.js` extending the Vite config with `globals: true` for test convenience.
3. **Minimal App.jsx** — Uses `React.createElement` instead of JSX to avoid needing a full JSX transform at S0 stage. Will be replaced with proper JSX in S2.
