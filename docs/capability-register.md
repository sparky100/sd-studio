# SD Studio — Capability Register v0.1

**Status date:** May 2026  **Engine sprint:** Pre-S1 (not yet implemented)

All statuses are Pending until Sprint S1 benchmarks pass.
Updated to accurate statuses before Sprint S7 exit gate.

| Scenario class | Status | Notes |
|----------------|--------|-------|
| Single-stock exponential growth/decay | ✓ Supported — benchmarked | BM-1, BM-2, BM-3 |
| First- and third-order material delays | ✓ Supported — benchmarked | BM-4, BM-5 |
| Non-linear table function relationships | ✓ Supported — qualitative | Linear + discrete interpolation implemented; no analytical benchmark |
| Multi-stock feedback — reinforcing loops | ✓ Supported — benchmarked | BM-7 (Bass), BM-6 (prey growth) |
| Multi-stock feedback — balancing loops | ✓ Supported — benchmarked | BM-6 (predation) |
| Scenario / parameter comparison | ✓ Supported | ScenarioPanel — named overrides run against baseline, compared on one chart |
| Sensitivity analysis (parameter sweep) | ✓ Supported | SensitivityPanel — linear sweep of a constant/stock initial condition; optional second parameter runs a 2D grid rendered as a heatmap (see ADR-020) |
| Results export (table + CSV) | ✓ Supported | ResultsTable — any completed run, chart-only previously |
| XMILE model interchange (scalar models) | ✓ Supported | src/engine/xmile.js — import/export; arrays/macros/conveyors/multi-module rejected with a specific error (see ADR-003) |
| Stochastic SD (noise terms) | ~ Partial | NORMAL/UNIFORM functions implemented. No analytical benchmark in v1.0. |
| Units-consistency checking | ~ Partial — symbolic only | ADR-005. Equation-internal (+/-, MAX/MIN/IF_THEN_ELSE) checked; no unit conversion; no flow-vs-stock/time consistency yet |
| Persisted model version history | ✓ Supported | ADR-006. Explicit "Save Version" checkpoints, immutable model_json, restore into working model |
| Sub-model / sector organization | ✓ Supported — filter/highlight | ADR-007. Color-tag + canvas filter; not draggable containment |
| Model library search/tags/duplicate | ✓ Supported | Search box, tag chips (reuses existing tags column), duplicate-model action |
| Canvas auto-layout + annotations | ✓ Supported | ADR-008. dagre-based one-shot "Auto-layout"; sticky-note annotation nodes |
| Graphical table-function editor | ✓ Supported | ADR-009. SVG drag-the-curve view, augments (not replaces) the row-based table |
| Run-time canvas animation | ✓ Supported — scrub, not live | ADR-010. "Replay" tab scrubs a completed run's values onto the canvas; no live streaming during a run |
| Collaboration | ✓ Supported — named access, Phase A | ADR-011. Viewer/editor invites by email via RLS; no live co-editing (Phase B, not built) |
| Arrays / subscripted variables | ✓ Supported — single dimension | ADR-004; BM-10 benchmark. Apply-to-all equations only; no multi-dimension, no per-element overrides |
| Comparison / logical operators in equations | ✓ Supported | ADR-016. `<`, `>`, `<=`, `>=`, `=`, `<>`, `AND`, `OR`, `NOT` — evaluate to 1/0, compose with IF_THEN_ELSE for threshold/hysteresis behavior (e.g. thermostats) |
| AI-led interview elicitation + evidence/assumption tracking | ✓ Supported | ADR-017. One-question-per-turn structural drafting (Interview tab); generic `backingLinks` join connects evidence/assumption records to any element type (stock/flow/variable/causal link/reference mode/feedback loop) |
| Leverage-point + system-archetype hints | ✓ Supported — advisory only | ADR-018. Five observable tiers (Meadows-inspired) tallied from the live model; topology-only, hedged archetype candidates (Shifting the Burden, Limits to Growth, Tragedy of the Commons, etc.) from loop-pair overlap. Never a diagnosis, never blocking |
| GIS / real-world geography | ✗ Not supported | Out of scope v1.0 |
| Agent-based extensions | ✗ Not supported | Use AB Studio |
| Hybrid DES/SD models | ✗ Not supported | Deferred post-maturity |
