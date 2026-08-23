# SD Studio — Expert Review Against Best-in-Class SD Tools

Scope: implemented functionality only, verified in code at `/home/user/sd-studio`. Benchmarks: Vensim DSS/PLE, Stella Architect, Powersim Studio, Insight Maker. Verdict codes: **missing** (not present at all), **shallow** (present but limited), **competitive** (at or near state of the art).

Overall posture: the engine core (Euler/RK4, seeded determinism, immutable run records, one-parser architecture in `src/engine/equations.js`), the evidence/assumption provenance layer (ADR-017/018), and the AI elicitation tooling are genuinely strong — the provenance and interview features exceed anything in Vensim/Stella. The largest gaps versus professional tools are: no calibration/optimisation, no loop-dominance analysis, no SAVEPER, a thin builtin/distribution library, inert biflow/uniflow semantics, weak delay edge-semantics, and interchange that cannot ingest the models target users actually have (.mdl, arrayed XMILE).

---

## 1. Simulation Engine

**Exists:** Fixed-step Euler and RK4 with unified aux/flow/table topological evaluation (`src/engine/integrator.js`), multi-dimensional subscripts with composite keys and per-element except-clause overrides (`integrator.js`, `subscriptUtils.js` — the capability register understates this as "single dimension"), DELAY1/DELAY3/SMOOTH/SMOOTH3/DELAY_FIXED/INITIAL resolved compositionally inside expressions (`delays.js`, `equations.js` resolvers), 29 builtins incl. XIDZ/ZIDZ/PULSE_TRAIN/logical ops, calendar-time DATE, warmup period, seeded mulberry32 PRNG, non-finite guards with excellent plain-language errors, Web Worker execution (`worker.js`). Competitive for its size.

**[FN-01] No SAVEPER / output save interval** — **High**. Missing entirely: `grep -ri saveper src` returns nothing; `collectSnapshot` (`integrator.js:555`) records every DT step (modulo warmup). A 50-year monthly-DT policy model at DT=0.0625 stores 16x more points than needed, bloating `sd_runs.results`, charts, and CSV. Vensim (SAVEPER), Stella (save interval), Powersim all separate integration step from reporting step. Add `savePer` to `experimentDefaults`, default = DT, snap to a multiple of DT. Effort S.

**[FN-02] Builtin library gaps vs Vensim/XMILE core set** — **High**. Present but shallow: `FUNCTION_CATALOG` (`equations.js:121-239`) lacks TREND, FORECAST, NPV/PV, SAMPLE IF TRUE, DELAY N / SMOOTH N (arbitrary order), SMOOTHI/DELAY1I/DELAY3I (explicit initial-value variants), VECTOR/array reduction, MODULO exists but no QUANTUM, and the only random draws are NORMAL/UNIFORM (`distributions.js` has just two samplers — no Poisson, exponential, lognormal, triangular, binomial; all standard in Vensim `RANDOM *` and Stella). TREND/FORECAST especially matter to strategy analysts building expectation-formation structures. Effort M (each function is small; delay-order-N generalises `createDelay3State`).

**[FN-03] Delay edge-semantics: forced zero initialisation, frozen delay time, ignored DELAY_FIXED initial argument** — **High**. Present but shallow, three concrete issues in `integrator.js:264-272` (`getOrCreateDelay`): (a) all delays initialise at 0 (`createDelay(fnName, 0, T, dt)`) with "use warmup" as the documented workaround — Vensim/Stella initialise DELAY1(input,T) to the input's initial value, so imported models will transient-spike; (b) `T` is captured only at first creation, so a time-varying delay time (a stock-dependent `average_lifespan`) is silently frozen at its first value — Vensim supports variable delay times; (c) the advertised `DELAY_FIXED(input, delayTime, initial)` third argument (`equations.js:170-173`) is never read — only `dArgs[0..1]` are passed, so the documented signature lies to the user. Additionally delays advance by Euler even under RK4 (ADR-002, `integrator.js:621-622`) — an accepted trade-off but one that degrades RK4's order for delay-heavy models and should at minimum be surfaced as a run warning. Effort M.

**[FN-04] `biflow` flag is inert; uniflows are never clamped** — **Medium**. Present but non-functional: `biflow` is stored by the schema/UI (`FlowsTab.jsx`, `variableFactory.js`) but `grep biflow src/engine` shows the only engine-side occurrence is the XMILE importer setting it to `false` (`xmile.js:289`). `computeNetRates` (`integrator.js:485-511`) applies every flow value signed, so a "unidirectional" flow that evaluates negative silently drains the destination stock. Stella clamps uniflows at zero and renders biflows distinctly; Vensim leaves it to the modeller but documents it. Either enforce `MAX(0, rate)` for non-biflows (with a run warning when clamping bites, like the stock clamp) or remove the flag. Effort S.

**[FN-05] `nonNegative` stock clamp violates conservation** — **Medium**. Present but shallow: `applyClamps` (`integrator.js:530-552`) zeroes a negative stock *after* integration; the outflow that overdrew it still delivered its full value downstream, so material is created. Vensim's approach (modeller-written first-order control) and Stella's non-negative stocks (which constrain the outflows proportionally) both conserve. Minimum fix: document the non-conservation in the clamp warning; better: constrain outflows to available stock/DT before integration. Effort M.

**[FN-06] Initial-condition system is constants-only; no ACTIVE INITIAL, no dependency-ordered initialisation** — **Medium**. Shallow: the initial scope (`integrator.js:333-340`) contains TIME, constants and table functions only. E5 blocks stock→stock initial references (`validator.js:87-95`), but an initial equation referencing an *auxiliary* passes validation and only fails at run start with "not found in scope". Vensim topologically orders initial-time equations (auxiliaries usable in initials), supports `ACTIVE INITIAL`, and lets you initialise in equilibrium (e.g. `Stock = inflow * delay_time`). This is a routine idiom in professional models (supply-line initialisation) that currently cannot be expressed. Add an initial-time evaluation pass over auxiliaries + a validator error (not runtime crash) for genuinely unavailable references. Effort M.

**[FN-07] Table functions: no extrapolation mode, table-node input locked to one variable** — **Medium**. Shallow: `tableInterpolation.js` clamps at endpoints with no extrapolation option; Vensim (`LOOKUP EXTRAPOLATE`, WITH LOOKUP) and Stella offer linear extrapolation. Also a canvas table-function node only interpolates its single configured `inputVariableId` (`integrator.js:422-428`), though `LOOKUP(name, expr)` covers the general case. Add per-table `extrapolation: 'clamp'|'linear'` — small change in one function. Effort S.

**[FN-08] No subscript aggregation, mapping, or subranges; arrays excluded from scenarios/sweeps** — **High** (for anyone using arrays). Shallow: `subscriptUtils.js` + integrator implement strict same-ordered-dimension bare references and explicit indexing, but there is no SUM/MEAN/MAX over a dimension (Vensim `SUM(x[dim!])`, XMILE `SUM`), no dimension-to-dimension mapping, no subranges, and `applyOverrides.js:25-31` skips subscripted variables entirely, so arrayed models can't be swept, scenario-tested, or slider-driven per element. Aggregation is the single most-used array feature (total population across regions). Effort M-L.

**[FN-09] No discrete/conveyor structures** — **Low**. Missing by declared scope (ADR-003 rejects conveyors on import): no conveyor stock type with leakage, no queues/ovens (Stella), no batch delays. DELAY_FIXED covers the pipeline case. Acceptable v1 scope honesty; revisit only if manufacturing/logistics users appear. Effort L.

**[FN-10] Units checking is symbolic-equality only — no stock/flow/time consistency, no conversion** — **Medium**. Shallow (self-acknowledged in ADR-005 and the capability register): `units.js` catches intra-equation `+`/`-`/MAX mismatches, but never checks the single most valuable SD invariant — that each flow's units equal its stock's units divided by the model time unit — nor that DELAY time constants carry time units. No unit synonyms (`people` vs `person`), no `dmnl` conventions, no conversion factors. Vensim's unit checking (with synonyms and equivalence) is the professional benchmark and routinely catches real formulation errors. The flow-vs-stock/time check is cheap given `parseUnitString` already exists and flows know their stocks. Effort M.

---

## 2. Analysis Tooling

**Exists:** Structural loop detection with R/B classification (`loops.js`), LoopsPanel/AnalysisPanel canvas surfacing, Meadows-tier leverage-point advisories (`leveragePoints.js`), hedged archetype hints from loop-pair overlap (`archetypes.js`), 1-param linear sweep + 2-param heatmap (ADR-020) + joint Monte Carlo with seeded reproducibility and percentile bands (`monteCarlo.js`, `SensitivityPanel.jsx`), model-fit metrics RMSE/MAE/MAPE/R² against evidence/reference-mode data (`compareData.js`, `ModelFitPanel.jsx`), sequential batch runner in a worker (`batchRun.js`).

**[FN-11] No loop dominance analysis (Loops That Matter)** — **High**. Missing: `loops.js` is purely structural (topology + polarity), with no behavioural attribution — no link scores, no loop dominance over time, no eigenvalue analysis. Stella Architect's LTM (link/loop scores animated over the run) is the defining analysis feature of the current generation and directly serves the "why does behaviour change at t=X" question policy modellers ask. The engine already evaluates everything needed; LTM's link-score formula (partial change attribution per step) is implementable in the integrator's snapshot pass. This would also fix the current dependence on *user-drawn* link polarity. Effort L, but the highest analytical differentiator available.

**[FN-12] No model calibration / optimisation** — **High**. Missing: `grep -ri "calibrat|optimi"` finds nothing real. `ModelFitPanel` computes fit metrics but nothing searches parameter space to *improve* them; there is no payoff definition, no optimiser (Vensim Powell/MCMC calibration; Stella optimization module; Powersim solver). For the target user with empirical `dataPoints` already in the model (ADR-018), "fit these parameters to this data" is the obvious next click. A modest Nelder-Mead/hill-climb over `listOverridableVariables` minimising the existing `compareEmpiricalData` RMSE, run in the existing worker/batch infrastructure, would be a large win at moderate cost. Effort M.

**[FN-13] Monte Carlo: no LHS, two distributions, no sensitivity ranking, sequential 300-run cap** — **Medium**. Shallow: `monteCarlo.js` does independent joint sampling (uniform/normal only), `MAX_RUNS_MC = 300`, strictly sequential `runBatch`. Vensim does Latin Hypercube by default (better tail coverage at the same N), more distributions, and tornado-style ranking of which parameter drives output variance; Powersim likewise. Add LHS stratification (small change to `buildMonteCarloRuns`), triangular/lognormal (modellers' favourites for judgmental ranges — constants already carry `min`/`max`), and a simple correlation/PRCC ranking of inputs vs an output statistic. Effort M.

**[FN-14] No runtime causal tracing** — **Medium**. Missing: there is no equivalent of Vensim's Causes Strip graph / causes-uses trees — pick a variable in results, see its immediate drivers' time series aligned, and drill down recursively. All ingredients exist (`getReferencedVariables`, full `timeSeries` for every variable, `variableUsage.js`). This is a high-value, engine-free UI feature. Effort M.

**[FN-15] No reality checks / extreme-condition test harness** — **Medium**. Missing: no analogue of Vensim Reality Check (constraint statements checked during runs) nor an automated extreme-condition tester (drive each input to 0/extreme, assert stocks stay sane — Sterman's standard validation battery). SD Studio's `goals` array (`GoalsTab.jsx`) is a natural seed: extend goals to "assertion" goals evaluated on every run including sweeps, plus a one-click "extreme conditions" batch that zeroes/maximises each constant via the existing `applyOverrides` + `runBatch`. Effort M.

**[FN-16] Loop polarity relies on user-drawn links; auto-synced links default to '+'** — **Medium**. Shallow: `equationCausalLinks.js:58` adds every equation-derived link with `polarity: '+'`, and `detectLoops` classifies R/B from those polarities — so a model built through equations without manual polarity editing will systematically misclassify balancing loops (except the special-cased outflow-drains-source edge, `loops.js:52-67`). Vensim/Stella derive polarity from equation structure. A conservative symbolic sign inference (sign of ∂equation/∂ref for the common linear/product/ratio cases, "unknown" otherwise, flagged for user confirmation) would materially improve trustworthiness of the R/B labels, archetype hints, and leverage tiers that all sit on top of it. Effort M.

---

## 3. Model Building

**Exists (largely competitive for a no-code tool):** dual-mode editing (canvas `VisualDesigner.jsx` + form editors + spreadsheet-style `TableTab` with name-keyed CSV bulk import `definitionsCsvImport.js`), ghost variables with auto-ghosting (ADR-015/028, `ghosts.js`, `autoGhosting.js`), sub-models with collapse and headline sparklines (ADR-024), SD-aware auto-layout with lanes/satellites/edge-bundling (ADR-026–030), sticky-note annotations, token-exact rename propagation across equations/links/goals/reference-modes (`variableUsage.js` + `renameIdentifierInEquation` — genuinely well engineered, better than Insight Maker), warn-then-delete cascade (ADR-022), equation editor with type-coloured highlighting, insert-variable/function pickers, plain-language parse errors (`equations.js:22-41`), and 11 slot-based equation patterns (`equationPatterns.js`).

**[FN-17] No multi-variable structure library (molecules)** — **Medium**. Shallow: `equationPatterns.js` templates are single-equation; `visual-designer/patterns.js` inserts only 2-node CLD loop scaffolds; `src/data/referenceModels.js` ships 3 full models (SIR, Bass, Lotka-Volterra). Missing the middle layer — Hines-style molecules / Stella model blocks: aging chains, workforce-with-training, supply line with WIP, price-setting, capacity acquisition. These are what let a strategy analyst assemble a credible model quickly. The sub-model duplicate machinery (ADR-024 stamp-out with wiring remap) is 80% of the insertion mechanics already. Effort M.

**[FN-18] No model-health linter surface** — **Medium**. Shallow: the checks exist as ~20 scattered validator warnings (W1–W21, `validator.js`) plus panels (EvidenceCoveragePanel), but the roadmap's own "model-quality linter" note is accurate: W3 orphan detection is string-`includes`-based, there is no equation↔causal-link mismatch check in the validator (the sync in `equationCausalLinks.js` is add-only by design, so drift in the delete direction is invisible), and no aggregate scorecard. Vensim's "Check Model" + unit check as a single gate is the pattern users know. Effort S-M (mostly aggregation UI + upgrading W3 to `findIdentifierSpans`).

**[FN-19] Sub-models: flat, non-reusable, no scoped output views** — **Low**. Shallow by documented decision (ADR-024 lists nesting, template/instance reuse, sector-local names as not-built). Powersim/AnyLogic hierarchical components and Stella modules are ahead. Fine to defer; the stamp-out duplicate covers the common case. Effort L.

---

## 4. Interchange & Output

**Exists:** XMILE scalar import/export with a real recursive-descent dialect translator (Vensim `IF...THEN...ELSE`, `:AND:`, case-folding, vendor-aware PULSE remap — `xmileDialect.js` is unusually careful work), JSON round-trip export/import, results CSV (`src/reports/csvExport.js`), definitions CSV both directions, chart PNG export (`chartExport.js`), canvas image export, 7-section HTML report with model image, loop table, variable stats, goal status and LLM recommendations (`reportGenerator.js`), and reproducibility guarantees that are **competitive-to-superior**: immutable `model_snapshot`, `engine_version`, `prng_algorithm`, `base_seed` on every run, enforced by DB trigger (Claude.md §7) and a determinism test.

**[FN-20] No Vensim .mdl import; XMILE import rejects the models practitioners have** — **High**. Missing/shallow: `xmile.js:205-212` hard-rejects arrays, conveyors, macros, and multi-module files; there is no `.mdl` reader at all. The stated target user's existing corpus is overwhelmingly Vensim `.mdl` (the free-tool interchange standard — Insight Maker imports it) and Stella arrayed XMILE. Until at least scalar `.mdl` import (text format, similar effort class to `xmileDialect.js`) and 1-D-array XMILE import exist, migration onto SD Studio requires manual rebuilds. Note also the exporter's acknowledged open gap: a 1-D subscripted model passes the `>1 dims` guard (`xmile.js:79-86`) and would emit broken output (`[object Object]` constants) — that should reject too until array export lands. Effort M (.mdl scalar) / M (array XMILE).

**[FN-21] XMILE export drops causal links, sim extras, and dialect breadth** — **Medium**. Shallow: export writes stocks/flows/aux/constants/gf + positions only — causal links (CLD content), `savePer` (once it exists), `warmupPeriod`, seed, sub-model grouping (`<group>` in XMILE), and biflow `non_negative` on flows are all absent; import ignores `saveper`/`start` offset (start time is assumed 0 everywhere — models starting at year 2020 shift to 0). Also `WITH LOOKUP` translation is a documented non-goal (`xmileDialect.js:29-36`) that will hit most real Vensim exports. Effort M.

**[FN-22] Reporting: no equation-level model documentation** — **Medium**. Shallow: the run report is good for results, but there is no "Document Model" output (Vensim's per-variable listing: equation, units, description, causes/uses, min/max) — the artefact reviewers and journal submissions expect, and SD Studio could uniquely enrich it with evidence/assumption backing per variable (data it already has and competitors don't). Mostly a template over existing data. Effort S-M.

**[FN-23] No simulation start-time (INITIAL TIME ≠ 0)** — **Medium**. Missing: `runModel` hardcodes `t = 0` (`integrator.js:572`); config has `stopTime` but no `startTime`. Every mainstream tool supports INITIAL TIME; calendar-year models (2020–2050) must be mentally rebased, and imported XMILE `start` values are discarded. The `calendarTime.js` DATE mechanism partially compensates but doesn't fix the TIME axis or STEP/PULSE timing in imported models. Effort S-M (touches integrator, charts, validator W2, XMILE).

---

## 5. Scenario / Experiment Management

**Exists:** persisted named scenarios with override sets, stale-override detection, baseline-vs-scenarios overlay chart (`ScenarioPanel.jsx`), live parameter sliders with min/max-aware ranges, boolean toggles, hideable params, debounced full re-run — a credible SyntheSim analogue (`LiveParameterSliders.jsx`, `sliderUtils.js`), time scrubber with play/speed over canvas replay (`TimeScrubber.jsx`, ADR-010/014), goals with per-run pass/fail (`GoalsTab.jsx`, `GoalsPanel.jsx`), run history with labels/notes/archival, normalized dual-scale overlay (`ResultsOverlayChart.jsx`).

**[FN-24] Scenario overrides limited to scalar constants + stock initials** — **Medium**. Shallow: `applyOverrides.js` cannot override table functions (policy curves — the classic scenario lever), subscripted elements, run-length/DT per scenario, or switch alternative equation formulations. Vensim SyntheSim manipulates lookups; Stella scenarios override graphical functions. Table-function overrides (store replacement `xyData` per scenario) are the highest-value increment. Effort M.

**[FN-25] No numeric comparison of saved historical runs** — **Medium**. Shallow: comparison charts exist only within a live scenario batch; `HistoryPanel.jsx` offers select/delete only, and cross-run comparison of two *saved* runs exists solely as LLM prose (`AIInsightsPanel.jsx:172`, `buildComparisonPrompt`). Vensim's most-used everyday feature is overlaying the current run against saved runs on every graph. Saved runs already contain full `results` — an "overlay these runs" chart from History is UI-only work. Effort S-M.

**[FN-26] Sliders re-run from scratch; no partial/interrupted-run feedback** — **Low**. Shallow: 300ms debounce + full worker re-run is fine at current model sizes (`worker.js`'s `RUN_ANIMATED` is a stub that just runs to completion), but there's no incremental streaming for long runs, so the SyntheSim feel degrades with model cost. Acceptable now; note the stub. Effort M.

---

## 6. Collaboration & Governance

**Exists:** explicit named version checkpoints with immutable JSON and restore (`VersionHistoryPanel.jsx`, ADR-006), viewer/editor invites RLS-enforced (`CollaboratorsPanel.jsx`, ADR-011 Phase A), optimistic-concurrency conflict dialog (ADR-023), immutable run provenance (§7 of Claude.md — stronger than any competitor's default), and the evidence/assumption/backing-links layer, which is a **differentiator**: no mainstream SD tool tracks per-link evidential backing, staleness, or contested assumptions.

**[FN-27] No version diff or change history** — **Medium**. Missing: versions can be restored but not compared — no "what changed between v3 and v7" (variables added/removed, equations edited), and no per-edit audit trail. The Results tab's model-changes card covers run-vs-current only. A structural diff of two model_json snapshots is pure-JS and would make the checkpoint system genuinely governable for review workflows (policy shops need "who changed the elasticity and when"). Effort M.

**[FN-28] No live co-editing / presence** — **Low**. Missing by explicit deferral (ADR-011 Phase B; roadmap notes CRDT/OT undecided). Stella Architect and Insight Maker both offer multi-user editing. Right call to defer; keep deferred until diffing (FN-27) exists. Effort L.

---

## 7. AI Features

**Exists (competitive-to-leading):** chat AI Designer generating full model JSON with a **validate-and-repair loop** (`AIDesigner.jsx:154-181` re-prompts with `validateModel` errors — exactly right), field preservation on regeneration (`preservedFields.js`), three genuinely distinct interview elicitation strategies (reference-mode-first, GMB causal mapping, structural iceberg) with convergence detection and strategy-switch suggestions (`src/llm/interview/`), evidence/assumption capture wired into the schema, AI insights (narrative, loop analysis, sensitivity interpretation, results Q&A, run comparison — `prompts.js`), versioned LLM contracts (`contracts.js`), USER_GUIDE-grounded help assistant. This is well integrated with the Forrester-Sterman methodology, not bolted on.

**[FN-29] AI insights are not grounded in the analysis engines** — **Medium**. Shallow: `buildLoopAnalysisPrompt`/`buildSensitivityPrompt` pass model structure + result summaries as text, but the LLM never receives the outputs of `detectLoops`, `classifyModelLevers`, `compareEmpiricalData`, or validator warnings as structured context — so its "loop analysis" can contradict the deterministic loop detector shown two tabs away. Feeding the deterministic analyses into the prompts (and having the AI explain rather than re-derive) would raise reliability at near-zero cost, and is the pattern that distinguishes grounded assistants. Effort S.

**[FN-30] No AI-assisted diagnosis loop for failed/degenerate runs** — **Low**. Missing: runtime errors surface with good static messages (`errorVariableLink.js` links to the variable), but there's no "explain why this run blew up / went negative / oscillates at DT" assistant despite all inputs (error, equation, time series up to failure) being available. Natural extension of the existing results Q&A. Effort S-M.

---

## Prioritised Summary

| ID | Title | Priority | Effort |
|----|-------|----------|--------|
| FN-11 | Loop dominance analysis (LTM-style) | High | L |
| FN-12 | Parameter calibration/optimisation against empirical data | High | M |
| FN-20 | Vensim .mdl import + arrayed XMILE import | High | M |
| FN-01 | SAVEPER / output save interval | High | S |
| FN-02 | Builtin gaps: TREND/FORECAST/NPV/DELAY N/random distributions | High | M |
| FN-03 | Delay semantics: init value, variable delay time, DELAY_FIXED init arg ignored | High | M |
| FN-08 | Subscript aggregation (SUM/MEAN), mapping, arrayed overrides | High | M-L |
| FN-10 | Flow-vs-stock/time unit checking + synonyms | Medium | M |
| FN-16 | Polarity inference from equations (R/B trustworthiness) | Medium | M |
| FN-14 | Runtime causal tracing (causes strip / drill-down) | Medium | M |
| FN-15 | Reality-check assertions + extreme-condition test battery | Medium | M |
| FN-25 | Numeric overlay of saved historical runs | Medium | S-M |
| FN-04 | Enforce (or remove) biflow/uniflow semantics | Medium | S |
| FN-05 | Conservation-safe nonNegative stocks | Medium | M |
| FN-06 | Initial-time evaluation order + ACTIVE INITIAL-style idioms | Medium | M |
| FN-23 | INITIAL TIME (non-zero start time) | Medium | S-M |
| FN-13 | LHS + more distributions + sensitivity ranking | Medium | M |
| FN-24 | Table-function / richer scenario overrides | Medium | M |
| FN-17 | Molecule/structure template library | Medium | M |
| FN-18 | Unified model-health linter (incl. AST-based orphan check) | Medium | S-M |
| FN-21 | XMILE export completeness (links, saveper, groups, WITH LOOKUP) | Medium | M |
| FN-22 | Equation-level model documentation report (with evidence backing) | Medium | S-M |
| FN-27 | Version diff / change comparison | Medium | M |
| FN-29 | Ground AI prompts in deterministic analysis outputs | Medium | S |
| FN-07 | Table extrapolation modes | Medium | S |
| FN-09 | Conveyor/queue discrete structures | Low | L |
| FN-19 | Nested/reusable sub-models | Low | L |
| FN-26 | Streaming/incremental live-slider runs | Low | M |
| FN-28 | Live co-editing | Low | L |
| FN-30 | AI run-failure diagnosis | Low | S-M |

**Suggested sequencing for maximum value to the Vensim/Stella-literate target user:** (1) quick engine-credibility wins FN-01/03/04/07 + FN-25; (2) the migration unlock FN-20; (3) the analysis differentiators FN-12 then FN-11, which together move SD Studio from "capable builder" to "capable analyst's tool"; (4) FN-10/16 to make the automated structure analysis trustworthy enough to lean on.
