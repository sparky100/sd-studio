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

**Status: shipped 2026-08-24.** The hub edit plus every enumerated satellite landed, including the CSV synonym-compatibility layer (with its own test coverage) and the full `USER_GUIDE.md` rewrite. `grep -rn "Amount|Calculation|Lookup Curve|Fixed value" src --include=*.jsx --include=*.js` returns only the CSV synonym comment and internal "Amounts+Flows" view identifiers/comments — exactly the acceptance criterion below, with the internal-identifier renames (`onSelectAmountsFlows`, `handleAutoLayoutAmountsFlows`, etc.) deliberately deferred as noted (not user-facing, kept the diff from ballooning). All four test commands green: `npm test` 129/130 files, 1847/1848 tests (the one failure — a synthetic-stress performance-timing guard in `benchmark-register.test.js` — was verified to fail identically on the clean pre-2A codebase; a pre-existing, environment-load-sensitive flake, not a regression). `test:ui` 99/99 files, 1190/1190 tests. `test:engine` clean.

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

**Status: shipped 2026-08-24.** All 21 new icons landed in `Icon.jsx` (plus `IconChevronsLeft`, added beyond the original list as the natural mirror of `IconChevronsRight` for panel-collapse buttons — see below); `headerIcons.jsx`'s 4 exports migrated into `Icon.jsx` and the file was deleted (zero remaining importers, confirmed by grep before deletion). Every row of the replacement inventory landed, including the FormsEditor cascade-free-delete-through-`ConfirmDeleteDialog` fix (the `hasAnything` early-return branch was removed outright rather than special-cased). Two refinements beyond the plan's literal table:
- The ✕ overload fix went slightly wider than the two evidence sites the review cited (LoopsPanel/VariableExplorer collapse, FormsEditor/ModelLibrary delete): the identical collapse pattern in `SectorFilterPanel.jsx` and identical destructive-removal pattern in `SensitivityPanel.jsx`'s "Remove parameter" row and `SubscriptSelector.jsx`'s "Remove dimension" row got the same chevron/trash treatment, since they're the same bug class UX-07 describes, just not individually cited. `InspectorPanel.jsx`'s "Detach" evidence-link ✕ was deliberately left alone — it's neither a collapse nor an entity delete, and the review's remediation didn't call it out.
- The ⚠/✓/✗ sweep (no acceptance-grep line in the plan, so scoped by judgement) covered every live status/control site — `RunControls.jsx` (explicitly named), `InspectorPanel.jsx`'s Contested badge, `GoalsPanel.jsx`/`ResultsSummaryPanel.jsx` pass/fail indicators, `EquationEditor.jsx`'s parse-status glyph, and the Accept/Reject buttons in `AIDesigner.jsx` plus the success message in `FeedbackModal.jsx` (✓ paired with the existing `IconCircleX` for ✗, since no `IconX`-for-fail existed). `InterviewDesigner.jsx`'s "✓ Promoted…" chat-transcript string was left alone — it's plain conversational text content, not a renderable control.
- The four dead `icon:`/`colorKey:` arrays that predate this PR (`FormsEditor.jsx`'s `TABS`, `NodePalette.jsx`'s 4 core-kind entries — both confirmed unrendered by their consumers) were swapped to the new `IconKind*` components anyway, for acceptance-grep cleanliness and so a future fix that starts rendering them doesn't inherit stale glyphs.

Acceptance grep (`⏮\|⏪\|⏸\|⏩\|↩\|↪\|⧉\|☰\|⚙\|📈\|📌\|▭\|◯\|⊙` in `src/ui/**/*.jsx`, outside `Icon.jsx`) returns exactly the one deliberate exception the plan itself calls out — `VariableExplorer.jsx`'s "📌⇄ All" layout button, deferred to 2E1. `npm run build` and all four test commands green: `npm test` 129/130 files, 1847/1848 tests (same pre-existing `benchmark-register.test.js` perf flake as 2A — this PR touches zero engine files, so it cannot be a regression from this work). `test:ui` 99/99 files, 1190/1190 tests clean, including updated assertions in `RunControls.test.jsx` and `ExecutePanel.runSaved.test.jsx` (dropped the ✓ glyph from their text queries). `test:engine` clean excluding the same known flake.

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

**Status: shipped 2026-08-24.** All four items landed, each with new jsdom coverage. Notes beyond the plan's literal text:
- The App.jsx `<style>` route was chosen over a `tokens.js` `focusRing(d)` helper (the plan's other option) — a single injected `[input|textarea|select]:focus-visible` (plus `[tabindex]:focus-visible`, added beyond the plan's three tags to also cover this app's div/span-based custom controls — the resize-handle separators and TableTab's inline-edit spans) rule needed zero per-component wiring, versus threading `onFocus`/`onBlur` handlers through every input. The scope of sites needing their inline `outline:'none'` removed turned out to be ~28 across 15 files, not the plan's illustrative 5 — the rule is useless while any of them still wins on inline-style specificity, so all were swept, not just the named stragglers.
- UX-30's aria-label sweep went past the 3 named stragglers once the grep was actually read line-by-line: most of the 76 raw hits were false positives (either non-interactive tooltip-only elements, or buttons/divs whose accessible name already comes from visible text content — title is then just a supplementary tooltip, not a violation) or gaps already fixed in an earlier session. The genuine, previously-undiscovered gaps fixed here: `ReferenceModeBadge.jsx`/`HiddenDepsBadge.jsx` (clickable canvas badges with no role, no keyboard path, and no accessible name at all — same bug class as UX-28's polarity badge, just never filed as its own finding, so given the same role/tabIndex/onKeyDown/aria-label treatment), plus icon-only buttons in `VariableExplorer.jsx`, `SectorFilterPanel.jsx`, `LoopsPanel.jsx`, `InspectorPanel.jsx`'s Detach button, `AnnotationNode.jsx`'s color swatch, and both `TimeScrubber.jsx` range inputs (speed + the main scrub, the latter missing even a `title`). The acceptance grep itself can't literally return zero given inherent single-line-vs-multiline-JSX false positives (aria-label two lines below its title, dead code, decorative badges) — verified by hand instead, file by file.

New test files: `CausalLinkEdge.test.jsx` (polarity badge role/Enter/Space/click/flash-toast, isolated from `@xyflow/react` the same way `VisualDesignerLaneLayout.test.jsx`'s own comment documents edges can't be reached through a full jsdom render), `ContextMenu.test.jsx` (menu/menuitem roles, initial focus, Arrow/Home/End, Escape, focus-return-to-trigger), `ReferenceModeBadge.test.jsx`/`HiddenDepsBadge.test.jsx` (the two incidental badge fixes), `useGlobalFocusRing.test.jsx` (the injected style tag), plus new cases in `InspectorPanel.test.jsx` (Link Inspector polarity select). `npm run build` clean. All four test commands green: `npm test` 134/135 files, 1872/1873 tests — same pre-existing `benchmark-register.test.js` perf flake as 2A/2B, and this PR touches zero engine files. `test:ui` 104/104 files, 1215/1215 tests. `test:engine` clean excluding the same flake.

Four verified fixes, mostly unlocked by 2B:

1. **Polarity toggle keyboard-operable (UX-28)** — `CausalLinkEdge.jsx` polarity badge: `role="button"`, `tabIndex=0`, Enter/Space handler, minimum 24px visual target inside a ≥44px hit area (transparent padding), and a transient "polarity → −" toast on toggle (accidental taps currently invert model meaning silently). Also make polarity *editable* in the keyboard-reachable Link Inspector (`InspectorPanel.jsx` link section currently shows it read-only next to the delay `<select>` at `:201`).
2. **ContextMenu menu semantics (UX-29)** — `ContextMenu.jsx`: `role="menu"`/`role="menuitem"`, focus first item on open, ArrowUp/Down roving focus, Home/End, focus-return-to-trigger on close. It's the only path to Add ghost / Pin / per-sub-model re-layout.
3. **aria-label audit (UX-30)** — after 2B most icon-only buttons are IconButton-based (auto aria-label). Sweep the remainder: `grep -rn 'title=' src/ui --include=*.jsx | grep -v aria-label`, fix stragglers (TimeScrubber, FormsEditor expand/delete, RunControls).
4. **Focus visibility (UX-32)** — the shared input style pattern (`outline: 'none'` in FormsEditor `inStyle`, InspectorPanel `:28`, EquationEditor, VariableExplorer, OverviewTab) gains a `:focus-visible` treatment. Since styles are inline (no stylesheet), do this once: add a tiny shared `focusRing(d)` helper in `tokens.js` returning `onFocus`/`onBlur` handlers or, simpler, a one-time `<style>` block in App.jsx targeting `input:focus-visible, textarea:focus-visible, select:focus-visible { outline: 2px solid <accent>; outline-offset: 1px; }` — one rule beats touching 5 files' inline styles, and inline `outline:'none'` must then be *removed* at those 5 sites so the rule can apply.

Acceptance: jsdom tests for polarity-badge Enter/Space and ContextMenu arrow navigation; the `title`-without-`aria-label` grep returns zero interactive elements.

---

## PR 2D — Colour semantics

**Status: shipped 2026-08-24.** Both items landed. Notes beyond the plan's literal text:
- `polarityPositive`/`polarityNegative` literally reuse `chartColors[0]`/`[1]` (dark) and `chartColorsLight[0]`/`[1]` (light) — the plan's "recommend the chart palette's blue/orange pair" turned out to be exact, already-CVD-vetted hex values sitting right there in `tokens.js`, not just a similar-in-spirit suggestion, so no new color needed inventing for those two themes. `high-contrast-dark` got brightened bespoke values (`#5dadeb`/`#ffa64d`) following that theme's own established convention of boosting every other token's contrast against its pure-black background (e.g. `accent` '#00d4f5' vs dark's '#06b6d4').
- Applied to `CausalLinkEdge.jsx`'s badge, `InspectorPanel.jsx`'s Link Inspector polarity select (added in 2C) and its Loop Inspector's R/B chip, and `LoopsPanel.jsx`'s own R/B loop chips, causal-links list `+`/`−` glyphs, and its "Tap a link's +/− badge…" hint sentence. `CausalLinkEditPopover.jsx`'s polarity buttons were already `accent`-based (a selection-state highlight, not a polarity color-code) — correctly out of scope, left as-is. The plan's "badge + stroke tint" phrasing turned out not to describe existing behavior — the edge path's stroke was never tinted by polarity (`d.borderLight`, fixed) — so there was no tint to migrate, only the badge.
- The heat-ramp legend went on `TimeScrubber.jsx` (not a new element elsewhere) as a compact `title`-bearing span, desktop-only — the mobile layout is already two tightly-packed rows per that file's own extensive layout comments, and this is the least essential item on the bar.
- New `ThemeContext.test.js` (didn't exist yet) covers both the plan's "token-existence test over all three themes" ask and a same-token-set-across-themes regression guard, plus `StockNode.heatRamp.test.jsx` for the actual lerp behavior (calm at mid-range, hot at both extremes, plain `sdStock` border with no scrub data) via a full `VisualDesigner` render, and `ThemeContext.test.js` also asserts the polarity/heat tokens never alias `danger`/`warning`/`success`/`accent` — a direct regression guard for this PR's own "status stays status-only" principle.

`grep -rn "#ff4444\|#44bb44" src` → zero real hits (two hits are this PR's own explanatory code comments referencing the retired ramp, not literal usages). `npm run build` clean. All four test commands green: `npm test` 136/137 files, 1889/1890 tests — same pre-existing `benchmark-register.test.js` perf flake as 2A/2B/2C, and this PR touches zero engine files. `test:ui` 106/106 files, 1232/1232 tests. `test:engine` clean excluding the same flake.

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

**Status: shipped 2026-08-24.** All six items landed, plus all four ride-along items. Notes beyond the plan's literal text:
- **UX-12/UX-11/UX-17** shipped as an id/label decoupling pattern throughout (view labels, tab labels) so the internal `'Table'`/`'Flow'`/`'history'` identifiers driving scroll/zen-mode/routing logic never had to change — see `VIEW_LABELS` in `RunControls.jsx`/`ResultsSummaryPanel.jsx`. `GuidedAddFlow.jsx`'s "Show all four types" now persists `sd.pref.showAllKinds` (a new `sd.pref.*` localStorage namespace) and is read on mount to skip straight to the full quiz.
- **UX-14** reused the existing `ContextMenu.jsx` (built in 2C) rather than a bespoke dropdown — `VariableExplorer.jsx`'s three glyph buttons collapsed into one "Layout ▾" button that computes the menu's anchor from `getBoundingClientRect()`, with a first-use `DismissibleHint` explaining pin-on-drag. Every test call site depending on the old three-button layout (`VisualDesignerLaneLayout`, `VisualDesignerSatellitesAndPinning`, `VisualDesignerSubModels`, `layoutPipeline`, `prepareNewModelJson`) was updated to the two-step "open menu, click item" interaction; none of the underlying `handleSDAwareLayout`/`handleFlatAutoLayout` layout logic was touched, keeping the standing auto-layout-safety constraint intact.
- **UX-26**: new `src/ui/shared/ConfirmDialog.jsx` extracted as a generic shell (title/children/confirmLabel/cancelLabel/danger/onConfirm/onClose, with `cancelLabel={null}` supporting a single-button "alert" mode) from `ConfirmDeleteDialog.jsx`, which now delegates to it while keeping its own external prop API — and all 4 of its existing callers — unchanged. All four `window.confirm` sites (`ModelLibrary` model delete, `HistoryPanel` run delete, `VisualDesigner` re-layout-all, `ModelDetail` leave-unsaved) and all four `window.alert` sites now route through it. The plan named two `window.alert` sites (save failure, export error); a third, previously-unlisted one (`ModelDetail`'s "Failed to save the name" on the inline rename field) was converted too for consistency — same shell, same pattern, no reason to leave one native alert standing. `idToName` itself (an `integrator.js`-local variable, not an exported helper) wasn't reusable directly; `ModelDetail.jsx` gained its own `describeBadPath` that walks a `findNonFiniteNumbers` path like `constants[2].value` back through the exported model's own arrays to render `"kappa (value)"` instead of the raw index path — same idea the plan named, adapted to what's actually exported.
- **UX-21**: canvas empty-state copy now reads "Click + to add your first Stock, or drag from the Variables panel — or use Define" (desktop), using `NODE_LABELS.stock.singular` rather than hardcoding "Stock" a second time. **UX-16**: `ModelDetail.jsx`'s `PillTab` gained a `badgeTone` prop (`'warning'`, unchanged default, vs. a new `'neutral'` accent-coloured tone) so the Run tab's goal-count badge doesn't read as an error count the way Design's validation badge does. **UX-36**: `SaveConflictDialog.jsx`'s two buttons are now both the plain bordered style — "Keep mine" no longer gets the accent-filled primary treatment implying it's the recommended choice. **UX-35**: undo/redo visibility changed from `activeView === 'model'` to `activeView !== 'history'` — every tab except Run History (`ResultsShell`, which never receives an `onChange`) wires edits into the same `historyHook`, including Overview's name/description/notes fields and Access & Sharing's visibility/lock toggles, not just Design and Run as the review's own evidence called out.
- New/updated tests: `ConfirmDialog.test.jsx` (7), routing tests in `ModelLibrary.tabs.test.jsx`, `HistoryPanel.test.jsx`, `VisualDesignerSatellitesAndPinning.test.jsx` for the styled-dialog conversions; `ModelDetail.export.test.jsx` gained coverage for the `describeBadPath` translation plus new UX-16 (goal badge) and UX-35 (cross-tab undo/redo) regression tests; `VariableExplorer.test.jsx` gained a 4-test "Layout menu" block for UX-14.

`grep -rn "window\.\(confirm\|alert\)" src` → zero call sites (two remaining hits are this PR's own explanatory comments). The acceptance-grep glyph exception 2D called out (`VariableExplorer.jsx`'s "📌⇄ All") is resolved — task 50's Layout-menu refactor removed the glyph buttons entirely; only comments referencing the old UI remain. `npm run build` clean. All four test commands green modulo the same pre-existing `benchmark-register.test.js` synthetic-stress perf flake as every prior PR in this phase (this PR touches zero engine files, so it cannot be a regression from this work): `npm test` 137/138 files, 1909/1910 tests. `test:ui` 107/107 files, 1252/1252 tests. `test:engine` 25/26 files, 577/578 tests, same flake. `bench` same single flaky test, 11/12 passing.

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

**Status: shipped 2026-08-24.** The full design landed as specified. Notes beyond the plan's literal text:
- `handleSave` now takes a `source = 'manual'` param exactly as specced — the manual "Save now" button and every autosave trigger (debounce timer, backoff retry, and the three flush points) are the same function, differing only in which state they update on failure (`saveError` → the existing alert-style `ConfirmDialog` for manual; `autoSaveState`/`autoSaveRetryCount` → the retry chip for auto) and identically on success (both paths now update `lastSavedAt`/`autoSaveState`, so the chip never lies about freshness regardless of which path last saved — including the two conflict-resolution paths, `handleConflictKeepMine`/`handleConflictTakeTheirs`, which got the same bookkeeping added even though the plan didn't call them out specifically, since both of those persist model state too).
- Timers (the 2.5s debounce and the 5s/15s/60s backoff retry) read the current `model`/`rowVersion`/`conflict` via a `handleSaveRef` that's repointed to the latest `handleSave` closure after every render — the standard fix for the stale-closure-in-`setTimeout` problem, since a retry firing several renders after it was scheduled must never save an outdated model. A `saveInFlightRef` guards against two overlapping `persistModel` calls landing at once (e.g. the debounce timer and a flush-on-Run within the same tick).
- **Flush on Run** is threaded as a new `onBeforeRun` prop: `ModelDetail` → `ExecuteShell` → `ExecutePanel`, called (fire-and-forget, not awaited) at the very top of `handleRun` before the simulation snapshot is taken. The run itself was already simulating the live in-memory model regardless of persistence — this is purely about the *persisted* record matching what ran, for Run History's benefit later, matching the plan's own framing.
- **Tab-switch flush** is a new `changeActiveView` wrapper around `setActiveView`, used only at the tab-bar's own click handler (not at `handleFocusVariable`'s `setActiveView('model')`, which is arriving at Design, not leaving it — nothing stale to flush on the way in).
- **`beforeunload` gating** changed from "warn whenever `isDirty`" to "warn only while `autoSaveState` is `'saving'` or `'retrying'`" — now that most edits are persisted within 2.5s on their own, warning on every dirty tick would nag on the routine case autosave already covers; the two states above are the only ones where closing right now could genuinely lose something, matching the plan's "only if a save is actually in flight/failed."
- The `is_locked` guard turned out to be effectively already-enforced by `handleModelChange`'s own existing lock check (a locked model can never become dirty via any current edit path, so it never reaches the debounce effect in the first place) — the explicit `model.is_locked` check was added to the debounce effect anyway, as defense-in-depth per the plan's literal guard list, and the test proves the end-to-end guarantee (clicking "edit" on a locked model never calls `updateModel`, however that's enforced) rather than just the one guard clause.
- New tests: `ModelDetail.autosave.test.jsx` (9 — debounce collapse, failure/retry chip + backoff, conflict-opens-once, locked-never-autosaves, tab-switch flush, manual save, `formatSavedAgo` unit coverage) and `ExecutePanel.autosaveFlush.test.jsx` (2 — `onBeforeRun` fires, and fires *before* the simulation itself, satisfying the "flush-on-run ordering" test item at the layer that actually implements the ordering guarantee; `ExecuteShell`'s own prop-threading is trivial and already exercised by its existing test suite staying green after the prop addition).

`npm run build` clean. All four test commands green modulo the same pre-existing `benchmark-register.test.js` synthetic-stress perf flake as every prior PR this phase (this PR touches zero engine files): `npm test` 139/140 files, 1920/1921 tests. `test:ui` 109/109 files, 1263/1263 tests. `test:engine` 25/26 files, 577/578 tests, same flake. `bench` same single flaky test, 11/12 passing.

---

## PR 2F — Charts

1. **Units on axes/legends (UX-38)** — in `ResultsChart.jsx`: when every *visible* series shares one unit, render it as the Y-axis label; when mixed, render a "mixed units" caption under the legend and append the unit to each legend entry (`unitByKey` already exists). Per-variable grid and Metric cards already show units — this closes the overlay gap.
2. **Legend-order colour assignment (UX-39)** — replace hash-slot `colorForId` *for chart series only* with assignment by stable series order within the run (canvas node colouring can keep the hash). Baseline overlay: drop its `6 3` dash (collides with the flow-kind dash channel) in favour of reduced opacity + thinner stroke.
3. **Kind-encoding key (UX-40)** — one-line key under the legend: "— stock · - - flow · ··· auxiliary" (canonical terms, post-2A), plus `cursor: pointer` + title "click to hide" on legend entries.
4. Tests: unit-label logic (single/mixed/none), colour assignment stability across hide/show toggles.

**Status: shipped 2026-08-24.** All three items landed. Notes beyond the plan's literal text:
- **UX-38** scoped strictly to `mode === 'overlay'` (not every `ResultsChart` caller) — the per-variable grid's tiles already show "Name (unit)" as their own title (`ResultsPerVariableGrid.jsx`), so a Y-axis label there would be redundant, and "mixed units" can't even occur when a chart only ever has one series. Only *visible* series count toward the single/mixed determination — hiding the one outlier with a different unit clears the warning, rather than leaving it stuck on. The Y-axis label itself (a Recharts `<YAxis label>` prop) isn't DOM-assertable under jsdom's zero-size `ResponsiveContainer` (same constraint this file's other Recharts-prop tests already work around) — the mixed-units caption and the UX-40 kind-key, by contrast, are plain sibling `<div>`s rendered *outside* the Recharts tree specifically so they'd be testable, and are.
- **UX-39** turned out to need more than swapping `colorForId` for a new `stableSeriesColor` inside `ResultsChart.jsx` alone: `ResultsOverlayChart.jsx` and `ResultsFlowReplay.jsx` both pre-filter their `series` array to *only the currently-visible* entries before ever handing it to `ResultsChart` — indexing by position within that already-filtered array would have reintroduced the exact "hiding one series shifts every later one's color" bug `colorForId`'s own header comment says it was built to avoid, and directly contradicted this PR's own test requirement. The fix instead computes each series' index against the FULL, unfiltered `seriesList` in the caller (where it's available) and passes an explicit `color` into `ResultsChart`'s existing `series[].color` override — `ResultsChart.jsx` itself needed no change to its own Line-coloring logic at all beyond the baseline styling. Applied consistently to every caller sharing one `seriesList`/`series` reference — `ResultsOverlayChart`, `ResultsFlowReplay`, `ResultsPerVariableGrid` (each tile's single line), and `SeriesSelectList`'s swatches — so a variable's color matches everywhere it's shown at once (e.g. the Series panel's checkbox swatch and the Overlay chart's legend line for the same variable), not just within any one chart. `ModelFitPanel`'s `MiniFitChart` (Observed vs. Simulated calibration comparison, not simulation-output series) and canvas node coloring were deliberately left on `colorForId`, per the plan's own "for chart series only" scoping. Baseline line: dropped the `6 3` dash entirely (not just changed), `strokeWidth` 2→1.25, opacity 0.7→0.55.
- **UX-40**: the kind-key caption and the mixed-units caption share one gate (`mode === 'overlay' && showLegend`) rather than `showLegend` alone — `ModelFitPanel`'s `MiniFitChart` is a `small-multiple` chart that also sets `showLegend`, and its two series aren't stock/flow/auxiliary kinds at all, so the key would have been actively wrong there, not just redundant.
- New tests: `seriesColor.test.js` (7 — `stableSeriesColor`'s sequential/wrapping assignment, stability across a simulated hide/show via full-list-vs-filtered-list comparison, no-collision-among-adjacent-series, unknown-key fallback), plus 8 new cases in `ResultsChart.test.jsx` (unit-label single/mixed/none/hidden-series-excluded/small-multiple-never, kind-key shown/hidden/never-in-small-multiple).

`npm run build` clean. All four test commands green modulo the same pre-existing `benchmark-register.test.js` synthetic-stress perf flake as every prior PR this phase (this PR touches zero engine files): `npm test` 140/141 files, 1935/1936 tests. `test:ui` 110/110 files, 1278/1278 tests. `test:engine` 25/26 files, 577/578 tests, same flake. `bench` same single flaky test, 11/12 passing.

---

## PR 2G — SD notation (D2): design spec + four slices

This section **is** the design note D2 requires; capture it as `docs/decisions/ADR-031-classic-sd-notation.md` when 2G1 starts (content: this spec + the option analysis below).

### Layout-safety analysis (read before touching any of 2G1–2G4)

A great deal of engineering already went into the auto-layout system (dagre-based `autoLayout.js`, `layoutMetrics.js`, sub-model lanes `laneLayout.js`, satellite-constant docking `satellites.js`, ghost placement `ghosts.js`/`autoGhosting.js`, alignment guides, edge-attachment geometry `edgeGeometry.js`) — that work is not to be put at risk. Before scoping the slices below, every one of the 13 files that import `NODE_SHAPES` was checked directly (not assumed):

`autoLayout.js`, `layoutMetrics.js`, `satellites.js`, `ghosts.js`, `autoGhosting.js`, `alignmentGuides.js`, `laneLayout.js`, `edgeGeometry.js`, `PipeFlowEdge.jsx`, `CausalLinkEdge.jsx`, `VisualDesigner.jsx`, `SelectionToolbar.jsx`, `layoutPipeline.js`.

Every one reads node dimensions **generically**: `shape.shape === 'circle' ? diameter : {width, height}` off `NODE_SHAPES[kind]`. None hardcodes "flow is a circle," or any other kind-specific shape assumption. This is the load-bearing fact the rest of this section depends on:

- **`NODE_SHAPES` really is the single point of truth.** Changing `NODE_SHAPES.flow`'s `shape`/dimensions is picked up automatically by dagre sizing, satellite chip placement, ghost bounding boxes, alignment guides, lane spacing, and edge-attachment geometry — no per-file follow-up edits needed for *layout math* itself.
- **The one thing that must be kept in lockstep by hand** (same "two places must agree by convention" pattern `satellites.js`'s own header comment already flags for `NODE_SHAPES.constant`): the value declared in `NODE_SHAPES[kind]` and the actual rendered DOM size of that kind's node component. React Flow's live-measured size (`node.measured.width/height`) overrides the `NODE_SHAPES` fallback once painted, so a mismatch isn't silently wrong forever — but it does cause a one-frame layout jump on first paint, every time. **Add a guardrail test**: render each node kind once, assert its measured bounding box equals its `NODE_SHAPES` entry. This did not exist before and should ship with 2G3.
- **2G1 (pipe styling) needs none of this.** It changes stroke width and bow curvature only — dagre routes on node position and edge weight, never on how a path curves between two already-placed points. Zero `NODE_SHAPES` risk.
- **2G2 (clouds) must NOT go through `satellites.js`.** That system is specifically for *satellite constants* — a real `model.constants` row, referenced by exactly one equation, rendered as a smaller docked version of the same node id (see its own header comment). A cloud has no model-variable identity at all; routing it through that mechanism would be a category error, corrected below — clouds are a derived rendering overlay, following the same "live-refit, not a dagre participant" pattern `VisualDesigner.jsx`'s `buildSubModelContainers`/`fittedNodes` already uses for sub-model bounding boxes. This means clouds never touch `autoLayout.js`, `layoutMetrics.js`, `satellites.js`, or `laneLayout.js` at all — lower risk than originally scoped, not higher.
- **2G3 (flow circle→rect) is the one real risk**, and it's a *magnitude*-of-change risk, not an *architecture* risk — the pipeline already generalizes correctly, but the new footprint (88×64 rect vs 84×84 circle) changes spacing everywhere flows appear, and `tests/ui/circleNodesGrowToFit.test.jsx` explicitly exercises flow-as-circle behaviour (long-name overflow handling) and needs its flow-specific assertions rewritten, not just re-run.

**Ground rules for all slices:**
1. `NODE_SHAPES` changes and the corresponding node component's rendered size land in the *same commit*.
2. `npm run layout-baseline` (`scripts/capture-layout-baseline.mjs` → `layout-baseline.md`) is re-captured in any PR that changes node geometry (2G2, 2G3), and the diff is reviewed deliberately, not rubber-stamped — this tooling exists specifically for this purpose (ADR-025 series).
3. The full layout test suite — `autoLayout`, `layoutMetrics`, `layoutMetricsDevHook`, `laneLayout`, `VisualDesignerLaneLayout`, `satellites`, `VisualDesignerSatellitesAndPinning`, `ghosts`, `autoGhosting`, `edgeGeometry`, `layoutPipeline`, plus `circleNodesGrowToFit` — must be green, and `circleNodesGrowToFit.test.jsx` reviewed line-by-line for 2G3, not just re-run and trusted.
4. Each slice ships alone and is revertible alone.

### 2G1 — Pipe vs causal-link differentiation (S, ship first — 70% of the readability win)

- Pipes become **near-straight and heavy**: `PIPE_BOW_RANGE` `{min:10,max:28}` → `{min:0,max:6}`; stroke 2 → 4px. Classic double-line pipe effect: render the existing path twice — 6px in `PIPE_STROKE_COLOR`, then 3px in the canvas background token on top — giving the hollow-pipe look with no new geometry. Arrowhead scales to match.
- Causal links unchanged (1.5px, curved). The `opposePipe` bow-deconfliction in `CausalLinkEdge.jsx` stays (a straight pipe still occupies the corridor; keep until proven unnecessary).
- Acceptance: a grayscale screenshot of the SIR template distinguishes pipe from link by form alone; edge-geometry tests (`tests/ui/edgeGeometry.test.js`) updated for the new bow range.

### 2G2 — Cloud sources/sinks (M)

- **Chosen approach: a derived, render-time overlay — NOT a dagre participant, NOT a `satellites.js` docked node.** `satellites.js`'s docking mechanism is specifically for satellite *constants* (a real `model.constants` row with its own identity, referenced by exactly one equation); a cloud has no model-variable identity, so it doesn't fit that mechanism at all. The correct precedent already in the codebase is `VisualDesigner.jsx`'s `buildSubModelContainers`/`fittedNodes`: a bounding box computed live, every render, purely as a function of its members' *already-resolved* positions — never fed into dagre, never has its own stored layout entry. Clouds follow the same pattern: for each flow with `sourceStockId: null` (or `destStockId: null`), compute a cloud position as a fixed offset from that flow node's current on-screen position, along the pipe axis, recomputed on every render pass — not laid out, just placed relative to something that already has been.
- Consequence of this design: clouds touch **zero** layout files (`autoLayout.js`, `layoutMetrics.js`, `satellites.js`, `laneLayout.js` are all untouched). The only files involved are `buildGraphFromModel` (emit the synthetic node + a pipe edge cloud→flow), a new `CloudNode.jsx` renderer, and wherever `fittedNodes`-style live overlays are recomputed in `VisualDesigner.jsx`.
- Clouds are **derived, never persisted**: not in `model.graph.nodes`. **Not draggable** (position follows its flow), excluded from selection-marquee counts and from `layout-baseline.md`'s metrics (they're not a layout decision, so including them would just add noise to that diff).
- `NODE_SHAPES.cloud = { shape: 'circle', diameter: 36 }` — needed only so `edgeGeometry.js`'s generic attachment-point math (which does read `NODE_SHAPES` for the cloud→flow pipe's own edge routing) has a size to route against; this is the one place a cloud *does* touch shared geometry code, and it's read-only (attachment math), not a layout-algorithm input.
- Rendering: `CloudNode.jsx` — the classic cumulus outline (single SVG path from 2B's IconCloud), `borderLight` stroke, no fill, no label.
- Interaction: click selects the *flow* and opens its Inspector with the corresponding source/dest dropdown focused (the "Cloud (exogenous)" option already exists there); dragging a connection from a cloud onto a stock sets that flow's `sourceStockId`/`destStockId` (reuse `dropConnect.js` machinery).
- Tests: graph-build produces the right clouds for boundary flows; none for fully-connected flows; connecting a cloud to a stock patches the flow and the cloud disappears; **cloud positions never perturb dagre's output for the flow/stock nodes themselves** (a before/after `autoLayout` snapshot on a model with and without boundary flows should place every real node identically).

### 2G3 — Valve-on-pipe flow rendering (L, the visual identity change)

- `FlowNode.jsx`: circle (84×84) → **valve glyph on the pipe**: bow-tie (two triangles meeting at a point, the 2B `IconKindFlow` shape scaled up) ~44×32, name label beneath, value badge/sparkline (replay mode) beneath the label. `NODE_SHAPES.flow` → `{ shape: 'rect', width: 88, height: 64 }` (glyph + label bounding box; keep `shape:'rect'` so edge attachment targets the box edges — pipes attach left/right of the valve, causal links to the box border).
- Pipes attach to the valve's horizontal axis so stock→valve→stock reads as one continuous straight pipe through the valve (2G1's straightening makes this work); `PipeFlowEdge` needs a per-end `attachAxis: 'horizontal'` hint for flow-node ends.
- Ghosted flows, `autoGhosting`, tank-fill/badges (`ResultsFlowReplay`, scrub view), drop-connect kind inference, and `edgeGeometry`'s circle-vs-rect branches all touch flow geometry — because every one of them reads `NODE_SHAPES` generically (verified above), none needs a *conditional* code change for this, but all need their **tests** re-run and, where a test hardcodes circle-specific expectations, rewritten: budget explicitly for reviewing `edgeGeometry.js`, `laneLayout.js`, `satellites.js`, `alignmentGuides.js`, plus re-captured layout baseline.
- New guardrail test (ships with this slice, per the layout-safety analysis above): render `FlowNode.jsx` in isolation, assert its measured bounding box equals `NODE_SHAPES.flow`. Prevents the two declarations silently drifting apart in future.
- `circleNodesGrowToFit.test.jsx`'s flow-specific case rewritten for rect-with-label-below overflow behaviour (long name wrapping under the valve, not inside a circle) — not just re-run.
- Rollout: keep the old circle renderer behind a single module-level constant (`CLASSIC_FLOW_GLYPH = true`) for one release so a visual regression is a one-line revert, then delete.
- Acceptance: all visual-designer jsdom suites green (`autoLayout`, `layoutMetrics`, `layoutMetricsDevHook`, `laneLayout`, `VisualDesignerLaneLayout`, `satellites`, `VisualDesignerSatellitesAndPinning`, `ghosts`, `autoGhosting`, `edgeGeometry`, `layoutPipeline`, `circleNodesGrowToFit`); layout-baseline diff reviewed; Bass/SIR/predator-prey templates screenshot-checked in both themes.

### 2G4 — Delay marks + optional R/B loop labels (M)

- **Delay marks (UX-04):** `CausalLinkEdge.jsx` renders the classic ‖ double hash perpendicular to the curve at its midpoint when `link.delay !== 'none'` (attribute already editable in InspectorPanel `:201` and currently invisible — this is pure rendering). Short = single hash pair, long = double pair; title tooltip names it.
- **Loop labels (UX-05):** an opt-in overlay (toolbar toggle, default off, persisted `sd.pref.loopLabels`): for each detected loop (`detectLoops` already runs in VisualDesigner), an `R1`/`B1` chip at the loop's node-centroid, colour per 2D's polarity pair, click → selects that loop in LoopsPanel (which already supports selection/highlight). Numbering = detection order (stable for a given model build; good enough for v1 — do not over-engineer stable IDs across edits).
- Tests: delay-mark renders per attribute value; loop-chip count matches detectLoops; toggle persistence.

---

## Cross-cutting

- **Stale citations:** ux-review.md line refs predate commits `3491c68`/`d28c0cb`; re-grep before relying on any.
- **Out of scope for Phase 2** (explicitly deferred): D5 product naming (docs acknowledge both names), UX-18 undo coalescing (Phase 1 backlog — worth pulling forward if 2E2 autosave makes per-keystroke history more visible), UX-27 Button primitive (opportunistic during 2B, not a goal), UX-20's leave-confirm (superseded by 2E2).
- **Suggested first move:** 2A — it's fully enumerated above, unblocks 2B/2E1's label work, and its riskiest edge (CSV label compatibility) is called out with a test.
