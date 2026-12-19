# SD Studio — CLAUDE.md

**Version:** 1.0  **Sprint baseline:** S0  **Last updated:** May 2026

This file is the architectural contract for every Claude Code session.
Read it completely before writing any code, creating any file, or running
any command. It supersedes any assumption or pattern from other projects.

---

## 1. Product Overview

SD Studio is a browser-based, no-code System Dynamics (SD) modelling tool.
It implements the Forrester-Sterman methodology — stocks, flows, auxiliaries,
constants, table functions, and feedback loops. Users build, validate, and
execute causal feedback models without writing code.

SD Studio is a sibling product to DES Studio (sparky100/Des-Studio).
It shares the same Supabase project, the same design tokens, the same LLM
proxy, and the same Cloudflare account. The simulation engine, schema, and
UI are entirely independent.

**Target user:** A strategy analyst, policy modeller, or operations researcher
who understands feedback systems but is not a software developer.

**Professional standard:** SD Studio is governed by the Studio Platform
Professional Readiness Standard v1.0. All architectural decisions must
support R1 (Numerical Accuracy), R2 (Reproducibility), R3 (Run Integrity),
R4 (Professional Output), and R5 (Modelling Scope Honesty).

---

## 2. Tech Stack

| Concern | Technology | Version |
|---------|-----------|---------|
| Frontend framework | React | 18.3.x |
| Build tool | Vite | 8.x |
| Canvas library | @xyflow/react | latest stable |
| Charts | Recharts | latest stable |
| Persistence | Supabase (PostgreSQL + Auth) | JS client v2 |
| Styling | Inline styles via tokens.js | — |
| Testing | Vitest | latest stable |
| Results export | CSV (`src/reports/csvExport.js`, used by ResultsTable) | — |
| Deployment | Cloudflare Pages | — |

**No CSS framework. No Tailwind. No class components. No external state
management library (Zustand, Redux, etc.).**

---

## 3. File Structure

```
simmodlr-loop/
├── CLAUDE.md                          ← This file — read every session
├── AGENTS.md                          ← Sprint log and decisions
├── README.md
├── .env.example
├── .gitignore
├── package.json
├── vite.config.js
├── index.html
│
├── src/
│   ├── engine/                        ← PURE JS ONLY — no React, no DOM, no Supabase
│   │   ├── index.js                   ← buildModel(modelJson, config) — only public interface
│   │   ├── integrator.js              ← Euler and RK4 integration loops
│   │   ├── delays.js                  ← DELAY1, DELAY3, SMOOTH, DELAY_FIXED
│   │   ├── equations.js               ← Recursive-descent expression parser and evaluator
│   │   ├── validator.js               ← validateModel(modelJson) → {errors[], warnings[]}
│   │   ├── distributions.js           ← mulberry32 PRNG + stochastic term samplers
│   │   └── loops.js                   ← Feedback loop detection (R/B labelling)
│   │
│   ├── ui/
│   │   ├── App.jsx                    ← Auth + library/model view routing
│   │   ├── shared/                    ← tokens.js (SINGLE SOURCE OF TRUTH for all
│   │   │                                 colours/spacing/fonts), EquationEditor,
│   │   │                                 ValidationPanel, HelpAssistant, theme,
│   │   │                                 version-history, collaboration, markdown
│   │   ├── editors/                   ← Define editor tabs (Stocks, Flows,
│   │   │                                 Calculations, Constants, Table Functions,
│   │   │                                 Subscripts, Sectors)
│   │   ├── visual-designer/           ← @xyflow/react canvas (Draw + replay)
│   │   └── execute/                   ← Run/Sensitivity/Scenarios/Model Fit/
│   │                                     AI Insights sub-tabs
│   │
│   ├── db/
│   │   ├── supabase.js                ← Singleton Supabase client
│   │   └── models.js                  ← CRUD wrappers for sd_models, sd_runs,
│   │                                     sd_scenarios, sd_model_versions,
│   │                                     sd_model_collaborators, sd_interview_sessions
│   │
│   └── llm/
│       ├── prompts.js                 ← All prompt builder functions
│       ├── apiClient.js               ← LLM API call via Supabase Edge Function proxy
│       └── helpAssistant.js           ← Help Assistant grounded in USER_GUIDE.md
│
├── reports/
│   └── csvExport.js                   ← Results-table CSV export
│
├── supabase/
│   └── migrations/                    ← 001_…_tables, 002_…_versions,
│                                         003_…_collaborators
│
├── tests/
│   ├── engine/                        ← Vitest tests for src/engine/ (node environment)
│   │   ├── benchmarks/
│   │   │   └── benchmark-register.test.js  ← CI gate — all 10 benchmarks
│   │   └── determinism.test.js        ← Same model+seed → bit-identical results
│   └── ui/                            ← Vitest tests for src/ui/ (jsdom environment)
│
└── docs/
    ├── PLAN.md                        ← Where the work is (single entry point)
    ├── sd-methodology.md              ← Forrester-Sterman reference
    ├── performance-envelope.md        ← Engine benchmarks and timing data
    └── decisions/                     ← ADR register (same format as DES Studio)
```

---

## 4. Three-Directory Separation — HARD RULE

This is the most important architectural constraint. It is never negotiated.

**src/engine/** — Pure JavaScript. ZERO dependencies on React, the DOM,
Supabase, or any browser API. The engine runs identically in the browser,
in a Web Worker, and in Node.js (for tests). If you find yourself importing
from React or Supabase inside src/engine/, stop and restructure.

**src/ui/** — React components only. ZERO simulation logic. All engine
access via `buildModel(modelJson, config)` only. All DB access via
`src/db/models.js` only. Never call Supabase directly from a UI component.

**src/db/** — Supabase CRUD wrappers only. ZERO simulation logic.
Every query filtered by user_id. Every table protected by RLS at the
database level, not just application level.

---

## 5. Engine Semantics — Read Before Touching src/engine/

### Integration methods
- **Euler:** S(t+DT) = S(t) + DT * f(S(t))  — first-order, fast
- **RK4:** Fourth-order Runge-Kutta — required for production models

### Evaluation order each time step
1. Evaluate auxiliaries in topological dependency order
2. Evaluate all flow equations
3. Update all stocks (Euler or RK4)
4. Apply nonNegative clamps
5. Sample stochastic terms if enabled (using mulberry32 PRNG)
6. Collect output snapshot

### Equation parser rules
- Recursive-descent parser ONLY
- NO eval(), NO new Function(), NO dynamic code execution — ever
- Parser used in BOTH validateModel() and the engine integrator
- One parser, one grammar, one test suite
- The parser lives in src/engine/equations.js

### PRNG rules
- mulberry32(seed) ONLY — same algorithm as DES Studio
- ZERO uses of Math.random() in src/engine/ — enforced by grep in CI
- Same model_json + seed + DT + integrationMethod → bit-identical time-series
- Seeded reproducibility enforced by tests/engine/determinism.test.js

### Delay implementations
- DELAY1(input, T): single first-order lag — stock with inflow=input, outflow=output/T
- DELAY3(input, T): three-stage pipeline — each stage DELAY1 with time T/3
- SMOOTH(input, T): alias for DELAY1 — use for information delays to signal intent
- DELAY_FIXED(input, T): conveyor stock — array of T/DT slots, FIFO

---

## 6. Model JSON Schema — Summary

The canonical model_json has these top-level fields:

```javascript
{
  id,           // UUID
  name,         // string
  description,  // string — used in AI prompts and run records
  stocks,       // Stock[] — {id, name, units, initialEquation, nonNegative, description, subModelId}
  flows,        // Flow[] — {id, name, units, equation, sourceStockId, destStockId, biflow, subModelId}
  auxiliaries,  // Auxiliary[] — {id, name, units, equation, description, subModelId}
  constants,    // Constant[] — {id, name, units, value, min, max, description, subModelId}
  tableFunctions, // TableFunction[] — {id, name, inputVariableId, outputUnits, xyData, interpolation}
  subModels,    // SubModel[] — {id, name, color, headlineVariableId, interface} — named/colored canvas-container registry a stock/flow/auxiliary/constant opts into via its own subModelId; headlineVariableId is the member whose value+sparkline represents the group when its container is collapsed in Run view. Purely organizational — the engine never reads subModelId/subModels. Upgrades ADR-007-sectors.md's sectors/sectorId (kept, read-only, as a backward-compat fallback — see ADR-024-sub-models.md and src/engine/modelNormalize.js). interface: 'declared' opts a sub-model into ports — each member may carry port: 'in' (a pass-through auxiliary reading an outside variable) | 'out' | 'flow'; crossings that skip a port are validator warnings only (ADR-042, src/engine/subModelInterface.js)
  causalLinks,  // CausalLink[] — {id, fromId, toId, polarity ('+' or '-'), delay ('none'|'short'|'long'), confidence (0-1, builder's confidence the link exists as specified — NOT evidence-backing strength, see backingLinks)}
  referenceModes, // ReferenceMode[] — {id, variableId, description, trendSketch, sketchData:[{time,value}], evidenceId} — behavior-over-time trend attached to a stock/flow/auxiliary/constant; sketchData stores hand-drawn points, evidenceId optionally links to empirical data
  evidence,     // Evidence[] — {id, type ('data'|'literature'|'expert_judgment'|'anecdote'), description, source, strength (0-1), dateCaptured, lastVerified, dataPoints:[{time,value}]} — dataPoints stores inline empirical time-series observations
  assumptions,  // Assumption[] — {id, text, contested, confidence (0-1)} — SD model assumption records; distinct from the LLM's chat-facing "parameterGuesses" list in Describe mode (src/llm/prompts.js), which is not part of model_json at all
  backingLinks, // BackingLink[] — {id, recordType ('evidence'|'assumption'), recordId, targetType ('stock'|'flow'|'variable'|'causal_link'|'reference_mode'|'feedback_loop'), targetId} — generic polymorphic connector between an evidence/assumption record and any target element; see ADR-017. NOT named "annotations" — that field already means the unrelated sticky-note canvas nodes (ADR-008)
  backingLinkSettings, // object — {staleEvidenceMonths} — per-model evidence-staleness threshold, defaults to 12 if absent
  goals,        // Goal[] — {id, label, metric, target, operator}
  graph,        // object — Visual Designer layout only, no model logic. {nodes:{[id]:{x,y}}, ghosts:[{id,variableId,x,y}] (ADR-015; a stock ghost is a value-only alias, ADR-043), subModelLayout:{[subModelId]:{collapsed}} (ADR-024)}
  experimentDefaults // {stopTime, dt, integrationMethod, timeUnit, startDate, warmupPeriod, seed, stochasticTerms, outputVariables}
}
```

Full schema defined in SD Studio Engineering Specification v1.0.

---

## 7. Run Record Schema — CRITICAL

The sd_runs table stores an IMMUTABLE snapshot of the model at execution time.
This is the most important requirement for professional use.

**model_snapshot** is a verbatim copy of the complete model_json at the moment
the run was initiated. It is NOT a foreign key. Once written, it NEVER changes.
This is enforced by a PostgreSQL trigger — not application logic.

Required immutable fields: model_snapshot, engine_version, prng_algorithm,
base_seed, experiment_config, results, narrative_text,
model_description_text, run_at.

Mutable fields (user can edit after the fact): run_label, notes, archived.

---

## 8. Benchmark Register — CI Gate

All 10 benchmarks in tests/engine/benchmarks/benchmark-register.test.js
must pass before ANY run result is presented to a user.

If any benchmark fails its tolerance, the Vitest suite fails.
The CI pipeline fails. No feature work proceeds on a failing benchmark build.

Benchmarks are documented in docs/performance-envelope.md with:
expected value, source, tolerance, current result, pass/fail status.

The benchmark register was populated in Sprint S0 with expected values
and sources BEFORE the engine was implemented. Current results are filled
in as Sprint S1 delivers them.

---

## 9. Validation Rules

validateModel(modelJson) runs synchronously before every run.
It returns { errors: string[], warnings: string[] }.
Errors block execution. Warnings require explicit user acknowledgement.

Blocking errors: missing equation, parse failure, undefined variable
reference, auxiliary cycle, invalid initial value (references another stock),
DT zero or negative.

Warnings (run proceeds with banner): missing units on any variable,
DT too large (> T/4 of shortest delay), orphaned variable,
unconnected stock.

---

## 10. Styling Rules

- ALL colours, font sizes, spacing values come from src/ui/shared/tokens.js
- NEVER hardcode a colour hex, font size, or spacing value in a component
- NEVER use a CSS class for styling — inline styles only
- tokens.js is the single source of truth — if a value is not in tokens.js,
  add it there first, then use the token

SD Studio colour tokens (add to tokens.js):
```javascript
// SD Studio primitives
sdStock:    { border: '#1A5276', fill: '#D6EAF8' },
sdFlow:     { border: '#1E8449', fill: '#D5F5E3' },
sdAux:      { border: '#784212', fill: '#FDEBD0' },
sdConstant: { border: '#555555', fill: '#F2F3F4' },
sdTable:    { border: '#6C3483', fill: '#F5EEF8' },
```

---

## 11. Environment Variables

```
VITE_SUPABASE_URL=         # Same project as DES Studio
VITE_SUPABASE_ANON_KEY=    # Same project as DES Studio
VITE_APP_NAME=SD Studio
VITE_ENGINE_VERSION=0.1.0  # Incremented manually on engine changes; stored in run records
```

All env vars are read at build time via import.meta.env.
Never use process.env in frontend code.

---

## 12. Common Commands

```bash
npm install          # Install dependencies
npm run dev          # Start Vite dev server (localhost:5173)
npm run build        # Production build to dist/
npm run preview      # Preview production build
npm test             # Run all Vitest tests
npm run test:engine  # Run engine tests only (node environment)
npm run test:ui      # Run UI tests only (jsdom environment)
npm run bench        # Run benchmark register only
```

The benchmark register MUST be run and pass before any sprint is marked
complete. Not just npm test — npm run bench specifically.

---

## 13. Do / Don't

### ALWAYS DO
- Read this file at the start of every session before writing any code
- Run npm run bench after any change to src/engine/
- Store model_snapshot verbatim in every run record — never a model_id reference
- Use mulberry32 for all random sampling — never Math.random()
- Use the same equations.js parser for both validation and engine evaluation
- Add every new colour/spacing value to tokens.js before using it
- Write a Vitest test for every new engine function before the function is used
- Update docs/performance-envelope.md when benchmark results change
- Update AGENTS.md at the end of every sprint with decisions made
- Post a short proposal and wait for approval before changing how an existing feature behaves, overlaps another feature, or what a user sees (see AGENTS.md "Working rule")

### NEVER DO
- eval(), new Function(), or any dynamic code execution in src/engine/
- Import React, DOM APIs, or Supabase from src/engine/
- Call Supabase directly from a UI component (use src/db/models.js)
- Use Math.random() anywhere in src/engine/
- Hardcode colours, font sizes, or spacing values in components
- Use a CSS framework or CSS classes for styling
- Mark a sprint complete without running npm run bench
- Modify the engine without updating docs/performance-envelope.md
- Add a new variable type or equation function without a corresponding test
- Use a foreign key to sd_models where model_snapshot is required

---

## 14. Shared Assets with DES Studio

The following files are copied from DES Studio and kept in sync manually.
When DES Studio updates these, the same update must be applied to SD Studio.

- src/ui/shared/tokens.js (base tokens — SD extends, never replaces)
- src/db/supabase.js (singleton client — identical)
- src/llm/apiClient.js (LLM proxy call — identical)
- Vitest configuration
- .gitignore

---

## 15. ADR Register

Architecture decisions are recorded in docs/decisions/ as markdown files
named ADR-NNN-title.md. Before making any architectural decision not
already covered by this file, check the ADR register first.
If the decision is new, create an ADR before implementing.

Format: Status, Context, Decision, Consequences.
Same format as DES Studio ADRs.

---

## 16. Active Sprint Notes

> **The plan is at [docs/PLAN.md](docs/PLAN.md).** The full plan, the
> assessment behind it and the decision register are in
> `docs/reviews/2026-10/`. The sprint log below this section is the record
> of what shipped.

> **Superseded (October 2026):** the canvas toolbar described in the Step 2
> and Step 4 findings below (Design/S+F switcher, Sub-models dropdown,
> Causal links / Loop labels toggle buttons) and the Variable Explorer's
> per-kind show/hide icons and Layout button were replaced by two toolbar
> menus: `panels/ViewMenu.jsx` (every display-only setting) and
> `panels/LayoutMenu.jsx` (node-moving actions). Design and the readOnly Run
> diagram keep separate per-model view prefs (`sd.viewPrefs.<id>` /
> `sd.runViewPrefs.<id>`, loop labels included); Stocks and Flows can't be
> hidden. See AGENTS.md "Canvas View & Layout menus".

### Design screen right-panel consolidation (5-step sprint, branch prefix
`claude/design-panel-consolidation-*`)

The original context block's point 2 is amended based on codebase
findings — read this before resuming any of the 5 prompts:

- **Original**: "Design view: Links, Loops, Patterns, Health, Leverage
  points" (i.e. gated by canvas view — Design vs Stocks & Flows).
- **Amended**: Links/Loops/Patterns are gated by the **causal-links
  overlay** (`showCausalLinks`), not by canvas view. When the overlay is
  on — in *either* Design or Stocks & Flows view — Links, Loops, Patterns
  are inserted above Health in the Model tab; when the overlay is off,
  they're hidden. Rationale: `VisualDesigner.jsx` already renders the
  causal-links card identically in both views by deliberate design (see
  its own comment: the toggle "never silently forces a setting"). Gating
  by view would contradict that documented intent; gating by the overlay
  itself keeps the Links/Loops/Patterns data in lockstep with whether the
  arrows they describe are even visible, which was the actual goal.
- Full section order in the Model tab: `[Links, Loops, Patterns,]` (only
  when `showCausalLinks`) then `Health, Coverage, Leverage points` (always).

Step 4's "the existing causal-links button (left canvas rail)" does not
refer to anything in the codebase — there is no causal-links control on
the left rail (`VariableExplorer.jsx`) today. Drop that sentence. The
control Step 4 describes (turns the overlay on, expands the panel, opens
Model → Links, pressed state reflects the overlay) is the **new toolbar
toggle** built in Step 4 itself, not a pre-existing button.

A `navigateToTab(tab, subTab?)` callback (owned by `ModelDetail.jsx`,
which already owns `activeView`/`authoringMode` tab state) is threaded
into `VisualDesigner` and the new right panel starting in Step 1 — it's
needed by both the Leverage Points "add a goal → Run tab" link (Step 1)
and the Sub-models "Manage sub-models… → Define/sectors" link (Step 2),
so it's built once rather than twice.

**Point 1 is further amended — the panel is resizable, not fixed:**
- Default width ~360px; user-resizable by dragging its left edge; min
  ~300px; max ~50% of the canvas area (the React Flow wrapper's own
  width, not the whole viewport — the existing `wrapperRef` on
  `VisualDesigner.jsx`'s canvas wrapper div is what "canvas area" means
  here).
- Reuses the Variable Inspector's EXISTING resize handle/drag mechanics
  (`onInspectorResizeMove`/`onInspectorResizeStart`/keyboard ← →) rather
  than a new one — only the min/max bounds and the persistence key change.
- Width, open/closed, and last scope (Model vs Variable) all persist
  **per model** (new `sd.rightPanel.<modelId>` localStorage key, sibling
  to the existing `sd.viewPrefs.<modelId>` pattern — kept separate since
  it's right-panel chrome, not canvas rendering prefs). Width persistence
  lands in Step 1 (verified: drag to min/max, reload, width restored).
  Open/closed and last-scope persistence land in Step 3 as originally
  scoped, using the same key.
- Collapsing and re-expanding restores the user's last width, never the
  360px default.
- Model tab content must reflow correctly at both the 300px min and the
  ~50%-of-canvas max — the Coverage list's row labels truncate with
  `title` tooltip (added in Step 1; it previously had no such tooltip —
  its row `title` attribute was the item's TYPE label, not its name).
  Same truncate+tooltip treatment is owed to the Links list once it
  lands in the Model tab (Step 4) — noted here so Step 4 doesn't miss it.

### Step 2 findings (canvas toolbar + Sub-models dropdown)

- **Sub-models filter is now genuine independent multi-hide, not a
  relocation of the old spotlight filter.** The old `SectorFilterPanel`
  (retired, deleted) was single-select: clicking one sub-model DIMMED
  every other one (`activeSectorId`/`computeSectorFiltered`, both
  removed). The new `SubModelsDropdown` checkbox rows genuinely EXCLUDE
  (React Flow `hidden: true`, same mechanism the existing collapse
  feature already used) — any combination of sub-models can be hidden at
  once, independently. New state `hiddenSubModelIds` (a Set), persisted
  in the same `sd.viewPrefs.<modelId>` blob as `flattenSubModels`/
  `showCausalLinks`/etc. (unlike the right panel's own `sd.rightPanel.*`
  key from Step 1 — this one IS canvas rendering state, so it belongs
  with the other view prefs, not with right-panel chrome).
- `buildGraphFromModel`/`buildGraphForRender`/`buildSubModelContainers`
  all take a new `hiddenSubModelIds` option; a hidden sub-model's
  container is skipped entirely (not just its members hidden) so no
  empty colored box lingers. Works identically flattened or not.
- **`onNavigateToTab`'s signature is now `(view, authoringMode, formsTab)`**
  — Step 1 only ever called it with one arg (`'execute'`). `formsTab` is
  new: FormsEditor.jsx gained its own `focusTab`/`onClearFocusTab` props
  (mirroring the existing `focusVariableId` one-shot pattern) since
  `authoringMode: 'forms'` alone only reaches Define, not which of
  FormsEditor's OWN tabs is showing — needed because 'sectors' (Sub-models)
  has no single variable id for the existing `focusVariableId` jump
  mechanism to resolve. "Manage sub-models…" calls
  `onNavigateToTab('model', 'forms', 'sectors')`.
- The canvas toolbar (`CanvasToolbar.jsx`) is a bare flex-row wrapper, NOT
  a bordered strip — `ViewSwitcher` and `SubModelsDropdown` each already
  draw their own bordered/pill chrome (the same convention every other
  floating control here uses), so wrapping them in a second box would be
  a box-around-a-box. Reused `usePopover` (already used by
  `HeaderAccountMenu.jsx`) for the dropdown's outside-click/Escape-close
  and viewport-clamped positioning, rather than reimplementing that.
- Kept the Sub-model selector inside the Variable Inspector untouched
  (per-node assignment, out of scope here).

### Step 3 findings (collapse-to-rail)

- **`CollapseToggle` moved out of `VisualDesigner.jsx` into its own file**
  (`panels/CollapseToggle.jsx`) — it used to be a local function rendered
  as a separate floating element pinned to the canvas's top-right corner
  (the SAME corner `CanvasToolbar`/`LoopsPanel` occupy, which is exactly
  the panel-overlap bug Step 2's floating-stack refactor fixed for
  everything else). Now it's chrome the panel/rail render themselves:
  `RightPanel.jsx` renders it (`open`, icon `'›'`) as the leftmost item in
  its own tab row, and `RightPanelRail.jsx` renders it (`open={false}`,
  icon `'‹'`) at the top of the rail. The labels changed too —
  "Collapse/Expand inspector" is now "Collapse/Expand panel", since it's
  no longer just the Variable Inspector it's folding away.
- **Collapsed state is `RightPanelRail.jsx`, a real ~44px-wide sibling
  component — not width:0.** `VisualDesigner.jsx`'s desktop mount switches
  the sidebar's own width between `inspectorWidth` (open) and a fixed
  `44px` (collapsed) and conditionally renders `<RightPanel/>` or
  `<RightPanelRail/>` inside it; the resize handle only renders when open.
  The rail shows the expand chevron plus one icon button per scope
  (Model/Variable) — clicking either calls `onExpand(scope)`, which
  expands the panel straight into THAT scope, regardless of whichever
  scope was last active. The Model icon carries a corner badge with the
  same `validateModel`/`summariseHealth` warning count `ModelTab.jsx`'s
  own Health section shows (tone: danger if there are hard errors,
  warning if only warnings, no badge at all if clean) — deliberately a
  second call to the same deterministic function rather than threading
  the result down from `ModelTab`, matching the "separate computation
  instance, same inputs, can never disagree" pattern `ModelTab.jsx`
  already uses relative to `ModelDetail`'s own `validationResult`. The
  Variable icon's tooltip mirrors the current selection's name
  (`selectedName()` in `RightPanelRail.jsx`: variables and sub-models have
  a real `.name`; everything else selectable — causal links, feedback
  loops, reference modes — falls back to `labelFor(selectedType)`, which
  itself falls back to the raw kind string for kinds `nodeLabels.js`
  doesn't define, e.g. `'feedbackLoop'` renders literally as
  "Variable: feedbackLoop" today rather than a nicely-cased label — no
  reports of this being confusing yet, flagging it here in case it's
  worth a nodeLabels.js entry later).
- **Selecting a node while collapsed does NOT expand the panel** — this
  is an intentional behavior change from pre-Step-3 (where selecting
  always force-opened the Inspector), per the sprint's own wording
  ("Selecting a node while collapsed updates the Variable rail
  badge/tooltip and does not expand the panel"). `VisualDesigner.jsx`'s
  `select()` no longer calls `setInspectorOpen(true)` — it only updates
  `selectedId`/`selectedType`/`rightPanelScope`. The two
  `VisualDesignerInspectorOpen.test.jsx` tests asserting the OLD
  auto-expand behavior were rewritten (now `VisualDesignerInspectorOpen
  .test.jsx`'s "Right panel collapse-to-rail" describe block) to assert
  the new one instead.
- Open/closed and last-scope persistence (both already reading from
  `sd.rightPanel.<modelId>` since Step 1's width work) now also WRITE on
  every change, plus a `model.id`-keyed reset effect mirroring the
  existing width one — same three-effect shape (write, write, reset) as
  the width persistence Step 1 already built, just for two more fields
  in the same JSON blob.

### Step 4 findings (Links/Loops/Patterns in the panel + toolbar toggles)

- **The Step-1-era gate-by-overlay amendment supersedes Prompt 4's own
  verify wording.** Prompt 4 says to verify "toggle overlay off with the
  Links section still open (list stays, arrows go)" — written for the
  ORIGINAL spec (section set gated by canvas VIEW, checkbox only ever
  controlled the arrows). The amendment recorded after Step 1 ties
  Links/Loops/Patterns visibility to the overlay itself, in lockstep with
  the arrows ("keeps the data in lockstep with whether the arrows they
  describe are even visible, which was the actual goal") — so turning the
  toolbar's Causal links toggle off now removes the whole Links/Loops/
  Patterns block from the Model tab, not just the canvas arrows. Treated
  as the settled, already-recorded decision rather than a fresh
  ambiguity; verified the equivalent behavior instead (toggle off → block
  and arrows both leave; toggle back on → block returns, Links open by
  default, same as a fresh mount).
- **New shared content components**, each usable both inside ModelTab
  (wrapped in `CollapsibleSection`) and inside the readOnly floating
  `LoopsPanel.jsx` (wrapped in its own simpler header) — no duplicated
  row-level logic between the two homes:
  - `panels/LinksSection.jsx` — the links list, plus the two new
    Prompt-4 features: a type-ahead variable filter (`variables` prop —
    Design passes every stock/flow/auxiliary/constant, readOnly derives
    the same union from `model` directly) that shows a variable's in AND
    out links, and a "Sort by polarity" checkbox. Delete is a per-row
    hover/focus-reveal control (opacity 0 → 1, still mounted/tabbable —
    same idiom as `TableTab.jsx`'s Session-1 row actions), not always
    visible. The old shared "Tap a link's +/− badge…" paragraph is gone;
    the same text is now a `title` tooltip on each row's own badge — the
    badge's actual behavior is unchanged (still non-interactive here;
    real polarity editing stays on the canvas edge).
  - `panels/LoopsSection.jsx` — one row per loop, collapsed to an
    "R1 · N variables" summary (was always-expanded full path before);
    a per-row chevron reveals the full path on demand. Exports
    `isFirstOrderStockLoop(loop, model)`: true for a 2-node loop that's
    just a stock and ONE flow directly wired to it (`sourceStockId`/
    `destStockId` match) — the trivial loops `engine/loops.js`'s own
    "Outflow balancing feedback" section implies for nearly every
    stock+flow pair. These are pulled out of the main list into one
    collapsed "N first-order stock loops" row at the end, so cross-
    variable feedback loops aren't buried under every stock's own
    inflow/outflow loop.
  - `panels/PatternsSection.jsx` — archetype hints, content unchanged
    from the old inline markup, just extracted.
  - `panels/ToolbarToggleButton.jsx` — generic pressed/unpressed pill
    button (same visual treatment as `SubModelsDropdown`'s own trigger),
    used for both new toolbar toggles below.
- **Toolbar gained two toggles**, both rendered unconditionally
  (readOnly included, same as `ViewSwitcher`) since Flow/Replay needs
  them just as much as Design does and CanvasToolbar already renders
  there: "Causal links" (badge = live link count, gated on
  `causalLinkCount > 0 || allLoops.length > 0`) and "Loop labels" (gated
  on `allLoops.length > 0`, independent of the causal-links toggle, same
  as before). These replace the two checkboxes that used to live inside
  the floating `LoopsPanel.jsx`.
- **The "existing causal-links button" Claude.md already flagged as
  phantom (Step 1) is this same new toolbar toggle** — `VisualDesigner
  .jsx`'s `handleToggleCausalLinks(next)`: turning it ON also expands the
  panel (`setInspectorOpen(true)`) and switches to Model scope; opening
  Model → Links specifically needs no separate mechanism, since the
  Links/Loops/Patterns sections only mount while the overlay is on, so
  flipping it on remounts them fresh at their own `defaultOpen=true`.
  Turning it OFF only touches `showCausalLinks` — panel open/closed state
  and scope are left exactly where they were, per the prompt's own "the
  panel is left where it is."
- **`LoopsPanel.jsx` is now readOnly-only** (Flow/Replay's Run > Diagram
  view, which has no right panel to move Design's content into). Trimmed
  to just the LIST — its own two checkboxes and the "Tap a link's
  badge…" paragraph are gone (superseded by the toolbar toggles and the
  per-badge tooltip respectively); the old collapse-to-🔗-icon variant is
  gone too (the toolbar button is now that same "is there anything to
  see, is the overlay on" affordance, so a second one here would be
  exactly the "don't leave both" the sprint's own ground rules warn
  against). Resize is unchanged. This is a readOnly-only simplification
  outside every one of the sprint's 5 prompts (all Draw-tab/Design-
  screen scoped) — flagged here since it wasn't explicitly discussed
  before landing it, though it only removes now-redundant controls, no
  functionality Flow/Replay didn't already have via the toolbar.
- `causalLinksList` (`VisualDesigner.jsx`) gained `fromId`/`toId` (for
  the variable filter to match against) and `fromKind`/`toKind` (via the
  existing `getNodeType` helper, so `LinksSection`'s name clicks can call
  `select(id, kind)` without needing their own kind-resolution logic).

### Step 5 findings (banner, dead-code cleanup, keyboard audit)

- **New `src/ui/shared/ModelHealthBanner.jsx`, not a new mode on
  `ValidationPanel.jsx`.** The prompt's single-line copy and "no
  expander" behavior is specific to ModelDetail.jsx's cross-tab banner —
  `ValidationPanel` stays untouched (and its own test coverage
  unaffected) since it's still used as-is by `RunControls.jsx`'s compact
  pill and `TableTab.jsx`'s per-row "Go to" links (`getItemLink`/`onGoTo`,
  a mechanism the new banner doesn't need at all — it always links to the
  same place, Health, regardless of which specific messages exist).
  `ModelDetail.jsx`'s own `handleFocusVariable` comment updated to drop
  the now-inaccurate "ValidationPanel's onGoTo" caller.
- **Error copy is my own extrapolation, not literal prompt text.** The
  prompt only spells out the warning case ("N warnings before this model
  can run — review in Model panel"), adopted verbatim even though it's
  stronger language than the pre-existing warning copy ("review before
  running") — treated as intentional new copy, not a typo to soften. For
  errors (never explicitly given), used the parallel "N errors — model
  cannot run — review in Model panel", reusing the existing hard-gate
  phrasing. No expandable per-message list anymore for either status —
  every message it used to show inline already has a permanent home in
  Health (Step 1), so re-listing them was pure duplication.
- **New one-shot `focusHealth` token, threaded VisualDesigner → RightPanel
  → ModelTab** — deliberately a monotonically increasing counter (bumped
  in `ModelDetail.jsx`'s new `handleReviewHealth`), not a boolean: a
  second click while Health is already open needs to re-fire the scroll-
  into-view effect, and a boolean re-set to the same `true` value is a
  no-op state update React bails out of, so the watching `useEffect`
  wouldn't re-run. No `onClear` callback needed either, for the same
  reason `focusVariableId`-style props normally have one (avoiding a
  stale re-fire on an unrelated re-render) — a counter that only
  increments can't stale-refire by definition.
- **`CollapsibleSection.jsx` gained optional controlled `open`/
  `onOpenChange` (+ `sectionRef`)**, exactly the extension point Step 1's
  own comment on this file anticipated — backward compatible, every
  existing call site stays uncontrolled. Only Health uses it now (needs
  to force itself open + scroll into view on `focusHealth`); Coverage,
  Links, Loops all stay plain uncontrolled `defaultOpen` sections.
- **Dead-code cleanup, beyond what the "overlays" audit below covers**:
  `ModelHealthPanel.jsx` and `LeveragePointsPanel.jsx` both still carried
  an `embedded=false` standalone-floating-pill mode (own trigger button,
  own `open` state, own height-capped box) whose only caller,
  `AnalysisPanel.jsx`, was retired back in Step 1 — `EvidenceCoveragePanel
  .jsx` had already gotten this exact same cleanup (its own comment says
  so) but these two were missed at the time. Removed the `embedded` prop
  entirely from both (always the bare-content Model-tab rendering now);
  updated `LeveragePointsPanel.test.jsx` to drop the standalone-mode test
  and the now-unnecessary `embedded` prop from the remaining ones.
- **Overlay audit** (Draw tab, everything absolutely-positioned other
  than the toolbar/add-button/zoom-cluster the prompt excludes by name):
  VariableExplorer (left rail — a persistent navigation panel with its
  own collapse, never part of the "floating clutter" list the sprint
  context block named, so out of scope here same as the right panel's
  own Inspector always was), the replay time badge and the "Add causal
  link…" in-progress banner (both readOnly/mode-specific status
  indicators, not duplicated content), the empty-canvas hint (a
  `pointer-events:none` placeholder), and the readOnly-only `LoopsPanel`
  (already the Step 4 finding above — legitimate, not redundant, since
  readOnly has nowhere else for that content to live). None of these
  duplicate content that now lives in the panel or toolbar — nothing else
  found to remove or relocate.
- **Keyboard-access audit fixes** (real gaps found, not just a check):
  - `EvidenceCoveragePanel.jsx`'s Coverage rows, `LinksSection.jsx`'s
    from/to variable names, and `LoopsSection.jsx`'s loop summary were
    all `<span>`/`<div onClick>` — invisible to a keyboard-only user (no
    tab stop at all). Coverage rows gained `role="button"` + `tabIndex`
    + `onKeyDown` (Enter/Space); the two Step 4 cases became real
    `<button>` elements instead (unstyled to read as plain inline text,
    the same "real button reset to look like text" trick `ValidationPanel
    .jsx`'s own header-row comment already describes) — a real button
    gets Enter/Space activation and tab-order placement for free, no
    manual `onKeyDown` needed.
  - The readOnly `LoopsPanel.jsx`'s own "Links"/"Loops" disclosure
    headers and the new `PatternsSection.jsx`'s header had the same
    `<div onClick>` gap (inherited from the pre-sprint original) — same
    `role="button"`/`tabIndex`/`onKeyDown` fix applied to both.
  - `LinksSection.jsx`'s variable-filter suggestion list gained one
    minimal keyboard path: Enter while suggestions are showing picks the
    first one. Deliberately not a full arrow-key ARIA combobox — no
    existing precedent for that pattern in this codebase, and the prompt
    never asked for keyboard NAVIGATION through suggestions, just
    "access" (a keyboard user shouldn't be mouse-only-blocked, which this
    now satisfies without inventing a much larger feature).
  - Verified via Playwright: focus outlines are visible on tabbed-to
    controls (nothing in this codebase sets `outline:none` anywhere,
    confirmed by grep — so every native `<button>`/`<input>` already had
    a visible default outline; the audit's job here was making sure
    interactive-*looking* elements were actually real, focusable
    controls, not styling). Escape closes the Sub-models dropdown
    (already true, Step 2's `usePopover`). Tab order from a fresh page
    load is banner → VariableExplorer (left rail) → NodePalette →
    CanvasToolbar → panel — DOM order, unchanged by this sprint and not
    reordered here (re-sequencing major layout regions was never in any
    of the 5 prompts and risks real layout regressions for a sequencing
    concern nothing has reported as a problem); "canvas" itself isn't a
    linear tab stop at all (React Flow nodes aren't keyboard-navigated by
    Tab), so the prompt's literal "toolbar → canvas → panel" reads as
    "these three regions are all reachable in a sensible order", which
    they are.

