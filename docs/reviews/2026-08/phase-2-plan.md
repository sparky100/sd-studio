# Phase 2 Execution Plan — SD Notation, Vocabulary & UI Standardisation

Companion to [README.md](README.md) §3 Phase 2, raising it from a scoping table to an executable plan. All file references verified against commit `d28c0cb` (post Phase-0/1 and CR-01/CR-11 PRs — line numbers in the original [ux-review.md](ux-review.md) predate those and have shifted; treat the references *here* as current). Decisions D1 (canonical terminology), D2 (full classic notation), D4 (autosave) from the README's decision register bind everything below.

**PR breakdown and order.** Seven PRs, sequenced so renames land before the code they'd otherwise conflict with, and so the risky visual work comes last in independently shippable slices:

| PR | Workstream | Depends on | Effort |
|----|-----------|-----------|--------|
| 2A | Terminology revert (D1) | — | M |
| 2B | Icon consolidation | 2A (touches the same label strings) | M |
| 2C | Accessibility sweep | 2B (IconButton migration fixes most aria gaps structurally) | S-M |
| 2D | Colour semantics | — | S |
| 2E1 | IA renames, dialog unification, small persistence fixes | 2A | S |
| 2E2 | Autosave (D4) | — | M |
| 2F | Charts: units, colour assignment, encoding key | — | M |
| 2G1–2G4 | SD notation (D2) — four independently shippable slices | 2B (cloud/valve/pin icons), ADR below | L total |

Each PR follows the Phase-0/1 discipline: every change carries a new or updated test, all four test commands green before push (`npm test` currently 130 files / 1844 tests).

---

## PR 2A — Terminology revert (D1)

Decision D1: canonical SD nouns everywhere — **Stock, Flow, Auxiliary, Constant, Table Function, Subscript** — keeping the existing plain-language *explanations* in hints/tooltips (reworded to define the canonical term, e.g. "A stock is a quantity that builds up or drains over time…"). "Sub-model" stays (it was never SD jargon that got renamed; "Sector" is the legacy term and Sub-model is the better word — confirm in PR review, it is a one-line change either way).

### The hub (one edit, 29 consumers)

`src/shared/nodeLabels.js` is the single source of truth; 29 files consume it via `NODE_LABELS`/`labelFor` (validator, xmile, reportGenerator, FormsEditor, TableTab, InspectorPanel, all five node components, NodePalette, VariableExplorer, GoalsPanel, ScenarioPanel, SensitivityPanel, RunSettingsPanel, ExecutePanel, ResultsChart, ConfirmDeleteDialog, variableFactory, OverviewTab, ModelLibrary, AIDesigner, InterviewDesigner, EvidenceCoveragePanel, …). Change the *values* only — keys (`stock`, `sector`, …) are load-bearing and stay:

| Key | Current value | New value | Explanation text |
|-----|--------------|-----------|------------------|
| `stock` | Amount / AMOUNT | **Stock / STOCK** | Keep, reworded to open "A stock is…" |
| `auxiliary` | Calculation / CALC | **Auxiliary / AUX** | Keep, add "(a computed in-between value)" |
| `tableFunction` | Lookup Curve / LOOKUP | **Table Function / TABLE** | Keep; hint already bridges both terms — flip which is primary |
| `subscript` | Group / GROUP | **Subscript / SUBSCRIPT** | Keep; flip the bridge |
| `flow`, `constant` | unchanged | unchanged | — |

Also delete the now-false comment block above `tableFunction`/`subscript` explaining why they diverged (`nodeLabels.js:32-38`).

### Hardcoded satellites (enumerated by grep, all must change with the hub)

1. `src/ui/editors/TableTab.jsx` — `TYPE_LABEL` map at `:24` ("Amount"/"Calculation"/"Fixed value" → Stock/Auxiliary/Constant), `KIND_CONFIG` labels `:29-32`, the tab-description sentence `:1014`, and comments `:22-23, :71, :89, :199, :208, :803`. This kills the "Fixed value" fourth label UX-23 flagged.
2. `src/ui/editors/definitionsCsvImport.js:28` — `TYPE_LABEL_FOR_KIND`. **Compatibility:** the CSV *importer* must keep accepting the old labels ("Amount", "Calculation", "Fixed value") as synonyms so spreadsheets exported before this PR still import; the *exporter* emits canonical labels only. Add a test for the synonym path.
3. `src/ui/visual-designer/GuidedAddFlow.jsx:7-18` — quiz card titles/descriptions.
4. `src/ui/shared/HelpAssistant.jsx:28, :52` — sample questions.
5. `src/ui/library/WelcomeModal.jsx:172` — welcome card copy.
6. "Amounts + Flows" view: the segment button + titles in `VisualDesigner.jsx:698, :724` and `VariableExplorer.jsx:174-176` → **"Stocks & Flows"** (also resolves half of UX-11's name collisions). Internal identifiers (`structureView`, `handleAutoLayoutAmountsFlows`, comments) may be renamed opportunistically but are not user-facing — don't let them balloon the diff.
7. Comments only (no behaviour): `SectorSelector.jsx:5`, `SubscriptSelector.jsx:18`, `VisualDesigner.jsx` various.
8. `USER_GUIDE.md` (18 hits) — **required**, not optional: HelpAssistant grounds its answers on this file, so stale vocabulary there re-teaches the old terms through the AI.
9. Stale cross-reference: InspectorPanel's "Edit in Define → …" button (UX-13) — after this PR the tab really is labelled "Table Functions" again, so verify the button text and destination agree (it may fix itself; test it).

### What must NOT change

- `NODE_LABELS` keys, model-JSON field names, engine kind strings, DB columns — display values only.
- `localStorage` keys (`sd.hint.*`) — but **review each hint's text** for old vocabulary; changed hints whose message materially changed should get a new key suffix so users see the corrected wording once.

### Acceptance

- `grep -rn "Amount\|Calculation\|Lookup Curve\|Fixed value" src --include=*.jsx --include=*.js` returns only: CSV-import synonym table, explanations that legitimately use the words generically, and history comments.
- Existing UI tests updated (several assert on "Amount"/"Calculation" strings — e.g. TableTab, GuidedAddFlow, NodePalette tests); new test pinning the CSV synonym import.
- Validator error strings (via `labelFor`) now say "Stock 'X': …" — engine tests asserting `must not reference another amount` (validator.test.js) must be updated in the same commit.

---

## PR 2B — Icon consolidation

Target state: **one icon system** — `src/ui/shared/Icon.jsx` (24-viewBox, 2px stroke, currentColor). `headerIcons.jsx` (4 exports: FeedbackIcon, InfoIcon, HelpIcon, GearIcon) folds into it; emoji/typographic glyphs used *as controls* are replaced. Glyphs used as *node-kind mnemonics* (▭ ▶ ◯ ⊙ in NodePalette/GuidedAddFlow/VariableExplorer) are retired in favour of small SVG kind-glyphs (rect/valve/circle/dot) added to Icon.jsx — this also resolves UX-08's "▶ = Flow and Play" collision and pre-builds the valve glyph 2G3 needs.

### New icons to add to Icon.jsx

`IconUndo`, `IconRedo`, `IconMenu` (☰), `IconGear`, `IconHelp`, `IconInfo`, `IconFeedback` (absorbing headerIcons), `IconDuplicate` (⧉), `IconCloud`, `IconPin`, `IconChevronDown`/`IconChevronRight` (▾/▸), media transport `IconPlay`/`IconPause`/`IconSkipStart`/`IconSkipBack`/`IconSkipForward` (⏮⏪▶⏸⏩), and kind glyphs `IconKindStock` (small rect), `IconKindFlow` (valve/bow-tie), `IconKindAux` (circle), `IconKindConstant` (circle+dot).

### Replacement inventory (verified sites; each row = mechanical swap + visual check)

| Glyph(s) | Sites | Replacement |
|---|---|---|
| ↩ ↪ undo/redo | `ModelDetail.jsx` desktop + mobile button pairs | IconUndo/IconRedo |
| ☰, ⚙ | `RunControls.jsx` (menu + two Settings buttons), `SettingsPanel`/`AdminPanel` headers | IconMenu, IconGear |
| ⏮⏪▶⏸⏩ | `TimeScrubber.jsx` transport row; `ResultsFlowReplay.jsx` | transport icons |
| ⧉ duplicate | `SelectionToolbar.jsx`, `InspectorPanel.jsx`, `ModelLibrary.jsx` | IconDuplicate |
| ☁ | `FormsEditor.jsx` source/dest dropdowns, `InspectorPanel.jsx` dropdowns | IconCloud (dropdown *option* text can't embed SVG — keep the word "Cloud (exogenous)", drop the emoji) |
| 📌⇄ / ⇄ | `VariableExplorer.jsx` layout buttons | worded buttons (see 2E1 layout-menu item) — don't icon-swap these, they're being redesigned |
| 📈 | `FormsEditor.jsx` tab def | IconTrendingUp (already exists) |
| ▭ ▶ ◯ ⊙ | NodePalette, GuidedAddFlow, VariableExplorer | IconKind* glyphs, kind-coloured via existing `sdStock`/`sdFlow`/… tokens |
| ✕ overload (UX-07) | delete sites → IconTrash; collapse sites (LoopsPanel, VariableExplorer) → IconChevron\*; close/dismiss sites keep ✕ | per-site table in ux-review UX-07; **also**: route FormsEditor's confirm-less variable delete through `ConfirmDeleteDialog` even when no cascade exists (one-liner: drop the "no-cascade skips confirm" branch) |
| '?' help | `TopBarActions.jsx:123` (the `initials()` fallback `:23` is a monogram, not an icon — leave it) + `WelcomeModal.jsx` | IconHelp |
| ⚠ ✓ | ValidationPanel, ConfirmDeleteDialog, RunControls "⚠ Couldn't save run", misc | IconAlertTriangle / IconCheck (both exist) |

`headerIcons.jsx` becomes a re-export shim for one release (its 4 consumers migrate in this PR; delete the file at the end if grep shows zero imports).

### Acceptance

- `grep -rn "⏮\|⏪\|⏸\|⏩\|↩\|↪\|⧉\|☰\|⚙\|📈\|📌\|▭\|◯\|⊙" src/ui --include=*.jsx` → zero hits outside Icon.jsx.
- Every replaced control keeps (or gains) an `aria-label`; snapshot-free UI tests assert the label, not the glyph.
- One new test: FormsEditor cascade-free delete now shows ConfirmDeleteDialog.

---

## PR 2C — Accessibility sweep

Four verified fixes, mostly unlocked by 2B:

1. **Polarity toggle keyboard-operable (UX-28)** — `CausalLinkEdge.jsx` polarity badge: `role="button"`, `tabIndex=0`, Enter/Space handler, minimum 24px visual target inside a ≥44px hit area (transparent padding), and a transient "polarity → −" toast on toggle (accidental taps currently invert model meaning silently). Also make polarity *editable* in the keyboard-reachable Link Inspector (`InspectorPanel.jsx` link section currently shows it read-only next to the delay `<select>` at `:201`).
2. **ContextMenu menu semantics (UX-29)** — `ContextMenu.jsx`: `role="menu"`/`role="menuitem"`, focus first item on open, ArrowUp/Down roving focus, Home/End, focus-return-to-trigger on close. It's the only path to Add ghost / Pin / per-sub-model re-layout.
3. **aria-label audit (UX-30)** — after 2B most icon-only buttons are IconButton-based (auto aria-label). Sweep the remainder: `grep -rn 'title=' src/ui --include=*.jsx | grep -v aria-label`, fix stragglers (TimeScrubber, FormsEditor expand/delete, RunControls).
4. **Focus visibility (UX-32)** — the shared input style pattern (`outline: 'none'` in FormsEditor `inStyle`, InspectorPanel `:28`, EquationEditor, VariableExplorer, OverviewTab) gains a `:focus-visible` treatment. Since styles are inline (no stylesheet), do this once: add a tiny shared `focusRing(d)` helper in `tokens.js` returning `onFocus`/`onBlur` handlers or, simpler, a one-time `<style>` block in App.jsx targeting `input:focus-visible, textarea:focus-visible, select:focus-visible { outline: 2px solid <accent>; outline-offset: 1px; }` — one rule beats touching 5 files' inline styles, and inline `outline:'none'` must then be *removed* at those 5 sites so the rule can apply.

Acceptance: jsdom tests for polarity-badge Enter/Space and ContextMenu arrow navigation; the `title`-without-`aria-label` grep returns zero interactive elements.

---

## PR 2D — Colour semantics

1. **Polarity/loops stop borrowing status colours (UX-24)** — add two theme tokens in `ThemeContext.jsx` (all three themes + high-contrast): `polarityPositive` / `polarityNegative` (recommend the chart palette's blue/orange pair — CVD-safe, no "error" connotation) and use them in `CausalLinkEdge.jsx` (badge + stroke tint) and InspectorPanel's loop/link sections. R/B loop chips likewise: reinforcing/balancing get the same pair (R=blue, B=orange) + the letter glyph carries the semantics. `danger`/`warning`/`success` become status-only.
2. **Replay heat ramp (UX-31 / CR-41)** — `StockNode.jsx` hard-coded `#ff4444…#44bb44` red→green ramp: replace with a two-hue themed ramp via the existing `t.lerpColor` between `d.accent` and a new `heatHigh` token (single-hue lightness ramp is the CVD-safe default); tank-fill already encodes the level redundantly. Add a one-line legend to the TimeScrubber bar ("border = how close to this run's min/max").
3. Acceptance: `grep -n "#ff4444\|#44bb44" src` → zero; a token-existence test over all three themes (the pattern `tests/ui` already uses for theme completeness, if present — otherwise add one).

---

## PR 2E1 — IA renames & dialog unification (small, mechanical)

- **Results → "Run History"** (UX-12): tab label in `ModelDetail.jsx` (key `'history'` unchanged); update the Help Assistant's tab-name mapping in the same file.
- **De-collide view names** (UX-11): Run-tab results views "Table" → "Data", "Flow" → "Diagram" (`ResultsSummaryPanel.jsx` `VIEW_OPTIONS` + `ExecutePanel.jsx` counterpart; check `useTimeAxisMode`/zen-mode conditionals keyed on the literal `'Flow'` — grep `'Flow'` in `src/ui/execute` and key on an id, not the label, while there). "Amounts + Flows" → "Stocks & Flows" ships in 2A.
- **Persist guided-add preference** (UX-17): "Show all four types" stores `sd.pref.showAllKinds` in localStorage; NodePalette reads it and skips the quiz.
- **One labelled Layout menu** (UX-14): replace VariableExplorer's three glyph buttons + scattered context-menu entries with a single "Layout ▾" dropdown: *Tidy unpinned · Tidy stocks & flows · Reset all (includes pinned…)*, with a first-use DismissibleHint explaining pin-on-drag.
- **Styled confirms** (UX-26): extract `ConfirmDeleteDialog`'s shell as `ConfirmDialog` and route the four `window.confirm` sites through it (`ModelLibrary` model delete, `HistoryPanel` run delete, `VisualDesigner` re-layout-all, `ModelDetail` leave-unsaved — the last one becomes moot once 2E2 autosave lands; sequence accordingly). Replace `window.alert` sites (`ModelDetail` save failure + export error) with the same shell; translate export-blocking JSON paths to variable names via `idToName`.
- Low items ride along: canvas empty-state copy (UX-21), goals count badge on the Run pill (UX-16), equal-weight conflict-dialog buttons (UX-36), undo/redo visible wherever `onChange` is live (UX-35).

## PR 2E2 — Autosave (D4) — mini-spec

Current save flow (all in `ModelDetail.jsx`): manual Save button → `handleSave` → `updateModel` with `rowVersion` optimistic-concurrency token; conflict → `SaveConflictDialog` with automatic version backup; dirty state = memoised JSON compare.

**Design:**
- **Trigger:** debounced 2.5s after the last `handleModelChange`, plus immediate flush on tab switch away from Design, on `beforeunload` (best-effort via `visibilitychange`), and on Run (a run should never execute against unsaved structure — it already snapshots `model`, so this is about the *persisted* record matching what ran).
- **Reuse `handleSave` wholesale** — rowVersion bump, lock guard, conflict path all already correct. Add a `source: 'auto' | 'manual'` flag only to decide UI treatment on failure.
- **Concurrency/conflict:** unchanged — a conflicting autosave opens the same `SaveConflictDialog`; the existing auto-backup-before-overwrite makes this safe. Suppress *repeat* auto-attempts while the dialog is open.
- **Failure:** autosave failure must not alert-spam. Show a persistent amber status chip "Not saved — retrying" with exponential backoff (5s/15s/60s), and keep the manual Save button as the always-available explicit retry.
- **Status UI (replaces the 7px dot):** text chip next to the model name — `Saving…` → `Saved` (fades to `Saved · 2m ago`, updating lazily) → `Not saved — retrying`. The Save button remains (relabelled "Save now") for user trust during the transition; remove in a later release if telemetry/feedback supports it.
- **Undo interplay:** autosave persists whatever state undo has produced — no special casing; version checkpoints ("Save Version") stay the explicit durable snapshots.
- **Guards:** no autosave while `is_locked`, while the conflict dialog is open, or before initial load completes. `beforeunload` prompt only if a save is actually in flight/failed.
- **Tests:** debounce collapses N edits → 1 `updateModel`; failure shows retry chip and never "Saved"; conflict opens dialog once; locked model never autosaves; flush-on-run ordering.

---

## PR 2F — Charts

1. **Units on axes/legends (UX-38)** — in `ResultsChart.jsx`: when every *visible* series shares one unit, render it as the Y-axis label; when mixed, render a "mixed units" caption under the legend and append the unit to each legend entry (`unitByKey` already exists). Per-variable grid and Metric cards already show units — this closes the overlay gap.
2. **Legend-order colour assignment (UX-39)** — replace hash-slot `colorForId` *for chart series only* with assignment by stable series order within the run (canvas node colouring can keep the hash). Baseline overlay: drop its `6 3` dash (collides with the flow-kind dash channel) in favour of reduced opacity + thinner stroke.
3. **Kind-encoding key (UX-40)** — one-line key under the legend: "— stock · - - flow · ··· auxiliary" (canonical terms, post-2A), plus `cursor: pointer` + title "click to hide" on legend entries.
4. Tests: unit-label logic (single/mixed/none), colour assignment stability across hide/show toggles.

---

## PR 2G — SD notation (D2): design spec + four slices

This section **is** the design note D2 requires; capture it as `docs/decisions/ADR-031-classic-sd-notation.md` when 2G1 starts (content: this spec + the option analysis below).

**Ground rules for all slices:** `NODE_SHAPES` numbers must be updated in lockstep with rendered sizes (auto-layout derives its grid from them — the file's own header warns exactly this); `npm run layout-baseline` (`scripts/capture-layout-baseline.mjs` → `layout-baseline.md`) is re-captured in any PR that changes node geometry, and the diff reviewed deliberately; each slice ships alone and is revertible alone.

### 2G1 — Pipe vs causal-link differentiation (S, ship first — 70% of the readability win)

- Pipes become **near-straight and heavy**: `PIPE_BOW_RANGE` `{min:10,max:28}` → `{min:0,max:6}`; stroke 2 → 4px. Classic double-line pipe effect: render the existing path twice — 6px in `PIPE_STROKE_COLOR`, then 3px in the canvas background token on top — giving the hollow-pipe look with no new geometry. Arrowhead scales to match.
- Causal links unchanged (1.5px, curved). The `opposePipe` bow-deconfliction in `CausalLinkEdge.jsx` stays (a straight pipe still occupies the corridor; keep until proven unnecessary).
- Acceptance: a grayscale screenshot of the SIR template distinguishes pipe from link by form alone; edge-geometry tests (`tests/ui/edgeGeometry.test.js`) updated for the new bow range.

### 2G2 — Cloud sources/sinks (M)

- **Chosen approach: synthetic terminator nodes** built in `buildGraphFromModel` — for each flow with `sourceStockId: null`, a node `{ id: 'cloud_src_<flowId>', type: 'cloud' }` plus a pipe edge cloud→flow; mirror for null `destStockId`. Rejected alternative (drawing a cloud as edge decoration on a stub path) — it would bypass React Flow hit-testing and the Inspector affordance below.
- Clouds are **derived, never persisted**: not in `model.graph.nodes`, recomputed every graph build. Position: a fixed 90px offset from the flow node along the pipe axis away from the connected stock (or horizontally if both ends open); **not draggable** (position follows its flow), excluded from selection-marquee counts.
- `NODE_SHAPES.cloud = { shape: 'circle', diameter: 36 }`; layout: register clouds with `satellites.js` (the existing small-attendant-node system) so lanes/auto-layout treat them as attachments, not peers.
- Rendering: `CloudNode.jsx` — the classic cumulus outline (single SVG path from 2B's IconCloud), `borderLight` stroke, no fill, no label.
- Interaction: click selects the *flow* and opens its Inspector with the corresponding source/dest dropdown focused (the "Cloud (exogenous)" option already exists there); dragging a connection from a cloud onto a stock sets that flow's `sourceStockId`/`destStockId` (reuse `dropConnect.js` machinery).
- Tests: graph-build produces the right clouds for boundary flows; none for fully-connected flows; connecting a cloud to a stock patches the flow and the cloud disappears.

### 2G3 — Valve-on-pipe flow rendering (L, the visual identity change)

- `FlowNode.jsx`: circle (84×84) → **valve glyph on the pipe**: bow-tie (two triangles meeting at a point, the 2B `IconKindFlow` shape scaled up) ~44×32, name label beneath, value badge/sparkline (replay mode) beneath the label. `NODE_SHAPES.flow` → `{ shape: 'rect', width: 88, height: 64 }` (glyph + label bounding box; keep `shape:'rect'` so edge attachment targets the box edges — pipes attach left/right of the valve, causal links to the box border).
- Pipes attach to the valve's horizontal axis so stock→valve→stock reads as one continuous straight pipe through the valve (2G1's straightening makes this work); `PipeFlowEdge` needs a per-end `attachAxis: 'horizontal'` hint for flow-node ends.
- Ghosted flows, `autoGhosting`, tank-fill/badges (`ResultsFlowReplay`, scrub view), drop-connect kind inference, and `edgeGeometry`'s circle-vs-rect branches all touch flow geometry — budget explicitly for: `edgeGeometry.js`, `laneLayout.js`, `satellites.js`, `alignmentGuides.js`, plus re-captured layout baseline.
- Rollout: keep the old circle renderer behind a single module-level constant (`CLASSIC_FLOW_GLYPH = true`) for one release so a visual regression is a one-line revert, then delete.
- Acceptance: all visual-designer jsdom suites green; layout-baseline diff reviewed; Bass/SIR/predator-prey templates screenshot-checked in both themes.

### 2G4 — Delay marks + optional R/B loop labels (M)

- **Delay marks (UX-04):** `CausalLinkEdge.jsx` renders the classic ‖ double hash perpendicular to the curve at its midpoint when `link.delay !== 'none'` (attribute already editable in InspectorPanel `:201` and currently invisible — this is pure rendering). Short = single hash pair, long = double pair; title tooltip names it.
- **Loop labels (UX-05):** an opt-in overlay (toolbar toggle, default off, persisted `sd.pref.loopLabels`): for each detected loop (`detectLoops` already runs in VisualDesigner), an `R1`/`B1` chip at the loop's node-centroid, colour per 2D's polarity pair, click → selects that loop in LoopsPanel (which already supports selection/highlight). Numbering = detection order (stable for a given model build; good enough for v1 — do not over-engineer stable IDs across edits).
- Tests: delay-mark renders per attribute value; loop-chip count matches detectLoops; toggle persistence.

---

## Cross-cutting

- **Stale citations:** ux-review.md line refs predate commits `3491c68`/`d28c0cb`; re-grep before relying on any.
- **Out of scope for Phase 2** (explicitly deferred): D5 product naming (docs acknowledge both names), UX-18 undo coalescing (Phase 1 backlog — worth pulling forward if 2E2 autosave makes per-keystroke history more visible), UX-27 Button primitive (opportunistic during 2B, not a goal), UX-20's leave-confirm (superseded by 2E2).
- **Suggested first move:** 2A — it's fully enumerated above, unblocks 2B/2E1's label work, and its riskiest edge (CSV label compatibility) is called out with a test.
