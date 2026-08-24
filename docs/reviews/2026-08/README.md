# SD Studio — August 2026 Review Cycle: Overall Assessment & Remediation Plan

Reviewed at commit `2e2a7ad` (post-PR #112). This review cycle produced three detailed, evidence-based reports plus this synthesis. **No code was changed** — this is a plan for remedial action.

| Report | Findings | Scope |
|---|---|---|
| [ux-review.md](ux-review.md) | UX-01 … UX-41 | UX expert review of the UI, including SD-notation conventions, icon/symbol standardisation, ease of use, accessibility |
| [functionality-review.md](functionality-review.md) | FN-01 … FN-30 | Implemented functionality benchmarked against Vensim DSS/PLE, Stella Architect, Powersim, Insight Maker |
| [code-review.md](code-review.md) | CR-01 … CR-42 | Correctness, architecture-contract compliance, security, error handling, performance, testing |

---

## 1. Overall assessment of the app

**Verdict: a genuinely impressive, unusually disciplined product for its stage — competitive with commercial SD tools in model-building and ahead of them in AI-assisted elicitation and evidential provenance — but with a cluster of engine edge-case defects, a broken headline test command, and a diagram notation that departs from SD canon in ways that will cost it exactly the trained practitioners it targets.**

### Strengths (keep and protect)

- **Engineering culture is well above typical for a product of this size.** An explicit architectural contract (Claude.md) with a three-directory separation that is essentially honoured; 30+ ADRs; a capability register that is honest about what is shallow vs supported; benchmarked engine scenarios (BM-1…BM-10); a determinism guarantee (seeded PRNG, immutable run records with engine version and seed, enforced by DB triggers) that is *stronger than any mainstream competitor's default*. Engine tests: 560/560 pass; benchmarks: 12/12.
- **The differentiators are real.** The evidence/assumption/backing-links provenance layer (ADR-017/018), the three-strategy AI interview elicitation with convergence detection, and the AI Designer's validate-and-repair loop have no equivalent in Vensim or Stella. Rename propagation, the cascade-aware delete dialog, the drop-on-canvas connect flow, and the save-conflict auto-backup are state of the art (UX-22, UX-37).
- **Security posture is sound.** No `eval`/`new Function` in equation parsing, no `dangerouslySetInnerHTML`, LLM keys server-side, RLS hardened with immutability triggers. The findings in this area (CR-26/27/28) are refinements, not holes.
- **The novice-facing design intent is coherent.** Plain-language vocabulary, guided add flow, one-shot hints, plain-language parse errors, a colour-blind-validated chart palette and high-contrast theme.

### Weaknesses (the risk clusters)

1. **Engine trust gaps at the edges.** The core integrator is solid, but a Critical bug (CR-01: `IF_THEN_ELSE` evaluates both branches, so the *documented* division-by-zero guard still crashes the run) plus silent divergences from documented behaviour (CR-04/FN-03: `DELAY_FIXED`'s initial argument ignored, all delays forced to 0-init; CR-07: delay argument errors coerced to 0; FN-04: the `biflow` flag is inert; CR-10: stochastic draws inside RK4 sub-stages) mean a Vensim-literate user importing or writing standard idioms will hit wrong numbers or crashes and — worse — sometimes won't know. For a product whose standard is "R1 Numerical Accuracy", this cluster is the top priority.
2. **The quality gate is broken.** `npm test`, the documented all-tests command, fails 314 tests spuriously (CR-35 — UI tests run without jsdom), and 4 real UI test failures sit at HEAD (CR-36). Until this is fixed, nothing else can be safely verified.
3. **SD notation departure.** Flows drawn as circles rather than pipe-and-valve, no cloud sources/sinks, pipes nearly indistinguishable from causal links (UX-01/02/03). The stock-flow distinction — the heart of the methodology — is not visually privileged. Combined with a half-forked vocabulary (UX-23: Stock→"Amount", but "Flow"/"Polarity" stay jargon; internal inconsistencies), the app is paradoxically hardest to read for people with prior SD training.
4. **Correctness-adjacent UX traps.** The Inspector rename bypasses rename propagation and silently corrupts equations (UX-19); per-keystroke undo can evict the structural change a user needs to recover (UX-18); "✓ Run saved" can display for a failed save (UX-34/CR-16).
5. **Missing analyst-grade tooling.** No calibration/optimisation, no loop-dominance analysis, no `.mdl` import, no SAVEPER, thin builtin/distribution library (FN-01/02/11/12/20). SD Studio is currently a very good *builder's* tool; these are what make it an *analyst's* tool.

### Strategic view

The product's moat is the AI + provenance layer; its exposure is credibility with trained modellers. The remediation sequence below is therefore ordered: first make the promises already made true (tests, engine edge cases, silent-failure UX), then speak the community's visual and verbal language, then close the analyst-tooling gap that determines whether SD Studio can displace, rather than merely accompany, Vensim/Stella.

---

## 2. Decision register (resolved 2026-08-23)

Product-level decisions the reviews left open, now resolved with the product owner. These bind the plan below.

| # | Decision | Resolution | Affects |
|---|---|---|---|
| D1 | Terminology | **Revert to canonical SD terms** — Stock, Auxiliary, Table Function, Subscript, Sector. The plain-language fork felt unnatural and was only half-applied. Keep the plain-language *explanations* in hints/tooltips (e.g. "Stock — a quantity that accumulates over time"); fix the internal inconsistencies ("Fixed value", stale "Table Functions") in the same pass. | UX-23, UX-13 |
| D2 | SD diagram notation | **Adopt full classic notation** — pipe-and-valve flows, cloud sources/sinks at model boundaries, heavy straight pipes visually distinct from thin curved causal links. Needs a design note/mockups + ADR before implementation (touches auto-layout). | UX-01/02/03/04/05 |
| D3 | Delay semantics | **Match Vensim/Stella** — initialise delays to the input's initial value, honour `DELAY_FIXED`'s initial argument, support variable delay times. Existing models with delays will shift slightly; note in release notes. Past run records keep their `engine_version` so historical results stay explainable. | CR-04, FN-03 |
| D4 | Save model | **Autosave** — debounced background saves with a visible "Saved · Nm ago" status; the existing conflict dialog covers concurrent edits; "Save Version" remains the explicit checkpoint. | UX-20 |
| D5 | Product name | **Deferred** — "Loop" (UI) vs "SD Studio" (repo/docs) stays open; docs should acknowledge both names until settled. | UX-25, CR-42 |
| D6 | ResultsMetricCards tests | The old tests were right: small nonzero values display in exponential notation, not "0". Restore the behaviour; don't rewrite the tests. | CR-36 |
| D7 | Uniflow/biflow | **Enforce** — clamp non-biflow rates at zero with a run warning (Stella semantics) rather than removing the flag. | FN-04 |
| D8 | nonNegative stocks | **Conserve** — constrain outflows before integration rather than documenting the mass leak. | FN-05 |
| D9 | IF_THEN_ELSE | Lazy evaluation of the taken branch (with parse-time delay keying first). Strictly a fix — documented guards start working. | CR-01, CR-11 |

## 3. Consolidated remediation plan

Findings that surfaced in more than one review are merged here (e.g. UX-34 ≡ CR-16; UX-15 ≡ CR-20; CR-04 ⊂ FN-03; CR-03 ⊂ FN-06; UX-25 ≈ CR-42 naming; UX-31 ⊂ CR-41). Effort: S ≤ 1 day, M ≤ 1 week, L = multi-week.

### Phase 0 — Restore the quality gate (days)

Prerequisite for verifying everything else.

| Action | Findings | Effort |
|---|---|---|
| Fix `npm test` environment config (jsdom for `tests/ui/**`) | CR-35 | S |
| Resolve the 4 failing ResultsMetricCards tests (decide: regression or new spec) | CR-36 | S |
| Stub Supabase env for the 3 crashing suites; lazy-init the client with a config-error screen | CR-29 | S |
| Delete the five dead legacy editor tabs (which contain a live rename bug) | CR-20 / UX-15 | S |
| Fix the clamp-warning dedup string mismatch | CR-02 | S |

### Phase 1 — Engine & data-integrity correctness (1–2 sprints)

| Action | Findings | Effort |
|---|---|---|
| Lazy-evaluate `IF_THEN_ELSE` (and AND/OR), moving delay-call keying to parse-time AST ids first so lazy eval can't re-key delay state | CR-01 + CR-11 | M |
| Validator catches stock initials referencing auxiliaries/flows; then support dependency-ordered initial evaluation | CR-03 → FN-06 | S then M |
| Honour `DELAY_FIXED` initial arg; initialise DELAY1/3/SMOOTH to first input (Vensim semantics); un-freeze variable delay times or warn | CR-04 / FN-03 | M |
| Stop coercing delay/INITIAL argument errors to 0 | CR-07 | S |
| Number tokeniser: reject `1.2.3`, accept scientific notation; fix applyOverrides exponential-string emission | CR-05 + CR-06 | S |
| Guard `dt ≤ 0` / non-finite step counts in `runModel` | CR-09 | S |
| Table interpolation: validate/sort x-points, fix discrete boundary | CR-08 | S |
| Freeze stochastic draws across RK4 sub-stages (or force Euler with noise) | CR-10 | M |
| Route Inspector rename through `renameVariableEverywhere` (buffered field) | UX-19 | S |
| Coalesce text edits in undo history; raise cap for structural ops | UX-18 | M |
| Fix Ctrl+Shift+Z redo; exempt form fields from the global Ctrl+Z listener | CR-15 | S |
| Truthful save states: run-record saves report success only on success, visible failure banner | UX-34 / CR-16 | S |
| Memoise `validateModel` + dirty check in ModelDetail (per-keystroke full-model validation today) | CR-32 | S |
| Fix version-restore losing `id`/`is_public`/`is_locked` | CR-17 | S |
| Fix SSE chunk-boundary token loss in the LLM stream client | CR-19 | S |
| Fix AI-prompt crash on subscripted outputs | CR-13 | S |
| Enforce or remove the `biflow` flag (clamp uniflows with warning) | FN-04 | S |
| Conservation-safe `nonNegative` stocks (constrain outflows pre-integration) | FN-05 | M |

### Phase 2 — SD notation, vocabulary & UI standardisation (1–2 sprints, parallelisable with Phase 1)

> Execution-level detail — PR breakdown (2A–2G4), enumerated terminology checklist, icon replacement inventory, autosave mini-spec, and the SD-notation design spec D2 requires — lives in **[phase-2-plan.md](phase-2-plan.md)**.

| Action | Findings | Effort |
|---|---|---|
| **SD notation workstream**: valve-on-pipe flow rendering, cloud sources/sinks at model boundary, visually distinct heavy/straight pipes vs thin/curved causal links, delay marks on links, optional R/B loop labels on canvas | UX-01, UX-02, UX-03, UX-04, UX-05 | L |
| **Terminology glossary pass**: one label per concept, "(also called stock)" bridges everywhere, fix stale "Table Functions"/"Fixed value" labels; consider a "classic SD terminology" toggle; settle "SD Studio" vs "Loop" naming | UX-23, UX-13, UX-25 / CR-42 | M |
| **Icon consolidation**: finish migration to `Icon.jsx` (undo/redo, gear, transport, duplicate, cloud, pin), fold in `headerIcons.jsx`, retire emoji/typographic glyphs, disambiguate ✕ (close) vs trash (delete) vs chevron (collapse), stop "▶" doing double duty | UX-06, UX-07, UX-08, UX-09, UX-10 | M |
| **Accessibility sweep**: keyboard-operable polarity toggle + link editor, menu roles/arrow keys in ContextMenu, aria-labels on all icon buttons, `:focus-visible` rings on inputs | UX-28, UX-29, UX-30, UX-32 | M |
| **Colour semantics**: dedicated hue pair for polarity/loop classes (stop reusing danger/success), themed CVD-safe replay heat ramp with legend | UX-24, UX-31 / CR-41 | S |
| **IA cleanup**: rename Results→Run History, de-duplicate tab names (Table/Flow/Design collisions), persist the guided-add "show all types" preference, unify layout controls under one labelled menu, replace native `alert`/`confirm` with the styled dialog shell, autosave with visible status | UX-11, UX-12, UX-14, UX-17, UX-20, UX-26 | M |
| **Charts**: units on axes/legends, mixed-unit handling, legend-order colour assignment, kind-encoding key | UX-38, UX-39, UX-40 | M |
| Remaining Low UX items (empty-state copy, goals discoverability, undo visibility, conflict-dialog button weight, Button primitive) | UX-16, UX-21, UX-27, UX-35, UX-36 | S each |

### Phase 3 — Engine parity with professional tools (2–3 sprints)

> Execution-level detail — PR breakdown (3A–3J), which folds in the still-open Phase 1 remainder (CR-05/06/07/08/10, FN-03's variable-delay-time third, FN-04/D7, FN-05/D8, FN-06's second half, plus CR-13/17/18/19 and UX-18) ahead of the parity rows below — lives in **[phase-3-plan.md](phase-3-plan.md)**. **All ten PRs shipped 2026-08-24** — per-PR status paragraphs and the completion note are in that plan.

| Action | Findings | Effort |
|---|---|---|
| SAVEPER / output save interval | FN-01 | S |
| Builtin library: TREND, FORECAST, NPV, DELAY N/SMOOTH N, initial-value variants, lognormal/triangular/Poisson/exponential draws | FN-02, FN-13 (distributions) | M |
| Table extrapolation modes | FN-07 | S |
| INITIAL TIME (non-zero start) | FN-23 | S-M |
| Flow-vs-stock/time unit consistency check + unit synonyms | FN-10 | M |
| Subscript aggregation (SUM/MEAN/MAX), arrayed overrides in scenarios/sweeps | FN-08 | M-L |
| Unified model-health linter (aggregate scorecard; AST-based orphan check; validator subscript-contract fix) | FN-18 + CR-39 + CR-40 | S-M |

### Phase 4 — Analyst-grade differentiators (quarter horizon)

> Execution-level detail — PR breakdown (4A–4I), including the owner's widened FN-25 scope (baseline + saved-run comparison on the per-variable graphs and tables, not just one overlay chart) and the Phase 3 deferral pickups (RANDOM-family dialect mapping, WITH LOOKUP) — lives in **[phase-4-plan.md](phase-4-plan.md)**.

| Action | Findings | Effort |
|---|---|---|
| Parameter calibration against empirical data (Nelder-Mead over existing fit metrics, in the existing worker/batch infra) | FN-12 | M |
| Loop dominance analysis (Loops-That-Matter-style link/loop scores over the run) | FN-11 | L |
| Vensim `.mdl` scalar import + 1-D arrayed XMILE import; block broken 1-D XMILE export | FN-20 | M |
| Runtime causal tracing (causes strip, drill-down) | FN-14 | M |
| Reality-check assertion goals + one-click extreme-condition battery | FN-15 | M |
| Numeric comparison of baseline + saved historical runs on every results surface (overlay chart, per-variable graphs, data tables) | FN-25 (widened) | M |
| Equation-derived polarity inference (trustworthy R/B labels) + loop-detection edge-tracking fixes | FN-16 + CR-12 | M |
| Latin hypercube sampling + tornado sensitivity ranking | FN-13 | M |
| Ground AI-insight prompts in deterministic analysis outputs (loops, levers, fit, warnings) | FN-29 | S |

### Phase 5 — Platform & polish (ongoing backlog)

| Action | Findings | Effort |
|---|---|---|
| Molecule/structure template library (aging chain, supply line, workforce…) | FN-17 | M |
| Model documentation report (per-variable listing enriched with evidence backing) | FN-22 | S-M |
| Version diff ("what changed between v3 and v7") | FN-27 | M |
| Table-function scenario overrides | FN-24 | M |
| XMILE export completeness (links, groups, saveper, WITH LOOKUP) | FN-21 | M |
| Decompose god components (VisualDesigner 2.9k lines, TableTab 1.3k); memoise canvas nodes | CR-21, CR-33 | L |
| Deduplicate PRNG/sampler implementations (or pin with a cross-implementation test) | CR-24 | M |
| Auth-token handoff via URL fragment; conditional Bearer header; fenced LLM prompt content | CR-26, CR-27, CR-28 | M |
| Contract/doc truth-ups (CLAUDE.md §3/§4, db comments), dead-code sweep, dependency refresh (dagre fork), remaining Low CR items | CR-22, CR-23, CR-25, CR-30, CR-31, CR-34, CR-38, CR-41, CR-42 | S each |
| Test coverage for worker, buildModel, tableInterpolation, and regression tests pinning every Phase 1 fix | CR-37 | M |

---

## 4. Suggested immediate next step

A single "Phase 0 + top of Phase 1" PR: CR-35, CR-36, CR-29, CR-20, CR-02, CR-03, CR-04, CR-09, CR-15, CR-16/UX-34, CR-32, UX-19 — all Small, all verifiable once `npm test` is green, and together they close the two contract-level promises currently broken (validation blocks runtime errors; the documented test command works) plus the highest-risk silent-corruption UX paths. CR-01 (+CR-11) follows as its own carefully-tested PR given its blast radius in the evaluator.

**Status: shipped 2026-08-24.** All twelve items above are implemented, each backed by new or updated tests, with `npm test` / `npm run test:engine` / `npm run test:ui` / `npm run bench` all green (130 files / 1837 tests). Two additional fixes surfaced only once `npm test` actually ran the full suite for the first time and are included in the same PR: an ambiguous text matcher in `ModelLibrary.create.test.jsx` (ModelLibrary's WelcomeModal and its Templates tab both matched `/Templates/`) and a missing `.env.test` (`tests/llm/apiClient.test.js` needs `VITE_SUPABASE_URL` to build a URL, independent of the lazy-init fix in CR-29). `vitest.config.js`'s fix uses Vitest 4's Projects API rather than the now-removed `environmentMatchGlobs` key.

**CR-01 + CR-11: shipped 2026-08-24 (follow-up PR).** `IF_THEN_ELSE` now evaluates only its taken branch (`src/engine/equations.js`'s `evalNode`) — the documented division-by-zero guard idiom, `IF_THEN_ELSE(denominator = 0, 0, numerator / denominator)`, no longer throws. Paired with CR-11 as planned: delay/INITIAL call sites now carry a `callIndex` assigned once at parse time (`createParser`) instead of being keyed by an evaluation-order counter, which laziness would otherwise have silently drifted (a delay call inside a not-taken branch is simply never reached that step). Verified by temporarily reverting the integrator-side fix and confirming the two new regression tests fail against the old scheme before restoring it — both catch it: one shows a live model producing a raw `53` (a mid-run state reset to the instantaneous input) instead of the correct smoothly-relaxed `~50.8`, the other shows `19.84` instead of the correct `20`. `npm test` / `test:engine` / `test:ui` / `bench` all green (130 files / 1844 tests).
