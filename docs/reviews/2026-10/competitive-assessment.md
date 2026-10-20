# Loop (SD-Studio) — Competitive Assessment Against System Dynamics Tools

**Date:** 2026-10-20 · **Reviewed at commit:** `c94af63` · **Cycle:** October 2026 (follow-up to [the August 2026 review](../2026-08/README.md))

> **Addendum, 2026-10-20.** The product owner identified a gap this assessment
> missed: **you cannot understand your own model.** Not "the tool is missing a
> feature every competitor has" — *no* competitor solves it either — but the
> question itself was never asked, because the assessment worked by comparing
> features against competitors. The answer a user wants is "how does this
> sub-model work? how is this calculated?", and every tool in the field
> assumes you already speak system dynamics.
>
> That gap is now **Phase 2 — Make the model comprehensible** in
> [the plan](README.md), with the reasoning recorded there. The twenty
> findings below stand as they were written; this note is here so the omission
> is visible rather than quietly absent.

**Scope:** the product as it exists today — engine, authoring surfaces, analysis tooling, interchange, collaboration, AI, and platform — benchmarked against the tools the stated audience actually chooses between: **Vensim** (Ventana Systems), **Stella** / isee systems, **AnyLogic**, **Insight Maker**, **Powersim Studio**, and secondarily Berkeley Madonna, GoldSim, Analytica, and the code-first layer (PySD, BPTK-Py, Simulink).

**Method:** three read-only audits of the repository (features/docs; engine & analysis; data/collaboration/AI/export), cross-checked against vendor documentation and a published 2026 field comparison. No code was changed by this review.

**Verdict codes:** **ahead** (no equivalent in the field) · **competitive** (at or near state of the art) · **shallow** (present but materially limited) · **missing** (not present).

**Effort scale** (as used in the August 2026 cycle): **S** ≤ 1 day · **M** ≤ 1 week · **L** = multi-weeks.

**Finding codes:** `CA-01` … `CA-20` (Competitive Assessment). Advantage codes: `ADV-01` … `ADV-12`.

---

## 0. Executive summary

**Loop is not behind the SD field. It is behind it in one dimension and ahead in three others, and the gap in the one dimension is architectural rather than cosmetic.**

The August 2026 cycle closed every one of its headline competitive gaps: calibration and optimisation, loop-dominance analysis, SAVEPER, the built-in/distribution library, uniflow and non-negative-stock semantics, delay edge-cases, and `.mdl` / arrayed-XMILE import all shipped in the 2026-08-24 and 2026-08-25 remediation waves. That cycle's verdict — *"very good builder's tool, not yet an analyst's tool"* — no longer holds. **Loop is now a credible analyst's tool.**

What remains is a different, harder set of gaps:

1. **A performance ceiling** (CA-01) that caps the size of model a practitioner can realistically explore. The engine walks a cached AST on every evaluation, measured at ~3,000 steps/s on a large model; the synthetic stress benchmark misses its own target by 5–6×. This is the only finding in this assessment that requires a rewrite rather than a feature.
2. **A trust gap** (CA-03, CA-15, CA-17) — units are checked but never *converted*, the report generator exists but is unreachable from the UI, "Reproduce Run" is promised in the readiness gate but absent from the code, and the capability register is two months stale. These are the findings that make a trained modeller distrust the product.
3. **A deliverable gap** (CA-14) — there is no way to hand a client a working simulator. Vensim DSS publishes to the web with dashboards, Stella publishes through isee Exchange, Insight Maker embeds in a page, Powersim ships end-user tools. Loop removed its public-link route (ADR-019) and never replaced it.
4. **A connectivity gap** (CA-11, CA-12) — Loop is a closed world: CSV in, JSON/CSV out, no Excel, no external data source, no code-level API, no Python export.

Set against these are three advantages the field has no answer to at all: the **MCP server** (ADV-01), the **AI elicitation and model-generation surface** (ADV-02), and the **evidence-and-assumption provenance graph** (ADV-03). A fourth, **"Excel or Loop?"** (ADV-04), is a framing no competitor offers.

**Strategic reading:** Vensim owns academic and regulatory SD; Insight Maker owns free teaching; AnyLogic owns hybrid agent-based. Two of the three incumbent leaders are free (Vensim PLE for education, Insight Maker entirely), so "free" is table stakes, not differentiation, and Loop cannot win on price or on Vensim's feature count. The defensible position is:

> **The only system-dynamics tool where an AI agent can build, validate, run, calibrate, interrogate and defend your model — and the only one that ships its own evidence trail and a publishable result.**

The sequencing that follows from that: **fix the trust layer first** (cheap, high leverage, restores credibility with trained modellers), **then open the agent platform and publish a simulator** (converts capability into outcomes), **then compile the engine** (the long pole; everything else gets cheaper once it lands).

---

## 1. Where Loop is already ahead of the field

These are the assets the assessment protects. Full detail in §5.

| ID | Advantage | Nearest competitor | Why it matters |
|---|---|---|---|
| **ADV-01** | **MCP server — 12 tools, JSON output, local file model store** (`mcp/src/tools.js`) | none | No Vensim, Stella, AnyLogic, or Insight Maker exposes an agent-callable API over its own engine. Lets Claude Desktop/Code, Cursor and VS Code build, validate, run, calibrate, compare and save models. Uncontested, and the incumbents will not ship it. |
| **ADV-02** | **AI elicitation, not AI autocomplete** — Describe (generate + validate-and-repair + quick test run + diff), Interview with three SD-native strategies (reference-mode-first, GMB causal mapping, structural iceberg), then Fill-in-equations | AnyLogic AI Assistant (an in-IDE chat) | The competitors' AI is a chat inside their IDE. Loop's is grounded in the SD methodology and produces a validated model. |
| **ADV-03** | **Evidence & assumption provenance graph** — generic `backingLinks` to any target type, contested flags, staleness (W15), loop-centrality warnings (W12/W13) | Vensim Reality Check (structure/units) | Nobody else has a provenance *graph*. This is the wedge into audit, regulatory and consultancy work. |
| **ADV-04** | **"Excel or Loop?" approach analysis** (`src/engine/approachAnalysis.js`) | none | Deterministic verdict from the equation graph (iterative Tarjan SCC, delay/nonlinearity scoring) on whether a model needs SD at all. A sales and teaching tool nobody else can match. |
| **ADV-05** | **Loop dominance** — which loop was in charge, and when; phases, user-named loops, unscored-loop reasons (`src/engine/loopDominance.js`) | none | The closest thing in the field to Sterman's *Loops That Matter*. Vensim has no equivalent. |
| **ADV-06** | **Vensim `.mdl` text import** (`src/engine/mdlImport.js`, ADR-037) + 1-D arrayed XMILE in/out | Vensim (XMILE, historical); Insight Maker (`.mdl`) | Loop is one of very few tools that can open a Vensim file. That is the migration wedge. |
| **ADV-07** | **Function breadth and parser discipline** — 43 builtins including `TREND`, `FORECAST`, `NPV`, `SAMPLE_IF_TRUE`, `DELAY_N`, `PULSE_TRAIN`, `LOGNORMAL`, `XIDZ`/`ZIDZ`; hand-written recursive-descent parser, no `eval` | Vensim (comparable set), Insight Maker (macros) | Competitive with the field, with a security property the desktop tools cannot easily match. |
| **ADV-08** | **Validation depth** — 12 errors + 23 warnings, including equation↔causal-link drift (W22), determinate polarity inference (W23), extreme-conditions battery, conservation-safe stocks, uniflow enforcement | Vensim Reality Check | Competitive-to-superior coverage, and machine-readable and testable, which Vensim's is not. |
| **ADV-09** | **Run provenance** — immutable `model_snapshot`, `engine_version`, `prng_algorithm`, `base_seed`, `experiment_config` on every run, enforced by Postgres triggers | Vensim (run metadata), GoldSim | *Stronger than any mainstream competitor's default.* Reproducibility is a first-class guarantee, not a feature. |
| **ADV-10** | **Mobile and tablet parity** | none — all incumbents are desktop-only | The Draw canvas, run view and result charts are genuinely usable on a phone. Nothing else in the field is. |
| **ADV-11** | **Collaboration with a conflict story** — viewer/editor roles, view-only visitors with "Make a copy", optimistic concurrency with a conflict dialog that auto-checkpoints the losing side | Insight Maker (basic shared editing) | The *mechanics* of conflict resolution are better than the only competitor that has live sharing. |
| **ADV-12** | **Model assertions & evidence hooks are one click from the canvas** | — | The right primitives already exist; the wiring is the gap (CA-07). |

---

## 2. Competitive gaps

### 2.1 Engine & numerics

**[CA-01] The engine walks the AST on every evaluation — the product has a hard performance ceiling** — **High**. **Shallow (architecture).**

`src/engine/equations.js` builds a cached AST; `src/engine/integrator.js` tree-walks it for every variable, every RK4 sub-stage, every step. Measured on the synthetic stress model (50 stocks / 100 flows / 200 auxiliaries, 40,000 steps): **~11,000–13,500 ms against a 2,000 ms target — a 5–6× miss**, the single documented failing performance target in the repository (`docs/performance-envelope.md`). Realistic small models run at ~27,000 steps/s; the pathways-scale model sits around ~3,000 steps/s. The cost is ~36M `evalNode` calls.

This is not a micro-optimisation. It caps the product: a 10-run sensitivity sweep on a mid-size model takes minutes; Monte Carlo at 300 runs is unusable; nothing larger than a few dozen stocks is explorable. Berkeley Madonna *compiles* equations and is the speed benchmark in the field; Vensim runs models two orders of magnitude larger. The August cycle explicitly deferred this ("compiling equations to JS closures … documented as a separate engine-architecture project, out of scope") — it is now the binding constraint on everything above it.

Fix: compile each AST to a JS closure once per model (build a source string and instantiate it in the Worker), keeping the no-`eval` guarantee intact by construction — the compiled closure is generated by Loop's own code, not authored by the user, and the *model* still never supplies source text. Target 10–50×. Everything in §2.4 and §2.5 gets cheaper once this lands. **Effort L.**

**[CA-02] Integration-method coverage is narrow, and the RK4 order reduction is a footnote rather than a documented property** — **Medium**. **Shallow.**

Loop offers Euler and RK4. Vensim offers Euler, RK2, RK4 **and adaptive** stepping; Berkeley Madonna offers multiple stiff-system solvers; Insight Maker and Stella offer Euler + RK4. More importantly, all delay state — `DELAY1/3/N`, `SMOOTH`, `DELAY_FIXED`, and the stateful `TREND`/`FORECAST`/`NPV`/`SAMPLE_IF_TRUE` — advances by **Euler even under RK4** (ADR-002). The engine does emit a run warning, which is correct and honest, but nothing tells the modeller *how much* accuracy they have lost, and there is no adaptive step to rescue stiff delay-heavy models.

The field's norm is to document time-step guidance and offer a method choice proportionate to stiffness. Fix: expose RK2, add an optional adaptive step-size controller, and surface the delay-order reduction as a first-class property in the run metadata (it is currently a string warning buried in `meta.warnings`). **Effort M.**

### 2.2 Units & dimensional rigor

**[CA-03] Units are *checked* but never *converted*; there is no dimensional algebra and no unit ontology** — **High**. **Shallow.**

`src/engine/units.js` parses unit strings into symbol/exponent maps and flags intra-equation mismatches (`W7`). The August cycle closed the flow-vs-stock/time check and unit synonyms. What remains missing is the part that makes dimensional analysis worth having:

- **No conversion.** `month` and `year` are unrelated symbols; `people` and `person` are synonyms but not a unit with a conversion factor. ADR-005 scopes conversion out; `docs/capability-register.md` still records the capability as "Partial — symbolic only".
- **No dimensional algebra.** `inferUnits` compares, it does not multiply and divide. A rate's units cannot be derived from a stock's units and the time unit, so the flow↔stock check stays a *warning* rather than a definitional relationship.
- **No unit registry.** A professional modeller expects `person`, `person/month`, `$/MWh`, `GW`, `tonne`, `quarter` to be *known* symbols with known conversion factors, not free text.

The 2026 field comparison weighted this explicitly: *"a reviewer is more likely to reject a model on a units error than on an unpolished chart"*, and rated Vensim, Stella, Powersim and Insight Maker all as having units checking. **This is the single most-cited reason trained modellers do not trust web SD tools.** Loop has already built the hard half — the symbolic parser — and discards the value.

Fix: a unit registry with conversion factors; dimensional algebra over the AST (`×` combines exponents, `÷` subtracts, `^` scales); derived flow units from stock units ÷ time unit, promoted from warning to error where the model declares both; time-unit conversion inside `calendarTime.js` (which already has `DAYS_PER_UNIT`). **Effort M-L.**

### 2.3 Analysis & analyst tooling

**[CA-04] No policy or scenario optimiser — the field searches, Loop only calibrates** — **Medium**. **Missing.**

Loop has Nelder–Mead **calibration** (`src/engine/calibrate.js`): fit parameters to data. It has **no optimiser**: nothing searches a policy or scenario space for the combination that maximises a stated objective. The 2026 field review lists "Policy optimization and scenario search" as a distinct core capability, present in Vensim (OptQuest), AnyLogic (optimization experiment type), Insight Maker (built-in optimizer) and Analytica (Optimizer edition). This is the natural next step after calibration — "now find the intervention that best hits my target" — and the scenarios table (`sd_scenarios`) plus the sweep infrastructure are already in place to be searched.

Fix: an objective function over goal outcomes (or a chosen output statistic), a search over constant ranges using the existing `applyOverrides` + `runBatch` + `calibrate.js` machinery, and a ranked result list. **Effort M-L.**

**[CA-05] Loop dominance refuses subscripted models — the flagship analysis does not run on arrayed models** — **Medium**. **Shallow.**

`computeLoopDominance` returns `unsupported: 'subscripted'` for arrayed models. Since ADV-05 (loop dominance) is the most distinctive analysis in the product, and arrays are a common way to build large models, this excludes exactly the users the analysis is most valuable to. The scoring is per-variable attribution (`|Δz_input| / Σ|Δz|`), which extends to per-element attribution with modest work.

Fix: score per element, aggregate to element groups, and report dominance per dimension. **Effort M.**

**[CA-06] Causal tracing is one hop; there is no causes/uses tree, no causal table, no delay marking on the canvas** — **Medium**. **Shallow.**

`src/engine/causalTracing.js` provides `findDrivers` / `findUses` — the immediate one-hop drivers of a variable, surfaced as a causes strip. Vensim 10.4 (Oct 2025 → 10.5, May 2026) **redesigned its causal tracing tool** into a tree view, and added exportable **causal tables**, **delay marking and colours**, and **arrows that carry comments and sketch comments** (release notes for Vensim 10.4.X–10.5.X, vensim.com). The redesigned tool is the field's current best answer to "why did this happen?", and it is roughly a generation ahead of a one-hop strip.

Fix: recursive causes/uses tree with expandable depth; a causal table export (variables × drivers × polarity, with the inferred polarity from ADR-034 folded in); delay marks on causal links (ADR-031 2G4 is partial). **Effort M.**

**[CA-07] No model-level assertion or test-suite feature** — **Medium-High**. **Missing (and an opportunity, not just a gap).**

Loop evaluates `goals` (final/mean/peak/always/never against a target) and runs an extreme-conditions battery (`src/engine/extremeConditions.js`). Neither is a *test*: a goal says "customers should exceed 1,000", an assertion says "customers must never exceed 1,000" and **fails the run**; a battery says "drive each constant to zero and see if anything breaks", but the results are not retained, named, or re-checkable. There is no way to say *"this model's behaviour at week 12 must stay within 3% of this stored series"*, and no way to know whether an edit broke the model.

No competitor offers this either — Vensim's Reality Check is a structural/unity gate rather than a regression suite, and Insight Maker's constraints are single-assertion checks. This is a **moat opportunity, not a parity gap**: a model that carries its own assertions, run in CI on every save and on every import, is a genuinely new professional practice and fits the "audit" wedge (ADV-03) perfectly. Loop already has the comparison machinery (`compareEmpiricalData`), the goal evaluator (`goalsEvaluation.js`) and the run record with an immutable snapshot.

Fix: extend `goals` with an `assertion` kind (fails the run, with the violating time step and element), add a stored expected-behaviour fixture set per model, and surface a green/red model-test report in the Run tab and in the MCP surface. **Effort M.**

### 2.4 Model building & authoring

**[CA-08] No molecule / multi-variable structure library** — **Medium**. **Shallow.**

`src/engine/equationPatterns.js` provides 11 single-equation templates and `visual-designer/patterns.js` inserts 2-node CLD scaffolds. `src/data/referenceModels.js` ships 9 complete models. Between those sit the *middle layer* that the field calls molecules: aging chains, supply line with WIP, workforce-with-training, price-setting, capacity acquisition. Vensim ships **Molecules** (Hines, v2.02) as a collaborative modelling effort; Stella ships **Assemblies**; AnyLogic ships domain libraries.

The insertion mechanics are ~80% there — sub-model duplicate with wiring remap (ADR-024) already does the hard part — so this is mostly authoring content, not engineering. It was deferred from the August cycle (FN-17, Phase 5 backlog) and remains the highest-value *authoring* item. **Effort M.**

**[CA-09] No macros, no user-defined functions, no scripting** — **Medium**. **Missing.**

The equation language is closed: 43 builtins, no user extensions. Insight Maker supports **user-created macros and functions plus imperative, functional and object-oriented programming** and an in-page JavaScript Action API; Vensim supports macros and external functions (C, Visual Basic, Delphi, Excel) in the DSS edition. This is the escape hatch that makes a general-purpose tool general-purpose, and it is the main reason power users leave a no-code environment.

Fix (scoped): a macro namespace — user-defined named expressions over model variables, expanded at parse time — plus a small, sandboxed expression subset for conditionals. Full scripting is not the goal; *user-extensibility without a code editor* is. **Effort M-L.**

**[CA-10] No live co-editing and no presence** — **Medium**. **Missing.**

ADR-011 explicitly scoped collaboration to Phase A: named access control, no live co-editing, no CRDT/OT, no presence. Loop's answer to concurrent editing is optimistic concurrency (ADR-023) with a conflict dialog that auto-checkpoints the losing side — which is *good*, and better than nothing, but it is not co-authoring. Insight Maker offers "Enable Shared Editing" and works collaboratively in browsers. Stella/Vensim are desktop tools where this has never been a feature, so Loop's gap here is against the one free competitor, not against the incumbents.

Fix: presence avatars and live cursor/selection first (cheap, most of the perceived value), then a CRDT for the model document. **Effort L for real co-editing; S-M for presence.**

### 2.5 Interchange & data connectivity

**[CA-11] Closed world: no Excel, no external data source, no live data** — **High**. **Missing.**

The only data paths in are CSV (`DataPointsEditor`, `ReferenceModeCurveEditor`, table x/y, definitions CSV) and pasted/imported JSON. There is no `.xlsx` import or export, no connection to a spreadsheet workbook, no database or API source, no live/streaming data. The field's baseline:

| Tool | Data connectivity |
|---|---|
| Vensim | Excel (`.xlsx`) import/export, VDF datasets, "load a model as a dataset", MCMC sample & stats files via the dataset manager (10.4 release notes) |
| Powersim Studio | Excel, relational databases, SAP |
| AnyLogic | Excel, JDBC, REST |
| Insight Maker | real-time sources, JavaScript Action API |
| **Loop** | **CSV only** |

This is a high-severity gap because it is a *daily-use* friction, not a feature: a modeller who works in Excel cannot bring their data in without a manual export-and-reformat step, and cannot take results back to Excel without a CSV. **Effort M-L.**

**[CA-12] No code-first exit and no programmatic run API** — **Medium**. **Missing.**

There is no Python export, no "run this model from a script", and no HTTP endpoint. The code-first layer of the field is real and growing: **PySD** transpiles Vensim and XMILE models into Python modules for use in data-science pipelines; **BPTK-Py** does the same for XMILE and adds a native Python SD/ABM DSL; **Simulink** dominates where SD sits beside control engineering. The 2026 review noted the trend: *"several tools also support translating a model into Python directly, which lets a modeler apply machine learning and big data tools to SD output."*

Loop's MCP server (ADV-01) is a partial answer — it *is* a programmatic API over the engine — but it is agent-shaped and folder-shaped, not library-shaped. Fix: an HTTP run API (POST a model, get results) and a Python/JS export path, reusing the MCP's `format: "json"` result shapes. **Effort M.**

**[CA-13] XMILE export is asymmetric with import** — **Low-Medium**. **Shallow.**

Import supports 1-D arrays and `exceptEquations` (ADR-037); export rejects 2-D arrays and per-element equation overrides, and 1-D `exceptEquations` is still rejected on export (accepted in the August cycle as a documented asymmetry, still open). The result is that a model imported from Vensim or Stella may not be exportable back. **Effort S-M.**

### 2.6 Publishing, collaboration & the deliverable

**[CA-14] There is no way to publish a working simulator** — **High**. **Missing.**

This is the largest **commercial** gap in the assessment, distinct from the technical ones.

| Tool | Publishing |
|---|---|
| Vensim DSS / Professional | Web publishing **with data** and **dashboards** (10.4 release notes); DSS has a built-in HTTP server for testing web-published models |
| Stella Architect | Publishes through **isee Exchange** — the strongest publishing layer in the field; free **isee Player** for stakeholders |
| Insight Maker | Share by link; **embed the model in a web page**; shared editing; access control |
| Powersim Studio | End-user tools to share a running model; developer tools to build web applications on top of a model |
| AnyLogic | **AnyLogic Cloud** — run and share models online, with dashboards |
| **Loop** | **Nothing.** The `/shared/run/:id` route was removed in ADR-019 and never replaced. Live Parameter Sliders exist but only inside the author's account. |

The consequence is concrete: a consultant who builds a model in Loop has no way to give a client something to play with. The rest of the product's value — the evidence trail, the fit metrics, the dominance analysis — is invisible to a non-technical stakeholder. Vensim's "Model Reader" (a free viewer for published models) and isee's free Player are both explicitly built to solve this; Loop has the equivalent of a Model Reader already (the view-only visitor mode with "Make a copy", added in the October cycle) and is not using it.

ADR-019 removed the route because it was non-functional, and it was right to remove it. The recommendation here is to reintroduce public sharing as a deliberate first-class feature, built on the same foundations — not to resurrect the dead route.

Fix: a published-model route with a stable URL, the live sliders, the charts, and a read-only "copy this model" action; a lightweight embed mode; optional dashboards. **Effort L.**

**[CA-15] The report product exists but is unreachable; there is no documentation product and no PDF** — **High**. **Shallow / missing.**

`src/reports/reportGenerator.js` exports `generateReport(model, result, experimentConfig, runMeta)` and builds a competent 7-section HTML report — model summary with embedded canvas PNG, experiment configuration, results with goal status, narrative, statistical notes, AI recommendations, and run provenance. **Nothing in `src/` calls it.** (`grep -ri "generateReport|reportGenerator" src` returns only the definition and one unrelated comment.) `DEPLOYMENT.md` §10 lists this as a known gap.

Alongside it:

- **No PDF export.** `.docx` was dropped in Sprint S6 over a Vite bundling incompatibility; HTML + browser print is the workaround. The professional deliverable is a PDF.
- **No model documentation tool.** Vensim 10.4 shipped a **completely redesigned document tool**; Insight Maker has "storytelling"; the August cycle's FN-22 (a per-variable listing enriched with evidence backing) is still in the Phase 5 backlog.
- **No standalone diagram export.** `canvasExport.js` produces a PNG used only *inside* the report. There is no user-facing "download the diagram" button, and no SVG.
- **No version diff UI** ("what changed between v3 and v7", FN-27, still open).

For consultancy, regulatory and academic work, documentation *is* the deliverable. **Effort M.**

**[CA-16] No community or library loop** — **Medium**. **Missing.**

Vensim ships a sample-models explorer (new in 10.4), isee runs the isee Exchange directory of published models, Insight Maker has a public gallery, Powersim has a user community. Loop has 9 reference models, a Templates tab, and a Public Models tab in the library — but no way to publish a model *as a template*, no fork-and-rate, no gallery, no attribution. There is no network effect, and no reason for a modeller to publish rather than keep a model private.

Fix: "Publish as template" from the library (sharing a model without sharing its data), fork-from-public, model cards, and a public gallery. **Effort M.**

### 2.7 Platform, performance & product hygiene

**[CA-17] Documentation and product hygiene have drifted from the code** — **Medium**. **Shallow.**

Four specific, verifiable drifts — all of them visible to a trained user who reads the docs:

1. **`docs/capability-register.md` is stale** — status date **August 2026**, refreshed through Sprint S22. It predates SAVEPER, INITIAL TIME, `.mdl` import, 1-D arrayed XMILE, subscript aggregation, arrayed overrides, polarity inference, calibration, loop dominance, causal tracing, reality checks, LHS Monte Carlo, tornado ranking, saved-run comparison, uniflow enforcement, conservation-safe stocks, and "Excel or Loop?". It still records units checking as "Partial — symbolic only" (accurate) and collaboration as Phase A (accurate) but is silent on most of what shipped.
2. **"Reproduce Run" is promised and absent.** `docs/readiness-gate-S7.md` and the Sprint S2 notes both describe a Reproduce Run feature. `grep -ri "Reproduce" src` returns **no matches**. The determinism guarantees exist (ADV-09); the affordance does not. R2 (Reproducibility) is claimed in the readiness gate on the strength of a feature that is not in the code.
3. **Dead run-record columns.** `sd_runs.notes` and `sd_runs.archived` are selected in `src/db/models.js:211` and updatable at `models.js:242`, but the only UI call to `updateRun` passes `run_label` (`src/ui/execute/HistoryPanel.jsx:116`). There is no run-notes editor and no archive action, so `archived` is always `false` and `notes` is always `''`.
4. **Run retrieval is capped at 50** (`src/db/models.js`, `getRuns`), with no cross-model run search and no retention policy. `sd_runs` grows without bound and there is no way to find a run from three months ago.

Fix: refresh the register from the code; add the Reproduce Run button (the run record already carries everything needed — snapshot, seed, engine version, config); add run notes + archive; lift the cap or paginate; add a cross-model run search. **Effort S.**

**[CA-18] No CI for the app itself** — **Medium**. **Missing.**

The only workflow is `.github/workflows/mcp-bundle.yml`, which checks the published MCP bundle is current and runs the MCP end-to-end tests. There is **no workflow that builds the app, runs the engine/UI test suites, or deploys**. The test suite exists (≈3,079 tests per the October cycle log; UI suite 169 files / 2,024) and is well built — but it is not enforced on push. For a product whose entire claim is *numerical correctness and reproducibility*, an unenforced test suite is a credibility problem, not just a process one.

Fix: a CI workflow on push and PR — `npm run test:engine`, `npm run test:ui`, `npm run build`, plus the existing MCP check. **Effort S.**

**[CA-19] No offline, PWA or on-premise deployment story** — **Low-Medium**. **Missing.**

No service worker, no manifest, no offline mode (`grep -ri "manifest|serviceWorker|workbox" src` returns nothing), and no desktop or self-hosted build. Deployment is documented for Vercel, Netlify, Cloudflare Pages and plain static hosting — all of them still require the reader to have a Supabase account and a network. Some public-sector and consultancy users require on-prem or air-gapped deployment; Vensim, Stella and AnyLogic all ship as installable desktop applications that run entirely locally.

Loop's MCP server already runs 100% locally against model files — it is the seed of an offline story that the app itself does not yet have. **Effort M** (offline-first cache + local model store) to **L** (full on-prem build).

**[CA-20] The WCAG 2.1 AA accessibility audit remains deferred** — **Medium**. **Missing.**

Deferred since Sprint S7 and still open. Vensim states compliance with **Section 508** of the Rehabilitation Act, which is the US federal procurement bar, and publishes accessibility commitments. A public-sector or regulated-industry buyer will ask. Note that Loop has already done a lot of the hard work — `aria-pressed` on filter pills, `role="group"` on segmented controls, a high-contrast theme, a CVD-checked chart palette — but that work has never been audited or documented.

Fix: an audit against WCAG 2.1 AA, a remediation pass, and a published accessibility statement. **Effort M.**

---

## 3. Competitive feature matrix

Legend: ● = full · ◐ = partial/shallow · ○ = absent · ▲ = ahead of the field.

| Capability | Loop | Vensim | Stella | AnyLogic | Insight Maker | Powersim |
|---|:--:|:--:|:--:|:--:|:--:|:--:|
| Stock & flow modelling | ● | ● | ● | ● | ● | ● |
| Causal loop diagrams | ● | ● | ● | ○ | ● | ● |
| Integration methods | ◐ (Euler, RK4) | ● (Euler, RK2, RK4, adaptive) | ◐ | ○ | ◐ | ◐ |
| **Engine speed / large models** | **○** | ● | ● | ● | ◐ | ● |
| Arrays / subscripts | ● (multi-dim, per-element) | ● | ● | ● | ● | ● |
| **Units checking** | **◐** (symbolic only) | **●** | **●** | ○ | **●** | **●** |
| **Unit conversion** | **○** | **●** | ◐ | ○ | ◐ | ◐ |
| Monte Carlo | ● (LHS) | ● | ● | ● | ○ | ● |
| Sensitivity / tornado | ● (Spearman) | ● | ● | ● | ● | ● |
| Calibration to data | ● (Nelder–Mead) | ● | ● | ● | ◐ | ● |
| **Policy / scenario optimisation** | **○** | **●** | **●** | **●** | **●** | **●** |
| **Loop dominance over time** | **●** | ○ | ◐ (LTM) | ○ | ○ | ○ |
| Causal tracing depth | ◐ (one hop) | ● (tree, 10.4) | ◐ | ○ | ○ | ○ |
| Reality / extreme-condition checks | ● | ● | ◐ | ◐ | ● (constraints) | ◐ |
| **Evidence & assumption provenance** | **▲** | ○ | ○ | ○ | ○ | ○ |
| **Model assertion / test suite** | **○** | ○ | ○ | ○ | ○ | ○ |
| Structure library (molecules) | ○ | ● (Molecules) | ● (Assemblies) | ● (libraries) | ◐ | ◐ |
| Macros / user functions | ○ | ● | ◐ | ● (Java) | ● | ◐ |
| Excel / external data | ○ | ● | ◐ | ● | ● | ● |
| **Code-first export (Python)** | **○** | ○ (via PySD) | ○ (via PySD/BPTK) | ◐ (Java) | ◐ (JS) | ◐ |
| **Programmatic API (agent/CLI)** | **▲** (MCP, 12 tools) | ○ | ○ | ○ | ◐ (Action API) | ○ |
| Vensim `.mdl` import | ● | — | ○ | ○ | ● | ○ |
| XMILE import / export | ● / ◐ | ◐ / ◐ | ● / ● | ◐ | ○ | ○ |
| **AI model generation & elicitation** | **▲** | ○ | ◐ | ◐ (in-IDE chat) | ○ | ○ |
| **AI analysis of a run** | **●** | ○ | ○ | ○ | ○ | ○ |
| **Publish / embed a simulator** | **○** | **●** | **●** (Exchange) | **●** (Cloud) | **●** | **●** |
| Collaboration | ● (roles + CAS + copy) | ◐ (file-based) | ◐ | ◐ | ● (live) | ◐ |
| Version history | ● | ◐ | ◐ | ◐ | ● | ◐ |
| **Live co-editing** | **○** | ○ | ○ | ○ | **●** | ○ |
| Mobile / tablet | ● | ○ | ◐ | ○ | ◐ | ○ |
| Model documentation / report | ◐ (built, unreachable) | ● (document tool) | ● | ◐ | ● (storytelling) | ◐ |
| Free tier | ● (hosted) | ● (PLE, education) | — | ● (PLE, non-commercial) | ● (all) | ◐ (Express) |

---

## 4. What we can do better — the strategic reading

### 4.1 The positioning problem, stated plainly

Two of the three field leaders are free (Vensim PLE for education, Insight Maker in full). AnyLogic's Personal Learning Edition is free for non-commercial use. Loop is free and hosted. **Price is not a differentiator and cannot become one.**

Nor can feature parity. Vensim has 40 years of models, a 20-year optimisation engine, a Causal Tracing™ tool, Molecules, a document tool, an SDK, and peer-reviewed incumbency. AnyLogic has a Java runtime, a GIS stack, and agent-based modelling. Trying to out-count them is a losing strategy — and it is the strategy the August cycle's Phase 3 implicitly took ("engine parity with professional tools"), which was correct then and is now exhausted.

What nobody else has, and what Loop already has in some form:

1. **An agent-native engine surface.** MCP, 12 tools, JSON output, local model files. Any competitor could copy this in a quarter; none has. *Defend it and extend it.*
2. **A methodology-aware AI.** Not "write me a model" — "ask me one question at a time, in the style of Sterman or GMB, and build the model I actually mean, then check it." *Deepen it.*
3. **A provenance trail.** Evidence, assumptions, backing links, contested flags, staleness. *Productise it.*
4. **A trust layer the field has no equivalent of.** Deterministic analysis (dominance, fit, extreme conditions, drift, polarity) that the AI narrates but never invents. *This is the real technical moat: Loop's AI is grounded in deterministic findings, so its answers can be checked.*

That last point is the one to build the company on. Anyone can prompt a model. Loop can prove what the model did, why, and on what evidence — and that is precisely what the AI-native and regulated buyers need and what the incumbents cannot offer without rebuilding their whole stack.

### 4.2 The three moves

**Move 1 — Fix the trust layer (4–6 weeks, mostly small).** Units with conversion and dimensional algebra (CA-03); surface the report and add PDF + diagram export (CA-15); Reproduce Run, run notes, archive, uncap the run list (CA-17); refresh the capability register (CA-17); a CI workflow that runs the suites (CA-18). *This is what earns the right to be taken seriously by a trained modeller, and it is the cheapest credibility available.*

**Move 2 — Open the agent platform and publish a simulator (4–8 weeks, mostly large).** Extend MCP with the missing verbs — `loop_trace_causes`, `loop_generate_document`, `loop_export_python`, `loop_search_models`, `loop_assert_model`, `loop_publish`, `loop_diff_versions` — and then ship a **hosted, OAuth-authenticated MCP** so an agent can work on models *in the cloud*, not just local files. Build the published-simulator route (CA-14) with an embed mode. *This is what converts capability into outcomes, and it is the one place a well-funded incumbent cannot simply out-build us.*

**Move 3 — Compile the engine (one quarter, the long pole).** AST → closures, 10–50× (CA-01); then RK2/adaptive stepping and a documented order-reduction property (CA-02). *Everything else gets cheaper after this lands, so start it first even though it ships last.*

### 4.3 What not to chase

- **Vensim feature parity.** You will lose that race and the prize is Vensim's existing audience.
- **GIS / spatial modelling.** Insight Maker's territory, low leverage for Loop's users.
- **Agent-based modelling.** AB Studio exists; **integrate** with it rather than rebuild.
- **Enterprise on-prem/desktop builds.** The field's enterprise is Vensim's; Loop will never out-distribute them, and the hosted product is the business model.
- **A generic-purpose equation language** (full scripting). The goal is *user-extensibility without a code editor* (CA-09), not a programming environment.

### 4.4 One warning

The repository now holds **38 ADRs** and a substantial deferred backlog — the August Phase 5 list (molecule library, model documentation, version diff, XMILE export completeness, god-component decomposition, the auth-token and prompt-fencing hardening items), plus `docs/roadmap-ideas.md`, plus the item this review adds (CA-01's engine compilation, a quarter of work currently with no home).

**Ownership is assigned; dates are not.** The October 2026 plan
([README.md](README.md)) names **Simon Parkinson** (`@sparky100`) as owner,
and every phase in it names one, so the plan itself is no longer unowned.
What remains open is **dates**: the phases carry effort estimates but no
schedule, and the backlog lists above are still unordered. The owner's call
on the order between phases (D11) is what turns effort into a schedule.

Before adding features, consolidate that backlog into a **dated, owned, sequenced plan**. The "not done" list has been growing at roughly the same rate as the feature list, and the *perceived* gap between what Loop claims and what Loop does is the single largest thing standing between it and a trained modeller's trust. The capability register being two months stale is the visible symptom; the cause is that no one owns the gap list.

---

## 5. Advantages — supporting detail

**ADV-01 · MCP server.** `mcp/src/tools.js` (12 tools: `loop_get_format`, `loop_list_models`, `loop_read_model`, `loop_validate_model`, `loop_run_model`, `loop_loop_dominance`, `loop_check_approach`, `loop_check_fit`, `loop_calibrate`, `loop_compare_scenarios`, `loop_sensitivity`, `loop_save_model`), plus a `build_model` prompt. The six analytic tools accept `format: "json"`. The tool logic holds no MCP code, so it is covered by the main Vitest suite (`tests/mcp/loopMcpTools.test.js`) and by an end-to-end stdio test (`mcp/test/e2e.test.mjs`). Caps: 200,000 steps per run, 2,000,000 per analytic call, 90 s calibration, 8 scenarios, 49 sweep runs. Models are plain JSON files in `~/Documents/Loop models`; nothing is sent to Loop's servers.

**ADV-02 · AI elicitation.** `src/ui/ai-designer/AIDesigner.jsx` (Describe: generate → validate-and-repair → quick test run → per-kind diff → Diagram preview → preserve user fields) and `src/ui/interview-designer/InterviewDesigner.jsx` (three strategies, convergence detection, resumable sessions in `sd_interview_sessions`). Grounded in deterministic findings, not free generation.

**ADV-03 · Provenance.** `model.evidence[]`, `model.assumptions[]`, `model.backingLinks[]` (target types: stock, flow, variable, causal_link, reference_mode, feedback_loop), `backingLinkSettings`, and the W10–W20 warning family including staleness and loop-centrality. Surfaced in the Draw inspector, the Define Evidence/Assumptions tabs, and the Evidence Coverage panel.

**ADV-04 · "Excel or Loop?"** `src/engine/approachAnalysis.js` — dependency graph from equations, iterative Tarjan SCC, scoring for loop structure, delay, nonlinearity, control passing and run behaviour; verdict plus reasons plus suggestions. Also exposed as `loop_check_approach`.

**ADV-05 · Loop dominance.** `src/engine/loopDominance.js` + `loopDominanceSummary.js` — per-loop share of the run in charge, phases, ranked list, user-named loops in `model.loopNames`, and `blockedBy` reasons for unscored loops.

**ADV-06 · Interchange.** `src/engine/mdlImport.js` (scalar Vensim `.mdl`, with `INTEG` net decomposition, `WITH LOOKUP` synthesis, control-variable capture) and `src/engine/xmile.js` (scalar + 1-D arrayed, with a real dialect translator in `xmileDialect.js`).

**ADV-07 · Engine discipline.** One parser, one AST, no `eval`/`new Function` in model equations, no `Math.random()` in `src/engine/` (both enforced by tests), 43 builtins, `bm-1`…`bm-10` benchmarks including a subscripted-array equivalence guard.

**ADV-08 · Validation.** `src/engine/validator.js` — 12 error codes (E1–E12) and 23 warning codes (W1–W23), plus the later flow-vs-stock/time and delay-time-unit checks.

**ADV-09 · Provenance of runs.** Immutable `model_snapshot`, `engine_version`, `prng_algorithm`, `base_seed`, `experiment_config`, `run_at`; `results`/`narrative_text`/`model_description_text` set-once; all enforced by `sd_runs_immutable_check()`. Reproducibility is a structural guarantee, not a feature — stronger than the field's default.

**ADV-10 · Mobile parity.** Mobile-specific work throughout: one-line scroll filter strips with edge fade (`SubModelFilterPills`), mobile-only explanations hidden, `MIN_ZOOM` 0.1 with a low-detail mode below 0.35, zen-mode exit on phones, `onlyRenderVisibleElements` on the read-only replay canvas.

**ADV-11 · Collaboration.** `sd_model_collaborators` with viewer/editor roles by email, `sd_is_collaborator()` under RLS, view-only visitors with "Make a copy", `row_version` optimistic concurrency with a conflict dialog that checkpoints both sides.

**ADV-12 · Grounded AI.** `src/llm/analysisGrounding.js` embeds already-computed deterministic findings (loops, dominance, leverage tiers, fit metrics, validator health, goal outcomes, sensitivity ρ) in every analysis prompt, and the prompts instruct the model not to re-derive them. **This is the property to protect above all others:** the AI explains the engine's findings rather than guessing at them.

---

## 6. Method, sources and limits

**Repository audit.** Three parallel read-only passes over the codebase: (a) features, docs, ADRs and deferred scope; (b) engine, analysis modules, validation codes, benchmarks, MCP surface; (c) data model, collaboration, AI, interchange, exports, run history, deployment, integrations. Findings were cross-checked against the code before inclusion; every claim in this document carries a file path or a command.

**Competitive sources** (accessed 2026-10-20):

- Vensim product overview and 10.4.X–10.5.X release notes (vensim.com) — Causal Tracing redesign, document tool, web publishing with data and dashboards, MCMC/dataset manager, sample-models explorer, PLE+ toolset editing, DSS HTTP server.
- Vensim editions and pricing, and the field comparison by Analytica / Lumina Decision Systems, 12 October 2026 (analytica.com) — feature and pricing tables, 8 product reviews, selection guide, and the observation that units rigor outweighs interface polish.
- Insight Maker feature documentation (insightmaker.com/docs/features) — free and open source, SD + ABM in one environment, units, vectors, ghosting, live simulations, sensitivity, optimizer, macros, imperative/functional/OOP scripting, spatial and network geography, storytelling, loop identification, constraints, CSV export, embed, shared editing, access control, Action API.
- AnyLogic product pages and `anylogic.help` — multimethod modelling, AnyLogic Cloud, GIS, parameter-variation and optimisation experiment types, Personal Learning Edition.
- isee systems (Stella) product and isee Exchange pages — Architect publishing layer, free Player, XMILE contribution.
- Vensim "Modeling with Molecules" (Hines, v2.02) and the arXiv compositional-modelling paper on molecules.
- 2026 review prices: Vensim PLE free (education), PLE+ from $169, Professional from $1,195, DSS from $1,995; Stella from ~$509/yr; AnyLogic Professional ~$12,390–18,990/yr; Powersim Studio from ~$3,000; Insight Maker $0; GoldSim from ~$1,050/yr; Analytica free edition (101 objects), Professional $1,000–2,500.

**Limits of this assessment.**

- Prices and some feature claims are second-hand from a single published comparison. That source states its authors work for a competing vendor; its per-product claims were cross-checked against vendor pages where possible, and where they conflict the vendor page was preferred. **Re-verify pricing before it appears in any external material.**
- Vensim's current XMILE import/export status was not confirmed from Ventana's own documentation in this pass; Vensim has historically documented XMILE support, and the field comparison records it as "not documented" rather than absent. **Treat Loop's XMILE advantage as unverified.**
- No competitor was installed or run. All comparative statements are from documentation and published comparisons.
- AI feature comparisons are as of the vendors' public pages in October 2026. AnyLogic in particular is moving fast on AI (its AI Assistant and the 2026 conference's "LLM-Powered Agentic" work); **re-check before quoting the AI row of the matrix externally.**
- Competitive position is a snapshot. The AI row in particular will age in months.

**What was not assessed:** pricing strategy for Loop itself, unit economics, marketing and positioning execution, the sibling apps (Flow, Lens, Compass) and cross-app strategy, accessibility audit execution, and the legal/licensing position of the XMILE standard and Vensim's `.mdl` format.

---

*Companion document: [README.md](README.md) — synthesis, decision register and remediation plan.*
