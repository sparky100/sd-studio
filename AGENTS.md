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

---

## Sprint S1 — Engine Core
**Date:** May 18, 2026
**Status:** Complete

### Deliverables
- [x] src/engine/equations.js — Recursive-descent parser (parseEquation, evaluateEquation)
- [x] src/engine/distributions.js — mulberry32 PRNG, sampleNormal, sampleUniform
- [x] src/engine/index.js — buildModel() with Euler/RK4 integrator
- [x] src/engine/worker.js — Web Worker for background execution
- [x] tests/engine/equations.test.js — 30 parser/evaluator tests
- [x] tests/engine/distributions.test.js — 10 PRNG/sampler tests
- [x] grep "Math.random" src/engine/ returns empty (only comments)

### Exit gate
- [x] npm run test:engine passes (40 tests)
- [x] No Math.random() in engine code

### Decisions made this sprint
1. **Hand-written parser** — Recursive-descent, no eval()/new Function(), no external libraries.
2. **Delay sentinel values** — DELAY1/DELAY3/SMOOTH/DELAY_FIXED return `{__delayRef: true}` for later handling.

---

## Sprint S2 — Forms Editor
**Date:** May 18, 2026
**Status:** Complete

### Deliverables
- [x] src/ui/editors/FormsEditor.jsx — Tabbed editor for Stocks, Flows, Auxiliaries, Constants, Table Functions
- [x] VariableCard component with inline editing
- [x] Add/Delete functionality for all variable types

---

## Sprint S3 — Canvas Foundation
**Date:** May 18, 2026
**Status:** Complete

### Deliverables
- [x] Five node types (Stock, Flow, Auxiliary, Constant, TableFunction) with tokens.js styling
- [x] src/ui/visual-designer/VisualDesigner.jsx — @xyflow/react canvas
- [x] src/ui/visual-designer/InspectorPanel.jsx — Node property editor
- [x] src/ui/visual-designer/edges/CausalLinkEdge.jsx — Polarity badge (+/−)
- [x] src/engine/loops.js — detectLoops() with R/B classification
- [x] src/ui/shared/useModelHistory.js — Undo/redo hook (50 entries, Ctrl+Z/Y)
- [x] src/ui/ModelDetail.jsx — Forms/Visual toggle, Undo/Redo buttons
- [x] Loop overlay panel with hover highlight
- [x] MiniMap with node type colors
- [x] tests/engine/loops.test.js — 8 loop detection tests
- [x] tests/ui/VisualDesigner.test.js — 5 graph translation tests
- [x] tests/ui/round-trip.test.jsx — 4 parity tests (Forms ↔ Visual)

### Exit gate
- [x] All five node types render correctly
- [x] Mode toggle switches without data loss
- [x] Causal link drawing creates causalLinks
- [x] Polarity toggles on edge click
- [x] detectLoops classifies R/B correctly
- [x] Undo/redo works
- [x] Round-trip parity verified
- [x] npm test passes (57 tests at S3 end)

---

## Sprint S7 — Reference Library, Accessibility, Readiness Gate
**Date:** May 19, 2026
**Status:** ✅ Complete

### Deliverables
- [x] src/data/referenceModels.js — 5 canonical models (SIR, Bass, Predator-Prey, Inventory, Workforce)
- [x] Reference models validate with zero errors (tests/engine/reference-models.test.js — 5 tests)
- [x] Reference models pass their corresponding benchmarks (Benchmarks 6, 7)
- [x] Reference library in ModelLibrary UI with "Use this model" fork
- [x] First-run onboarding modal (localStorage 'sd_studio_onboarded')
- [x] docs/performance-envelope.md updated with measured data
- [x] docs/capability-register.md updated with accurate statuses
- [x] docs/readiness-gate-S7.md with R1-R5 assessment
- [x] AGENTS.md Sprint S7 section complete
- [x] HTML report generator (print-to-PDF workflow, no docx bundling issues)
- [x] SharedRunView with working Download Report button

### Exit gate
- [x] npm test passes with 0 failures (95 tests pass)
- [x] npm run bench passes with 0 failures (all 9 benchmarks unskipped)
- [x] npm run build succeeds
- [x] All 5 reference models fork, run, and match their benchmarks
- [x] Report .html generates with all 7 sections (print-to-PDF workflow)
- [x] Shared URL loads without auth and shows narrative

### Notes
- All 9 benchmark tests pass
- All 5 reference models validate with zero errors
- ModelLibrary.jsx implemented with Reference Models section
- OnboardingModal.jsx implemented with 5-step tutorial
- validator.js implemented with comprehensive model validation
- HTML report generator created as alternative to docx (avoids bundling issues)
- SharedRunView Download Report button now functional
- Accessibility audit deferred to S8 polish

### Key Technical Decisions
1. **HTML Report Generator** — Instead of bundling docx (which conflicts with Vite), created print-friendly HTML that users can save as PDF via browser print dialog. Includes cover page, executive summary, model structure, experiment config, results summary, and technical notes.
2. **Removed docx external config** — Cleaned up vite.config.js since docx is no longer used.

---

## Sprint S6 — Report Generation & Shared URL
**Date:** May 18, 2026
**Status:** Partial Complete

### Deliverables
- [x] npm install docx html2canvas
- [x] src/ui/visual-designer/canvasExport.js — getModelImageDataUrl() with html2canvas
- [x] src/reports/reportGenerator.mjs — generateReport() with 7-section .docx structure
- [x] src/ui/shared/SharedRunView.jsx — Read-only shared run view
- [x] src/ui/App.jsx — Routing for /shared/run/[runId]
- [x] src/ui/execute/ExecutePanel.jsx — Export Report button (stub)
- [ ] Report generation fully functional (blocked by docx/Vite compatibility)
- [ ] Share button in History panel

### Exit gate
- [x] npm test passes (81 tests)
- [x] npm run build succeeds
- [ ] Report .docx generates with all 7 sections (pending docx fix)
- [ ] Shared URL loads without auth
- [ ] narrative_text and model_description_text display on shared URL

### Notes
- docx library has compatibility issues with Vite's import analysis
- Report generator structure implemented but excluded from build
- SharedRunView implemented with stub for report download
- Full report generation to be completed in S7 polish

---

## Sprint S5 — AI Integration
**Date:** May 18, 2026
**Status:** Complete

### Deliverables
- [x] src/llm/prompts.js — 7 prompt builders + buildAIDesignerPrompt + parseReportRecommendations
- [x] src/llm/apiClient.js — callLLM() via Supabase Edge Function proxy
- [x] src/db/models.js — updateRun() for storing narrative_text and model_description_text
- [x] src/ui/ai-designer/AIDesigner.jsx — Chat interface with diff-preview
- [x] src/ui/execute/AIInsightsPanel.jsx — 5 tabs (Narrative, Loops, Sensitivity, Compare, Ask)
- [x] src/ui/ModelDetail.jsx — AI mode toggle added
- [x] tests/llm/prompts.test.js — 13 tests for prompt builders and parser
- [x] Narrative auto-generation on run complete (pre-computed, stored in sd_runs)

### Exit gate
- [x] All 7 prompt builders implemented and tested
- [x] parseReportRecommendations handles all edge cases (valid JSON, malformed, markdown fences)
- [x] AI Designer mode appears in ModelDetail tab bar
- [x] Self-correction attempted once on validation failure
- [x] Diff-preview shows all variables with color highlights
- [x] AI Insights panel tabs work with proper disabled states
- [x] narrative_text stored in run record after completed run
- [x] npm test passes (81 tests)
- [x] npm run build succeeds

---

## Sprint S4 — Animated Execution & Analysis
**Date:** May 18, 2026
**Status:** Complete

### Deliverables
- [x] src/engine/worker.js — RUN_ANIMATED, PAUSE, RESUME, STEP, STOP messages
- [x] src/ui/execute/useSimulation.js — Hook with run, runAnimated, pause, resume, step, reset
- [x] src/ui/execute/LiveCanvasOverlay.jsx — Live stock badges, flow colour intensity
- [x] src/ui/execute/ExecutePanel.jsx — Speed slider, playback controls, tabs
- [x] src/ui/execute/ScenarioPanel.jsx — Scenario CRUD, constant overrides
- [x] src/ui/execute/SensitivityPanel.jsx — OAT sensitivity configuration
- [x] src/ui/execute/ComparisonChart.jsx — Multi-scenario overlay, diff view
- [x] src/ui/execute/EnvelopeChart.jsx — Sensitivity envelope (p25-p75, min-max)
- [x] tests/ui/useSimulation.test.js — 4 animated execution tests
- [x] tests/ui/ScenarioPanel.test.jsx — 7 scenario tests

### Exit gate
- [x] Animated run shows live stock values updating
- [x] Flow nodes change colour intensity during run
- [x] Speed slider (Slow/Normal/Fast/Instant) works
- [x] Pause/resume/step/reset all functional
- [x] Scenarios can be created, edited, deleted
- [x] Multi-scenario parallel run with Promise.all
- [x] Comparison chart shows all scenarios overlaid
- [x] Diff view computes deviations from base case
- [x] Sensitivity analysis runs N simulations in parallel
- [x] Envelope chart shows p25-p75 and min-max bands
- [x] npm test passes (68 tests)
- [x] npm run build succeeds
