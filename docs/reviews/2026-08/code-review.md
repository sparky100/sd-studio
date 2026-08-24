# SD Studio Code Review — Findings Report

Reviewed at commit `2e2a7ad`. All findings cite code actually read; parser/integrator/validator behaviours marked *(verified)* were reproduced empirically with Node against the real engine source.

---

## 1. Correctness bugs — engine

**[CR-01] IF_THEN_ELSE evaluates both branches, defeating the engine's own recommended div-by-zero guard** — **Critical**
Evidence: `src/engine/equations.js:600` (`const a = args.map(arg => evalNode(...))` before the `switch`), `:606` (`IF_THEN_ELSE` picks from already-evaluated args), `:550` (`/` throws `Division by zero — ... Guard it, e.g. IF_THEN_ELSE(denominator = 0, 0, numerator / denominator)`).
*(verified)*: evaluating `IF_THEN_ELSE(X = 0, 0, 1 / X)` with `X=0` throws the division-by-zero error.
Impact: the exact guard the error message tells users to write still aborts the run. XIDZ/ZIDZ work, but the flagship conditional idiom (and every Vensim-style guarded model imported via XMILE) is broken; the error message actively misleads.
Remediation: make `IF_THEN_ELSE` (and ideally `AND`/`OR`) lazily evaluate the taken branch in `evalNode`, or change the error message to recommend XIDZ/ZIDZ. Lazy evaluation must keep delay-call keying stable (see CR-11) — resolve both together.

**[CR-02] nonNegative clamp warning dedup never matches → unbounded duplicate warnings** — **High**
Evidence: `src/engine/integrator.js:536-540` checks `warnings.includes("Stock 'S' clamped at zero")` but pushes `"Stock 'S' clamped at zero (nonNegative)"`; same suffix mismatch in the subscripted branch `:544-547`.
*(verified)*: a 10-step Euler run with one clamped stock returns `warnings.length === 10`, all identical.
Impact: a long run (dt=0.001 is allowed) accumulates hundreds of thousands of duplicate strings — memory bloat, bloated immutable `results` in `sd_runs`, and `src/llm/prompts.js:25-27` joins **all** warnings into every AI-insight prompt (token blow-up / request failure).
Remediation: compare against the exact string pushed, or use a `Set` of warned stock ids.

**[CR-03] Validator passes models that throw at runtime: stock initial equations referencing auxiliaries/flows** — **High**
Evidence: `src/engine/validator.js:87-96` (E5 blocks only *stock* references in initial equations); `src/engine/integrator.js:334` builds the initial scope from `{ TIME, ...constValues, __tableFunctions }` only — no auxiliaries/flows.
*(verified)*: model with stock initial `A * 2` (A an auxiliary) → `validateModel` returns zero errors, `buildModel(...).run()` throws `Variable 'A' not found in scope`.
Impact: violates the stated contract ("Errors block execution", CLAUDE.md §9); users get a raw runtime error instead of a validation message.
Remediation: add an E-level check that stock initials reference only constants/table functions (or evaluate initials in dependency order to support aux references, matching Vensim).

**[CR-04] DELAY_FIXED's documented third argument (`initial`) is silently ignored; all delays hard-initialise to 0** — **High**
Evidence: catalog signature `DELAY_FIXED(input, delayTime, initial)` at `src/engine/equations.js:170-173`; but `src/engine/integrator.js:448-449/465-466` pass only `dArgs[0], dArgs[1]` to `getOrCreateDelay`, and `:264-268` creates every delay with `createDelay(fnName, 0, T, dt)` — initial input hardcoded to 0 (`src/engine/delays.js:100-121` supports an initial that is simply never supplied).
Impact: `DELAY_FIXED(Shipments, 2, 100)` behaves as if initial were 0 — silent numerical divergence from the documented signature and from every reference SD tool; equilibrium-initialised models show a spurious startup transient.
Remediation: plumb `dArgs[2]` through as the initial buffer value; consider initialising DELAY1/DELAY3 to the first-evaluated input (or document the 0-init deviation in the FUNCTION_CATALOG text, not just a code comment).

**[CR-05] Tokeniser silently misparses malformed numbers; no scientific notation** — **Medium**
Evidence: `src/engine/equations.js:59-64` — digits+dots collected greedily, `parseFloat('1.2.3')` → `1.2`, `isNaN` check passes.
*(verified)*: `parseEquation('1.2.3')` → `{ok:true, value 1.2}`; `parseEquation('1e5')` → parse error.
Impact: a typo like `1.2.3` silently becomes `1.2` in a running model; `1e-7` style constants are rejected.
Remediation: reject multi-dot tokens (`s.split('.').length > 2`); add exponent support to the number token.

**[CR-06] applyOverrides can write unparseable stock initials (`String(value)` exponential notation)** — **Medium**
Evidence: `src/engine/applyOverrides.js:32` — `initialEquation: String(value)`; `String(1e-7) === "1e-7"`, which the parser rejects (CR-05). Monte Carlo feeds sampled values straight in (`src/engine/monteCarlo.js:37-44`).
Impact: a Monte Carlo or scenario run whose sampled stock-initial lands below ~1e-7 (or ≥1e21) fails with a confusing parse error for that run.
Remediation: emit a fixed-notation literal (`value.toFixed(...)`/`toPrecision` without exponent), or add exponent support to the tokeniser (preferred, fixes both).

**[CR-07] Delay/INITIAL argument errors silently coerced to 0** — **Medium**
Evidence: `src/engine/equations.js:567` `args.map(a => { try { return evalNode(...) } catch (_) { return 0; } })`; same for INITIAL at `:581`.
Impact: `DELAY1(Orders / Capacity, 4)` with `Capacity = 0` silently feeds 0 into the delay instead of surfacing the division error the same expression would raise anywhere else — inconsistent, silent numerical corruption.
Remediation: let argument evaluation errors propagate (the sentinel backward-compat path can keep its try/catch if needed).

**[CR-08] interpolateTable: no guard for duplicate/unsorted x-points; discrete-mode boundary off-by-one** — **Medium**
Evidence: `src/engine/tableInterpolation.js:14` — `(inputVal - xy[i].x) / (xy[i+1].x - xy[i].x)` divides by zero for duplicate x (NaN propagates to the run-killing non-finite guard); `:12-13` — at `inputVal === xy[i+1].x` the discrete branch returns `xy[i].y` (previous step's y) instead of the value at that breakpoint.
Remediation: validate/sort xyData at model build (validator currently never checks table data at all); use `inputVal < xy[i+1].x` for the discrete branch.

**[CR-09] No engine-side guard on dt ≤ 0 / non-finite stopTime → infinite loop in the worker** — **Medium**
Evidence: `src/engine/integrator.js:571` `nSteps = Math.round(stopTime / dt)` with no positivity check; validator E6 only checks `experimentDefaults.dt` (`src/engine/validator.js:127-131`), but `buildModel` merges arbitrary `config` over it (`src/engine/index.js:22`) with no re-validation.
Impact: a bad config (`dt: 0`) hangs the Web Worker forever (cancel works only because the UI terminates the worker).
Remediation: throw in `runModel` when `!(dt > 0) || !Number.isFinite(stopTime / dt)`.

**[CR-10] Stochastic terms re-drawn inside every RK4 sub-stage** — **Medium**
Evidence: `src/engine/integrator.js:452/469` pass `rng` into `evaluateEquation` for k1–k4 alike; `:600-613` evaluate the model 4× per step, so `NORMAL()/UNIFORM()` draw fresh noise per sub-stage. CLAUDE.md §5 specifies "Sample stochastic terms if enabled" as a distinct per-step stage.
Impact: RK4 over discontinuous noise is not a valid integration scheme (results depend on integrator internals, not just seed+dt); the long comment at `:586-594` documents draw-count coupling but not this.
Remediation: sample stochastic terms once per outer step (freeze draws across k1–k4), or force/recommend Euler when `stochasticTerms` is on.

**[CR-11] Delay/INITIAL state keyed by a fragile global call-counter** — **Low**
Evidence: `src/engine/integrator.js:413-414` (`delayIdx`, `initialIdx` reset per pass, shared across all variables), keys built at `:449/:466`. Comment at `:438-441` claims per-call-site stability, which holds **only** because evaluation is fully eager (no short-circuiting anywhere in `evalNode`).
Impact: any future lazy evaluation (the natural fix for CR-01) silently re-keys delay states mid-run, corrupting results. No test pins this invariant.
Remediation: assign delay-call indices at parse time (per-AST node ids), not evaluation-order counters.

**[CR-12] Loop detection can misclassify R/B with parallel edges and misses distinct same-node-set cycles** — **Low**
Evidence: `src/engine/loops.js:129-134` — `edges.find(e => e.to === to)` picks the *first* edge between a node pair; a stock→flow pair can carry both an implicit positive pipe edge (`:41`) and an explicit negative causal link, so polarity counting may use the wrong edge. `:108-115` dedupes cycles by node membership, collapsing genuinely distinct loops that share nodes; DFS-with-visited also doesn't enumerate all elementary cycles (not Johnson's algorithm).
Impact: wrong R/B labels feed the Loops panel, W12/W13 validator checks, and leverage-point analysis.
Remediation: track edges (not just nodes) along the DFS stack; dedupe by edge set; document or fix cycle-enumeration completeness.

**[CR-13] `summariseResults` crashes on subscripted outputs** — **Medium**
Evidence: `src/llm/prompts.js:10-15` — `vals.reduce((a,b)=>Math.min(a,b))` and `final.toFixed(2)` assume numbers, but `timeSeries[id]` entries for subscripted variables are `{element: value}` objects (`src/engine/integrator.js:563-565`).
Impact: AI Insights / narrative generation throws (`final.toFixed is not a function`) for any model with subscripted variables.
Remediation: flatten per-element series or skip/aggregate object entries.

**[CR-14] `=` / `<>` use exact float equality** — **Low**
Evidence: `src/engine/equations.js:556-557`. With RK4 half-steps and float time accumulation, `TIME = 5`-style switches can silently never fire. Standard SD caveat; at minimum document it in OPERATOR_CATALOG.

## 1b. Correctness — UI state / save flow

**[CR-15] Redo shortcut broken; Ctrl+Z hijacked inside text inputs** — **Medium**
Evidence: `src/ui/ModelDetail.jsx:164-171` — with Shift held, `e.key` is `'Z'` (uppercase), so both the undo check (`e.key === 'z'`) and the redo check (`e.shiftKey && e.key === 'z'`) fail → **Ctrl+Shift+Z does nothing** (also broken with Caps Lock). Separately, the listener doesn't exempt form fields, so Ctrl+Z while typing an equation performs a *model-level* undo and `preventDefault()`s native text undo.
Remediation: compare `e.key.toLowerCase()`, and early-return when `e.target` is an input/textarea/contentEditable.

**[CR-16] Slider-run save reports "Saved" even when the save failed** — **Medium**
Evidence: `src/ui/execute/ExecutePanel.jsx:145-150` — `setRunSaved('saved'); setTimeout(...)` executes unconditionally *and* again inside `.then` on success; failure path only `console.error`. Main-run record write likewise only logs on failure (`:180-183`), and `createScenario` (`:129`) is fire-and-forget.
Impact: violates R3 (Run Integrity) — a user can believe an immutable run record exists when the insert failed (offline, RLS denial).
Remediation: set `runSaved` only on success; surface a visible error state on failure.

**[CR-17] Version restore loses row-level fields (`id`, `is_public`, `is_locked`)** — **Low**
Evidence: `src/ui/shared/VersionHistoryPanel.jsx:53` passes bare `data.model_json` to `onRestore` → `handleModelChange`. `ModelDetail.jsx:290-294` explicitly documents this exact hazard ("raw model_json alone would leave model.id/is_locked undefined and silently disable handleModelChange's lock guard") and fixes it for the conflict path only — the restore path was missed.
Impact: after a restore, the Public/Locked badges and the lock guard run against `undefined` until reload.
Remediation: re-hydrate the same flattened shape the loader builds (as `handleConflictTakeTheirs` does at `ModelDetail.jsx:294`).

**[CR-18] Model-load effect: no stale guard, no `.catch`, history never reset per model** — **Low**
Evidence: `src/ui/ModelDetail.jsx:131-159` — `getModel(modelId).then(...)` with no cancellation flag and no `.catch` (a rejected promise leaves "Loading model…" forever with an unhandled rejection); `useModelHistory` is never reset when `modelId` changes, so a future navigation path that changes `modelId` without unmounting would let undo cross into a *different model's* state. Latent today only because `App.jsx:154-165` always unmounts `ModelDetail` between models — there is no `key={modelId}` making that guarantee explicit.
Remediation: add `.catch`, a `cancelled` flag (as `App.jsx`'s deep-link effect already does), and `key: modelId` on the `ModelDetail` element.

**[CR-19] SSE stream parsing drops tokens at chunk boundaries** — **Medium**
Evidence: `src/llm/apiClient.js:95-103` + `:149-153` — the comment (`:82-84`) says "a chunk may contain a partial event", but `consumeSseChunk` is called per network chunk with **no carry-over buffer**; a `data:` line or JSON payload split across chunks fails `JSON.parse` and is silently discarded (`:90-92`).
Impact: Help Assistant streamed answers can be missing words/sentences, nondeterministically, under real network conditions.
Remediation: keep a residual buffer in `streamNarrative`, splitting only on complete `\n\n` boundaries and carrying the tail forward.

---

## 2. Architecture violations

**[CR-20] Dead, contract-violating editor tabs still in the tree** — **Medium**
Evidence: `src/ui/editors/StocksTab.jsx`, `FlowsTab.jsx`, `AuxiliariesTab.jsx`, `ConstantsTab.jsx`, `GoalsTab.jsx` (~430 lines) are imported by **nothing** (grep: no imports anywhere; `FormsEditor.jsx:245` comment confirms FormsEditor "replaced the old per-type Tab components (StocksTab.jsx etc.)"). They share a copy-pasted skeleton (`uid`, `Field`, `inStyle`, `update`, `handleAdd/Delete` — compare `StocksTab.jsx:12-46` with `AuxiliariesTab.jsx:12-41`) and contain a live bug: renaming via `update(selected.id, { name })` (`StocksTab.jsx:55`, `FlowsTab.jsx:53`, `AuxiliariesTab.jsx:50`, `ConstantsTab.jsx:56`) bypasses `renameVariableEverywhere`, orphaning every equation reference — precisely the failure `variableFieldUpdate.js:22-27` exists to prevent.
Remediation: delete the five files (and their duplicated `Field`/`uid` helpers).

**[CR-21] God components** — **Medium**
Evidence: `src/ui/visual-designer/VisualDesigner.jsx` — 2,948 lines; `src/ui/editors/TableTab.jsx` — 1,290; `SensitivityPanel.jsx` 733; `FormsEditor.jsx` 697; `ModelLibrary.jsx` 696. VisualDesigner alone owns canvas sync, selection, context menus, drop-connect, sub-model collapse, view prefs persistence (`:746` localStorage), duplication, keyboard shortcuts.
Remediation: extract at least view-prefs persistence, selection/duplication logic, and canvas-sync effects from VisualDesigner into hooks; split TableTab's inline-edit grid from its CSV import/column logic.

**[CR-22] Engine imports from outside its directory; undocumented top-level dirs** — **Low**
Evidence: `src/engine/validator.js:8` and `src/engine/xmile.js:12` import `../shared/nodeLabels.js`; `src/shared/`, `src/data/`, `src/reports/` don't exist in CLAUDE.md §3's structure. `nodeLabels.js` is pure JS so the "no React/DOM/Supabase" rule technically holds, but UI display vocabulary now leaks into validator error strings, and the contract file is stale.
Remediation: either move `nodeLabels` under engine (it's now load-bearing for engine output) or inject labels; update CLAUDE.md §3.

**[CR-23] Direct Supabase auth calls from UI components** — **Low**
Evidence: `src/ui/App.jsx:58,72,78,163,174`; `src/ui/auth/AuthPanel.jsx:20-21`. CLAUDE.md §4: "Never call Supabase directly from a UI component." Auth isn't CRUD, but the rule as written is violated and there's no `db/auth.js` wrapper to keep the exception principled.
Remediation: add thin auth wrappers in `src/db/` or amend the contract to carve out auth explicitly.

**[CR-24] Triplicated PRNG/sampler implementations** — **Medium**
Evidence: mulberry32 exists in `src/engine/distributions.js:8-16`, inlined again in `src/engine/integrator.js:666-682` (`await_import_distributions`, an oddly named non-async function), and Box-Muller/uniform samplers duplicated in `src/engine/equations.js:487-499`. The circular-import rationale is documented, but three copies of the algorithm that underwrites the bit-identical-reproducibility guarantee (CLAUDE.md §5) is a drift hazard with no test asserting the copies match.
Remediation: break the cycle (move samplers into a leaf module both import) or add a determinism test comparing all three implementations.

**[CR-25] db/models.js header contract doesn't match the code** — **Low**
Evidence: `src/db/models.js:2` claims "Every query filtered by user_id", but `getModel` (`:34-40`), `updateModel` (`:67-70`), `deleteModel` (`:102-104`), `getRuns` (`:199-206`), `deleteRun`, `getScenarios`, etc. filter by id only and rely wholly on RLS. RLS reliance is fine (and hardened in `supabase/migrations/004/005`), but the comment — and CLAUDE.md §4's same claim — is false and invites cargo-cult trust.
Remediation: correct the comment to "RLS-enforced; client filters are convenience only".

---

## 3. Security

Positive: no `eval`/`new Function` anywhere (grep clean); `Markdown.jsx` builds React elements, no `dangerouslySetInnerHTML` (`src/ui/shared/Markdown.jsx` entire file); LLM keys server-side behind the edge-function proxy (`src/llm/apiClient.js:1-3`); run/versions immutability enforced by Postgres triggers with pinned `search_path` (`supabase/migrations/004_security_hardening.sql:24-50`).

**[CR-26] Auth tokens accepted via URL query parameters** — **Medium**
Evidence: `src/ui/App.jsx:53-65` — `access_token`/`refresh_token` read from `window.location.search` for the Compass handoff, then stripped with `history.replaceState`. Query-string tokens are exposed to proxy/CDN/server access logs, browser history (until replace runs), and any `Referer` leak if an external resource loaded first.
Remediation: move the handoff to the URL *fragment* (never sent to servers) or a one-time exchange code.

**[CR-27] Missing-session requests send `Authorization: Bearer undefined`** — **Low**
Evidence: `src/llm/apiClient.js:33-41` — `callLLM` builds the header unconditionally from `session?.access_token`; `streamNarrative` (`:119`) guards it, `callLLM` doesn't.
Remediation: mirror the conditional-header pattern; fail fast with a clear "sign in" error.

**[CR-28] User content interpolated into LLM prompts unfenced** — **Low**
Evidence: `src/llm/prompts.js:31-39` (`modelSummary` embeds model/variable names, descriptions verbatim), `helpAssistant.js:66` (raw question). Classic prompt-injection surface; consequences are bounded (text output only, user's own data) but AI Insights output is stored in immutable run records.
Remediation: delimit user content with explicit fences and an instruction to treat it as data.

---

## 4. Error handling & robustness

**[CR-29] Supabase client construction crashes at module load when env vars absent** — **Medium**
Evidence: `src/db/supabase.js:3-5` — `createClient(import.meta.env.VITE_SUPABASE_URL, ...)` throws `supabaseUrl is required.` at import time. Confirmed in practice: 3 UI test suites fail to even load (`tests/ui/ModelLibrary.create.test.jsx`, `ModelLibrary.tabs.test.jsx`, `TopBarActions.test.js` — "Error: supabaseUrl is required."). A misconfigured deploy white-screens the whole app instead of degrading.
Remediation: lazy-init the client behind a getter with a clear config-error UI path; give tests a stub.

**[CR-30] Worker "RUN_ANIMATED" is a misleading stub with dead locals** — **Low**
Evidence: `src/engine/worker.js:32-48` — `allSeries`, `allTimeAxis`, `stepsDone`, `stepsTotal` computed and never used; the handler just does a full run and posts `RESULT`.
Remediation: delete the message type or implement it; also note `useSimulation.js`/`useBatchSimulation.js` are clean (terminate-on-unmount, terminate-before-rerun — good).

**[CR-31] Silent/fire-and-forget promise paths** — **Low**
Evidence: `ModelDetail.jsx:133` (`getModel(...).then` with no `.catch` — see CR-18); `ExecutePanel.jsx:129` (`createScenario` result discarded); `ExecutePanel.jsx:146,181` (run-record failures logged only). JSON.parse call sites are otherwise well-guarded (`ModelLibrary.jsx:249-266`, `VisualDesigner.jsx:744-755`, `prompts.js:290-299` all try/catch).

---

## 5. Performance

**[CR-32] Full model validation + double JSON.stringify on every ModelDetail render** — **High**
Evidence: `src/ui/ModelDetail.jsx:369` — `validateModel(model)` runs in the render body with no memoisation; `validateModel` re-parses **every equation** (`validator.js:80-117`), runs `topologicalSort` (`:121`), `detectLoops` — DFS restarted from every node (`loops.js:97-100`) — and unit inference (`:339-354`). Plus `:173` `isDirty` does `JSON.stringify(model) !== JSON.stringify(savedModel)` per render. Every keystroke in any editor tab re-renders ModelDetail (model state lives here), so a 200-variable model pays parse-everything + all-cycles-DFS + two full serialisations per keypress.
Remediation: `useMemo(() => validateModel(model), [model])` and memoised dirty check (or a monotonically-set dirty flag cleared on save).

**[CR-33] Canvas node components not memoised; spread-based min/max on full run history** — **Medium**
Evidence: `src/ui/visual-designer/nodes/StockNode.jsx:10` (plain function export, no `React.memo` — grep across `nodes/` and `edges/` found zero memo usage) — with @xyflow/react, unmemoised custom nodes re-render on every store change during drags/scrubs. Also `:15-16` — `Math.min(...data.scrubHistory)` recomputed **per render per node** and using argument-spread, the exact stack-overflow pattern two other files explicitly engineered around (`ResultsMetricCards.jsx:32-35`, `prompts.js:11-13` both comment "spreading a long time series ... blows V8's call-stack limit past roughly 100k elements").
Remediation: wrap node/edge components in `React.memo`; precompute per-variable min/max once per result (the `data.scrubMin/scrubMax` fast path exists — make it the only path).

**[CR-34] topologicalSort inner loop is O(V·E) and cycle-path is O(n²)** — **Low**
Evidence: `src/engine/integrator.js:105-115` — for each dequeued node, scans *all* nodes' dep-sets; `:119` — `sorted.includes(id)` inside a filter. Once per run and once per validation call — which, combined with CR-32, means per keystroke.
Remediation: maintain a reverse-adjacency map; use a `Set` for the cycle diff.

---

## 6. Testing

**Actual test results (this machine, after `npm install`):**

| Command | Result |
|---|---|
| `npm test` (documented "run all tests") | **59 files / 314 tests FAILED**, 70 passed files, 1315 passed, 70 skipped — every jsdom-dependent UI test dies with `ReferenceError: document is not defined` |
| `npm run test:engine` | 26 files, **560 passed**, 0 failed |
| `npm run test:ui` | **4 tests failed** (ResultsMetricCards) + **3 suites failed to load** (missing `VITE_SUPABASE_URL` — CR-29); 1,137 passed |
| `npm run bench` | **12 benchmarks passed** |

**[CR-35] `npm test` is broken: no per-directory environment config** — **High**
Evidence: `vitest.config.js` sets only `{ globals: true }` — no `environmentMatchGlobs`/projects; `package.json` scripts pass `--environment` manually for `test:engine`/`test:ui`, but the plain `test` script (`vitest run`) runs everything under node. CLAUDE.md §12 documents `npm test` as "Run all Vitest tests"; any CI using it fails 314 tests spuriously (or worse, teams learn to ignore red).
Remediation: add `environmentMatchGlobs: [['tests/ui/**', 'jsdom'], ['tests/engine/**', 'node']]` (or Vitest workspace projects).

**[CR-36] 4 UI tests failing at HEAD — behaviour changed without updating tests** — **Medium**
Evidence: `tests/ui/ResultsMetricCards.test.jsx:23-39` still expects `3.00e-2` / `5.00e+4` formatting, but commit `8b69964` ("Sensible y-axis scaling…") changed the component to `formatDisplayNumber(v, { exponentialAbove: 100000 })` with small values rounding to `0` (`src/ui/execute/ResultsMetricCards.jsx:6-12`) — the exact opposite of the test named "a small nonzero peak displays in exponential notation instead of a misleading 0". Either the regression-guard tests were right (and the product regressed) or they must be rewritten to the new spec; currently the suite is red on main either way.

**[CR-37] Coverage gaps + env-dependent suites** — **Medium**
Evidence: no test files exist for `src/engine/worker.js`, `src/engine/index.js` (`buildModel` merge/validation-gating), or `tableInterpolation.js` as a unit; nothing pins the clamp-warning dedup (CR-02), the delay-key stability invariant (CR-11), or the stock-initial-scope contract (CR-03) — all found broken/latent above. Three UI suites can't run without real env vars (CR-29). 70 tests are skipped. Strengths worth noting: engine coverage is otherwise broad (26 suites incl. determinism, subscripts, XMILE dialects) and there *are* 98 UI suites.

---

## 7. Maintainability

**[CR-38] Dead code inventory** — **Low**
Evidence: `src/engine/delays.js:10-39` — `createDelayRegistry` referenced nowhere in src/ or tests/ (grep), including its declared-but-unused `delayMap` (`:23`); `src/engine/integrator.js:23` imports `getDelayTimeConstants` and never uses it; `src/engine/validator.js:433-437` builds `allEqText` and never reads it; `runModel`'s `outputVariables` config (`integrator.js:136`) is destructured and ignored (`outputSet` at `:373` is always all variables); `worker.js` RUN_ANIMATED locals (CR-30); the five dead editor tabs (CR-20); `integrator.js:231-235` `try { ... } catch (e) { throw e; }` is a no-op wrapper.

**[CR-39] Validator orphan check uses substring matching the codebase elsewhere condemns, and misses stock initials** — **Low**
Evidence: `src/engine/validator.js:449-456` — `otherA.equation.includes(a.name)`: an aux named `rate` is "referenced" by any equation containing `growth_rate` (false negative for the warning); `equations.js:452-457`'s own doc-comment explains why exactly this naive search is wrong and provides `findIdentifierSpans` to do it right. The check also scans only auxiliaries and flows — an aux referenced solely by a stock's initial equation is flagged orphaned.
Remediation: use `findIdentifierSpans` (or the already-parsed ASTs) and include stock initials.

**[CR-40] Validator reads `c.subscript` directly, violating the subscriptUtils contract** — **Low**
Evidence: `src/engine/validator.js:308-314` (W6) — `if (!c.subscript) continue;` despite `subscriptUtils.js:14-15`: "getSubscripts is the ONLY sanctioned way to read either shape; nothing outside this file should read `.subscript`/`.subscripts` directly." Multi-dimensional constants (plural field) silently skip the missing-element-value warning.

**[CR-41] Hardcoded colours and magic numbers vs. the tokens rule** — **Low**
Evidence: `src/ui/visual-designer/nodes/StockNode.jsx:23` — literal heat-map hex array `['#ff4444','#ff6644',...]`; CLAUDE.md §10: "NEVER hardcode a colour hex". Engine magic numbers with no named constants: `integrator.js:624` (`* 1e10 / 1e10` drift rounding), `:556` (`dt * 0.001` warmup epsilon), `delays.js:104` (`dt * 0.01` tolerance with its warning commented out entirely at `:106`).

**[CR-42] Dependency & metadata hygiene** — **Low**
Evidence: `package.json` — `"name": "loop"` for a product shipped as "SD Studio" (CLAUDE.md title) — the UI wordmark says "Loop" (`ModelDetail.jsx:409`), so at minimum the docs and repo naming disagree; `dagre@0.8.5` is unmaintained/archived upstream (used by `autoLayout.js`); `html2canvas@1.4.1` (stale); `react@18.3` / `recharts@^2.12` / `jsdom@^24` are one major behind current. None urgent; dagre is the one worth a migration plan (`@dagrejs/dagre` fork).

---

## Test-run result summary

- `npm run test:engine`: **560/560 pass**. `npm run bench`: **12/12 pass** (CI gate green).
- `npm run test:ui`: **4 real failures** (ResultsMetricCards formatting regression, CR-36) + **3 suites crash** on missing Supabase env (CR-29) — 1,137 pass.
- `npm test` (documented all-tests command): **314 failures / 59 files** — misconfigured environments (CR-35), not real regressions, but it means the advertised command cannot gate anything.

## Prioritised summary

| ID | Title | Severity | Effort |
|----|-------|----------|--------|
| CR-01 | IF_THEN_ELSE eager eval defeats its own div-by-zero guidance | Critical | M |
| CR-02 | Clamp-warning dedup broken → unbounded warnings (feeds LLM + run records) | High | S |
| CR-03 | Validator passes stock initials that throw at runtime | High | S |
| CR-04 | DELAY_FIXED `initial` arg silently ignored; delays hard-init to 0 | High | S |
| CR-32 | validateModel + double stringify on every render | High | S |
| CR-35 | `npm test` runs UI tests without jsdom — 314 spurious failures | High | S |
| CR-13 | AI prompts crash on subscripted outputs | Medium | S |
| CR-06 | applyOverrides emits exponential-notation initials the parser rejects | Medium | S |
| CR-05 | `1.2.3` silently parses as 1.2; no scientific notation | Medium | S |
| CR-09 | dt ≤ 0 → infinite loop in worker | Medium | S |
| CR-16 | "Saved" shown even when run-record insert fails (R3) | Medium | S |
| CR-19 | SSE token loss at chunk boundaries | Medium | S |
| CR-15 | Ctrl+Shift+Z redo broken; Ctrl+Z hijacked in inputs | Medium | S |
| CR-29 | Supabase client crashes app at load without env; blocks 3 test suites | Medium | S |
| CR-36 | 4 UI tests failing at HEAD (formatting spec change) | Medium | S |
| CR-07 | Delay/INITIAL args swallow errors to 0 | Medium | S |
| CR-08 | Table interpolation: duplicate-x NaN, discrete boundary | Medium | S |
| CR-10 | Stochastic draws inside RK4 sub-stages | Medium | M |
| CR-24 | Triplicated PRNG/sampler code | Medium | M |
| CR-20 | Dead editor tabs w/ rename bug — delete | Medium | S |
| CR-21 | God components (VisualDesigner 2.9k lines) | Medium | L |
| CR-26 | Auth tokens in URL query | Medium | M |
| CR-33 | Unmemoised canvas nodes; per-render spread min/max | Medium | M |
| CR-37 | Test gaps: worker, buildModel, tableInterpolation, invariants above | Medium | M |
| CR-11 | Fragile global delay-call keying | Low | M |
| CR-12 | Loop R/B misclassification with parallel edges | Low | M |
| CR-17 | Version restore drops id/is_public/is_locked | Low | S |
| CR-18 | Load effect: no catch/stale guard; history not keyed by model | Low | S |
| CR-22 | Engine imports src/shared; undocumented dirs | Low | S |
| CR-23 | Direct supabase.auth in UI | Low | S |
| CR-25 | db layer "filtered by user_id" claim false | Low | S |
| CR-27 | `Bearer undefined` header | Low | S |
| CR-28 | Unfenced user content in LLM prompts | Low | S |
| CR-30 | RUN_ANIMATED stub / dead locals | Low | S |
| CR-31 | Fire-and-forget promises | Low | S |
| CR-34 | O(V·E) topo-sort inner loop | Low | S |
| CR-38 | Dead code inventory | Low | S |
| CR-39 | Orphan check substring matching + missed stock initials | Low | S |
| CR-40 | Validator bypasses getSubscripts | Low | S |
| CR-41 | Hardcoded hexes / magic numbers | Low | S |
| CR-42 | Dependency hygiene (dagre, html2canvas, naming) | Low | M |

Suggested first sprint: CR-01 + CR-11 together (lazy IF with parse-time delay keys), CR-02, CR-03, CR-04, CR-35, CR-32 — all small-to-medium, and they close the two contract-level promises (validation blocks runtime errors; the test command works) plus the most user-visible numerical defects.
