# SD Studio — Sprint Log and Decisions

## Product v1.0 Status

- **Sprints completed:** S0–S7 (full implementation)
- **Engine benchmarks:** All 9 passing (BM-1 through BM-9)
- **Professional Readiness Gate:** PASS (R1–R5 all satisfied)
- **Test suite:** 110 tests, 0 failures
- **Build:** Production bundle builds successfully
- **Reference models:** 5 canonical models — SIR, Bass, Predator-Prey, Inventory, Workforce
- **Known limitations (v1.1 roadmap):**
  - Native .docx export (Vite/docx bundling incompatibility — HTML+print used instead)
  - Animated execution streaming (step-by-step progress UI deferred)
  - Full S4 scenario comparison and sensitivity UI deferred
  - WCAG 2.1 AA accessibility audit deferred

---

## Sprint S0 — Foundation
**Date:** May 2026 | **Status:** ✅ Complete

### Deliverables
- [x] Project scaffold (all directories, placeholder files)
- [x] Benchmark register (9 tests, all skipped)
- [x] Capability register v0.1
- [x] Supabase migration SQL (001_sd_studio_tables.sql)
- [x] package.json with all dependencies
- [x] .env.example, .gitignore
- [x] ADR-001 (equation parser decision)
- [x] docs/performance-envelope.md (benchmark table, pending)
- [x] npm install succeeds
- [x] npm run bench exits (9 skipped — correct at S0)

### Decisions
1. Separate vitest.config.js from vite.config.js for test environment control.
2. Placeholder engine stubs with throw to fail fast if called before S1.

---

## Sprint S1 — Engine Core
**Date:** May 2026 | **Status:** ✅ Complete

### Deliverables
- [x] src/engine/equations.js — Recursive-descent parser (parseEquation, evaluateEquation)
- [x] src/engine/distributions.js — mulberry32 PRNG, sampleNormal, sampleUniform
- [x] src/engine/delays.js — DELAY1, DELAY3, SMOOTH, DELAY_FIXED
- [x] src/engine/integrator.js — Euler and RK4, topologicalSort
- [x] src/engine/validator.js — 6 errors, 4 warnings
- [x] src/engine/index.js — buildModel() public interface
- [x] All 9 benchmarks unskipped and passing
- [x] Zero uses of Math.random() in src/engine/ (verified by automated test)
- [x] ADR-002 (RK4+delay Euler interaction)

### Decisions
1. Delays initialized at 0 in the integrator (not at initial input) — shows step-response dynamics from t=0. Users wanting pre-equilibrated delays use warmup periods.
2. Delays always use Euler steps even when stocks use RK4 (ADR-002).
3. NORMAL/UNIFORM stochastic functions inline in equations.js to avoid circular imports.

---

## Sprint S2 — Forms Editor and Execute
**Date:** May 2026 | **Status:** ✅ Complete

### Deliverables
- [x] src/db/models.js — Full Supabase CRUD for sd_models, sd_runs, sd_scenarios
- [x] src/ui/App.jsx — Auth + routing (library/model/shared views)
- [x] src/ui/auth/AuthPanel.jsx — Email/password sign-in and sign-up
- [x] src/ui/library/ModelLibrary.jsx — Model grid with create/delete
- [x] src/ui/editors/FormsEditor.jsx — 7 tabs: Stocks, Flows, Auxiliaries, Constants, Table Functions, Goals, Experiment
- [x] src/ui/shared/EquationEditor.jsx — Real-time parse validation (300ms debounce)
- [x] src/ui/shared/ValidationPanel.jsx — Full and compact modes
- [x] src/ui/execute/ExecutePanel.jsx — Run button, Web Worker, Recharts chart
- [x] src/ui/execute/HistoryPanel.jsx — Run history, view results, Reproduce Run
- [x] src/engine/worker.js — Web Worker entry point
- [x] Run record written to sd_runs with model_snapshot (deep clone)
- [x] model_snapshot immutability confirmed by trigger

### Decisions
1. model_snapshot uses JSON.parse(JSON.stringify(model)) deep clone before worker is started.
2. Reproduce Run uses buildModel() directly in the UI thread (Tier 1 only) for simplicity.

---

## Sprint S3 — Visual Designer
**Date:** May 2026 | **Status:** ✅ Complete

### Deliverables
- [x] 5 custom @xyflow/react node types (Stock, Flow, Auxiliary, Constant, TableFunction)
- [x] src/ui/visual-designer/VisualDesigner.jsx — canvas with node CRUD, drag, loop overlay
- [x] src/ui/visual-designer/InspectorPanel.jsx — node property editor
- [x] src/ui/visual-designer/edges/CausalLinkEdge.jsx — polarity badge (+/−)
- [x] src/engine/loops.js — detectLoops() R/B classification
- [x] src/ui/shared/useModelHistory.js — undo/redo (50 entries, Ctrl+Z/Y)
- [x] ModelDetail updated: Forms/Visual/AI mode toggle, undo/redo buttons
- [x] Round-trip parity: both editors share same model_json

---

## Sprint S5 — AI Features
**Date:** May 2026 | **Status:** ✅ Complete

### Deliverables
- [x] src/llm/prompts.js — 7 prompt builders + buildAIDesignerPrompt + parseReportRecommendations
- [x] src/llm/apiClient.js — callLLM() via Supabase Edge Function proxy
- [x] src/ui/ai-designer/AIDesigner.jsx — Chat + diff preview
- [x] src/ui/execute/AIInsightsPanel.jsx — 5 tabs (Narrative, Loops, Sensitivity, Compare, Ask)
- [x] supabase/functions/llm-proxy/ — Edge Function scaffold
- [x] narrative_text and model_description_text stored in run record after completion

---

## Sprint S6 — Report Export
**Date:** May 2026 | **Status:** ✅ Complete (HTML+print workflow)

### Deliverables
- [x] src/reports/reportGenerator.js — 7-section HTML report with graceful LLM fallback
- [x] src/ui/visual-designer/canvasExport.js — html2canvas model diagram capture
- [x] src/ui/shared/SharedRunView.jsx — public run view with download button
- [x] App.jsx routing for /shared/run/[runId]

### Key Decision
HTML report instead of .docx — docx library has Vite import analysis issues that prevent clean bundling. HTML + browser print-to-PDF produces equivalent professional output without bundling complexity. See AGENTS.md S7 for details.

---

## Sprint S7 — Polish and Readiness Gate
**Date:** May 2026 | **Status:** ✅ Complete

### Deliverables
- [x] src/data/referenceModels.js — 5 canonical reference models, all validate with 0 errors
- [x] Reference models: SIR, Bass (matches BM-7), Predator-Prey (matches BM-6), Inventory, Workforce
- [x] docs/capability-register.md — updated with accurate statuses
- [x] docs/performance-envelope.md — updated with measured benchmark results
- [x] docs/readiness-gate-S7.md — R1–R5 assessment, all PASS

### Professional Readiness Gate: ✅ PASS
R1 Numerical Accuracy: PASS (all 9 benchmarks)
R2 Reproducibility: PASS (mulberry32, Reproduce Run, model_snapshot trigger)
R3 Run Integrity: PASS (immutability trigger, deep clone, auto run_label)
R4 Professional Output: PASS (7-section HTML report, shared URL)
R5 Modelling Scope Honesty: PASS (capability register accurate)

**SD Studio v1.0 is ready for professional use.**
