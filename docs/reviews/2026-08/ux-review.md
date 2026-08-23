# SD Studio ("Loop") — Detailed UX Review

**Scope**: full read of `src/ui/` (ModelDetail, visual-designer, editors, execute, shared, library) plus `src/shared/nodeLabels.js` and token/theme infrastructure. All findings cite actual source. Paths are relative to the repository root.

**Overall impression**: this is an unusually thoughtful codebase — buffered rename fields, cascade-aware delete confirmation (`ConfirmDeleteDialog`), optimistic-concurrency conflict handling with automatic backups (`SaveConflictDialog`), a colour-blind-validated chart palette, a high-contrast theme, and one-shot coach marks are all better than typical. The dominant UX risks are (a) departure from standard SD diagram notation, (b) a deep/wide tab lattice with vocabulary that has forked from SD canon in some places but not others, and (c) several correctness-adjacent inconsistencies (rename semantics, undo granularity) that will bite exactly the non-developer audience the app targets.

---

## 1. Icon & symbol standardisation / SD notation

**[UX-01] Flows are drawn as circles, not pipe-and-valve** — **High**.
Evidence: `src/ui/visual-designer/nodes/FlowNode.jsx:24` (`width: '84px', minHeight: '84px', borderRadius: '50%'`), `nodeShapes.js:11` (`flow: { shape: 'circle', diameter: 84 }`), and `edges/PipeFlowEdge.jsx:12,71` renders the stock↔flow "pipe" as a thin curved bezier (`PIPE_BOW_RANGE {min:10,max:28}`).
Why it matters: every Vensim/Stella/iThink user reads a stock-flow diagram as *rectangle → double-line pipe with valve (bow-tie) → rectangle*. Here a flow is an ellipse visually almost identical to an auxiliary (also a circle, `nodeShapes.js:12`), differing only in border colour. The conserved "material" backbone — the single most important structural distinction in SD — is not visually privileged. A senior modeller will misread flows as auxiliaries on first contact.
Remediation: render flows as a valve glyph sitting on a straight, thick (or double-line) pipe segment between its stocks; keep the label below the valve. At minimum, give pipe edges a dramatically heavier stroke than causal links (see UX-03) and put a valve marker at the edge midpoint.

**[UX-02] No cloud sources/sinks on the canvas** — **High**.
Evidence: `grep -ri cloud src/ui/visual-designer` matches only the Inspector's dropdown text (`InspectorPanel.jsx:431,437` — `<option>Cloud ☁ (exogenous)</option>`) and a comment in `laneLayout.js:132`. `VisualDesigner.jsx:350-351` only creates a pipe edge when `sourceStockId`/`destStockId` exist — a boundary flow simply has *no* pipe on that side.
Why it matters: in SD notation the cloud is a first-class statement ("this material crosses the model boundary"). Here the boundary is *invisible*: an inflow from nowhere looks identical to a flow someone forgot to connect. Model-boundary critique — a core Forrester-Sterman practice — becomes impossible from the diagram alone.
Remediation: render a small cloud glyph node at the open end of any flow whose source/dest is null, and make dragging from the cloud a way to attach a stock.

**[UX-03] Pipes and causal links are nearly indistinguishable** — **High**.
Evidence: causal links: `stroke: d.borderLight, strokeWidth: 1.5`, curved (`CausalLinkEdge.jsx:116`); pipes: `strokeWidth: 2`, curved with a gentler bow, same arrowhead marker (`VisualDesigner.jsx:2685-2688`, `PipeFlowEdge.jsx`). Both are floating curved bezier arrows.
Why it matters: conservation (physical flow) vs information (causal influence) is *the* semantic split of stock-flow diagrams. A 0.5px stroke difference and hue are the only cues; on a dense model the two edge classes merge. SD tools solve this with straight double-line pipes vs thin curved connectors.
Remediation: pipes straight/orthogonal and ≥4px (or double-stroked), causal links thin and curved. This also removes the need for the `opposePipe` bow-deconfliction machinery (`CausalLinkEdge.jsx:42-56`).

**[UX-04] Link delay attribute has no diagram notation** — **Medium**.
Evidence: `InspectorPanel.jsx:200-206` lets users set `delay: none|short|long` on a causal link, but `CausalLinkEdge.jsx` never renders it (no delay handling anywhere in `edges/`).
Why it matters: the "‖" delay mark on a link is standard CLD notation and drives loop-behaviour intuition (oscillation). Data users enter is silently invisible.
Remediation: draw the conventional double hash across the mid-curve when `delay !== 'none'`; tooltip with short/long.

**[UX-05] No on-diagram loop labels (R1/B1)** — **Medium**.
Evidence: loops are detected (`detectLoops`, `VisualDesigner.jsx:1152`) and listed in `panels/LoopsPanel.jsx` and the Loop Inspector (`InspectorPanel.jsx:230-231` shows `R/B` + REINFORCING/BALANCING), but nothing renders a loop identifier on the canvas itself.
Why it matters: Vensim/Stella users annotate loops in the diagram; loop markers are how a CLD communicates its story to stakeholders. Here the knowledge is trapped in a side panel.
Remediation: optional canvas overlay placing an `R1`/`B1` rosette (with circular arrow indicating direction) at each loop's centroid, linked to LoopsPanel selection.

**[UX-06] Three coexisting icon systems plus leftover emoji/typographic glyphs** — **Medium**.
Evidence: (1) `shared/Icon.jsx` (lucide-style SVG, 24-viewBox, 2px stroke); (2) `shared/headerIcons.jsx` (a second SVG set, 13px default, duplicating an info/help style); (3) typographic glyphs throughout: `▭ ▶ ◯ ⊙` (NodePalette.jsx:14-17, VariableExplorer.jsx:9-12, GuidedAddFlow.jsx:7-19), `↩ ↪` undo/redo (ModelDetail.jsx:480-501), `☰` and `⚙` (RunControls.jsx:48,54,68), `⏮ ⏪ ▶ ⏸ ⏩` (TimeScrubber.jsx:42-48), `⧉` duplicate (SelectionToolbar.jsx:76, InspectorPanel.jsx:350, ModelLibrary.jsx:88), `⚠` (InspectorPanel.jsx:143), and remaining true emoji: `📈` (FormsEditor.jsx:34), `📌⇄ All` (VariableExplorer.jsx:182), `☁` (FormsEditor.jsx:407,413; InspectorPanel.jsx:431,437).
Why it matters: `Icon.jsx`'s own header (lines 1-8) explains exactly why emoji glyphs are bad (OS-dependent rendering, can't theme) — yet the migration is incomplete, so weight/size/metaphor vary across adjacent controls (e.g. RunControls mixes `⚙` text glyph with `IconTarget` SVG in the same row, lines 54-58).
Remediation: finish the migration to `Icon.jsx` (add Undo/Redo, Menu, Gear, media-transport, Duplicate, Cloud, Pin icons); fold `headerIcons.jsx` into it; reserve `▭ ▶ ◯ ⊙` only if intentionally kept as *node-kind* mnemonics, in which case document them as such.

**[UX-07] "✕" is semantically overloaded (destructive vs benign)** — **Medium**.
Evidence: same glyph means *delete variable* (`FormsEditor.jsx:357-360`), *delete model* (`ModelLibrary.jsx:97-99`), *detach evidence* (`InspectorPanel.jsx:114`), *collapse panel* (`LoopsPanel.jsx:63-66`, `VariableExplorer.jsx:155-158`), *dismiss hint* (`DismissibleHint.jsx:50`), *close dialog* (`ConfirmDeleteDialog.jsx:93`), *clear focus* (`VariableExplorer.jsx:188`), and *close add-menu* (`NodePalette.jsx:87`).
Why it matters: users learn "✕ collapses panels" then hit the ✕ on a variable card in Define and delete it — and when there is no cascade, `handleDelete` deletes with **no confirmation at all** (`FormsEditor.jsx:193-194`). Undo exists but is undiscoverable at that moment.
Remediation: `IconTrash` for deletes, chevrons for collapse, ✕ only for close/dismiss; route even cascade-free variable deletes through a lightweight confirm or a toast-with-undo.

**[UX-08] "▶" means both "Flow" and "Play/Run"** — **Low**.
Evidence: flow-kind icon (`NodePalette.jsx:15`, `GuidedAddFlow.jsx:12`, `VariableExplorer.jsx:10`) vs `'▶ Run & Save'` (`RunControls.jsx:40`) and play (`TimeScrubber.jsx:46`).
Why it matters: in an SD tool "flow" and "run" are both core nouns; one triangle for both invites mis-mapping, especially in the Flow results view.
Remediation: a valve/bow-tie mnemonic for flows resolves this and UX-01 together.

**[UX-09] Desktop Help button is a "?" text glyph while an SVG HelpIcon exists** — **Low**.
Evidence: `headerIcons.jsx:30-32` ("Only used inside HeaderAccountMenu today — the desktop icon-button row keeps its existing plain '?' glyph"), `TopBarActions.jsx:120-123`, and `WelcomeModal.jsx:169` also uses the `?` span.
Remediation: use `HelpIcon` everywhere; delete the exception.

**[UX-10] Define sub-tab icons are declared but never rendered** — **Low**.
Evidence: `FormsEditor.jsx:29-37` defines `icon:` per tab; the tab renderer (`FormsEditor.jsx:635-645`) outputs only `tab.label`. The kind-colour coding that Draw's palette teaches is absent from Define's tabs.
Remediation: render the kind glyph + colour dot in the pill, reinforcing the cross-tab colour language (`sdStock` blue, `sdFlow` teal, …).

---

## 2. Information architecture & navigation

**[UX-11] The tab lattice is deep, wide, and reuses names at different levels** — **High**.
Evidence: top pills Overview / Design / Run / Results / Access & Sharing / Versions (`ModelDetail.jsx:384-391`); Design sub-tabs Table / Draw / Define / Describe / Interview (`ModelDetail.jsx:539-550`); Run sub-tabs Run / Sensitivity / Scenarios / Model Fit / AI Insights (`ExecuteShell.jsx:10-16`); Run results views Overlay / Per variable / Table / Flow (`ExecutePanel.jsx:29`); plus a *fourth* mode axis inside Draw: Design vs "Amounts + Flows" view (`VisualDesigner.jsx:692-727`). Name collisions: "Table" is a Design sub-tab *and* a Run results view; "Flow" is a variable kind *and* a results view; "Run" tab contains a "Run" sub-tab; "Design" is a top pill *and* a canvas view segment.
Why it matters: a policy analyst faces up to four stacked levels of mode (pill → sub-tab → view toggle → canvas view) with duplicate names; "where am I?" cost is high, and the Help Assistant already has to maintain a lossy mapping to cope (`ModelDetail.jsx:414-421`).
Remediation: collapse "Model Fit" into Run (it's a passive overlay on the current result), rename the Run-tab's results-view "Table" → "Data" and "Flow" → "Diagram", rename the canvas "Design/Amounts + Flows" segment to "Full / Stocks & Flows", and consider merging Describe+Interview into one "AI" entry with an internal switch.

**[UX-12] "Run" vs "Results" top tabs both mean results — and "Results" is actually history** — **Medium**.
Evidence: fresh-run results render inside the Run tab (`ExecutePanel.jsx:310-377`); the top-level tab labelled `Results` is keyed `'history'` and mounts `ResultsShell` (saved runs) (`ModelDetail.jsx:388,603`).
Why it matters: the natural first read is "Run executes, Results shows the output" — but output appears under Run, and Results shows *past* runs. The italic "Showing your last run this session" note (`ExecutePanel.jsx:322-326`) is a patch over this structural ambiguity.
Remediation: rename the history tab "Run History" (its inner panel is already `HistoryPanel`), or move current-run results under it as its first sub-tab.

**[UX-13] Cross-mode jumps expose the seams between the five editors** — **Medium**.
Evidence: Lookup-curve editing from the canvas forces a tab jump via a button labelled *"Edit in Define → Table Functions"* (`InspectorPanel.jsx:529-533`) — but that tab is now labelled *"Lookup Curves"* (`nodeLabels.js:38-41`), so the button names a destination that doesn't exist on screen. The one-shot hint explaining that five sub-tabs edit the same model (`ModelDetail.jsx:564-566`) shows once per browser, ever (`DismissibleHint` localStorage), then the relationship is never restated.
Remediation: fix the stale label; add a persistent, subtle "editing the same model" affordance (e.g. shared dirty-dot on all Design sub-tabs); consider inlining the curve editor into the Inspector (a mini `TableCurveEditor` exists).

**[UX-14] Auto-layout controls are cryptic and split across surfaces** — **Medium**.
Evidence: three footer buttons `⇄ Auto`, `⇄ Amounts+Flows`, `📌⇄ All` (`VariableExplorer.jsx:166-183`), a "Re-layout" pane context-menu item (`VisualDesigner.jsx:2753`), a per-sub-model "Re-layout this sub-model" (`:2798`), and `window.confirm` before "Re-layout all" (`:2284`). The pin/unpin model behind them ("dragging IS the pin signal", `PinnedBadge.jsx:12-15`) is only discoverable through a right-click menu or a 16px badge tooltip.
Why it matters: layout is how SD users groom diagrams for stakeholders; "📌⇄ All" is not self-explanatory, and the pin-on-drag side effect changes future layout behaviour invisibly.
Remediation: one "Layout" dropdown (Tidy unpinned / Tidy stocks & flows / Reset all incl. pinned), with a first-run explanation of pinning; give the buttons words, not glyph compounds.

**[UX-15] Dead legacy editor files still ship** — **Low**.
Evidence: `StocksTab.jsx`, `FlowsTab.jsx`, `AuxiliariesTab.jsx`, `ConstantsTab.jsx`, `TableFunctionsTab.jsx`, `SubscriptsTab.jsx`, `SectorsTab.jsx`, `GoalsTab.jsx`, `ExperimentTab.jsx` have no importers (grep shows only self-references); `FormsEditor.jsx:244-248` admits they're "kept only as a record".
Why it matters: not user-facing, but it misleads contributors (and reviews like this one — the brief assumed these tabs were live) and risks divergent fixes.
Remediation: delete or move to `docs/attic/`.

**[UX-16] Goals are buried behind a toggle inside the Run tab** — **Low**.
Evidence: `GoalsPanel` only renders when the `Goals` toolbar toggle is on (`ExecutePanel.jsx:300`, `RunControls.jsx:56-58,69-72`); nothing in Design mentions goals/targets.
Why it matters: for policy modellers, target behaviour ("reference mode + goal") is part of *conceptualisation*, not just execution; discoverability is near zero.
Remediation: surface goal count as a badge on the Run pill, or list goals in the Overview tab.

---

## 3. Ease of use / workflow (create → define → connect → run → inspect)

**[UX-17] The guided add-variable quiz is mandatory for the four core kinds** — **Medium**.
Evidence: the palette hides stock/flow/aux/constant behind a single "+" that opens `GuidedAddFlow` (`NodePalette.jsx:24-25,62-64`); a two-question modal (`GuidedAddFlow.jsx:5-31`) precedes *every* add unless the user discovers "Show all four types" (one click, not remembered) or drag-from-VariableExplorer.
Why it matters: excellent for a first-time analyst; a tax on everyone after model #1. An experienced Vensim user adding twenty variables answers the quiz (or clicks "Show all") twenty times — nothing persists the preference.
Remediation: remember "Show all four types" (localStorage, same `sd.hint.*` convention), or graduate to the flat four-button palette after N successful adds.

**[UX-18] Undo history is per-keystroke and capped at 50 — structural undo can be silently evicted** — **High**.
Evidence: `useModelHistory.js:3` (`MAX_HISTORY = 50`); every text field pushes on change: `FormsEditor.jsx:233-235` + description textarea `:259`, `InspectorPanel.jsx:308-315` (name `:362`, description `:465`), `OverviewTab.jsx:97,112`.
Why it matters: typing a 60-character description creates 60 history entries, evicting the canvas restructure the user did minutes ago; Ctrl+Z then undoes one character at a time. For non-developers, "undo my delete" is the safety net the delete UX relies on (`FormsEditor` deletes without confirm when no cascade, UX-07) — and it can be gone.
Remediation: debounce/coalesce text edits into one history entry per field-blur (the buffered `CardNameField` pattern already exists at `FormsEditor.jsx:63-108` — apply it to descriptions/equations or coalesce in `historyReducer` by patch identity), and raise the cap for structural ops.

**[UX-19] Inspector "Name" field bypasses rename propagation — silent equation orphaning** — **High**.
Evidence: `InspectorPanel.jsx:361-363` commits `updateItem({ name })` on every keystroke via the generic list-map (`:308-315`), which does **not** call `renameVariableEverywhere` and has no collision check. Every other rename path does: Define (`variableFieldUpdate.js:31-34`), Table (`TableTab.jsx:578`), canvas label (`VisualDesigner.jsx:1975`). Equations reference variables by name, so renaming "Population" in the Inspector breaks `birth_rate * Population` everywhere, one keystroke at a time — the exact corruption class `FormsEditor.jsx:56-62`'s comment describes fixing elsewhere.
Why it matters: this is the most prominent rename surface on the canvas (the panel next to the selected node). Strategy analysts will not connect "my model shows errors" to "I retyped a name in the side panel".
Remediation: replace with the buffered `CardNameField` and route through `updateVariableField`; or drop the field and keep only the Rename action (`:336`) that already targets the safe canvas path.

**[UX-20] Manual save with minimal dirty affordance; native alert on failure** — **Medium**.
Evidence: dirty state is a 7px unlabelled dot (`ModelDetail.jsx:464`); leaving fires `window.confirm` (`:187`); save failure fires `window.alert` (`:222`); export error uses a multi-line `window.alert` listing JSON paths (`:330-336`) — raw model-JSON paths like `stocks[3].initialValue` shown to non-developers.
Why it matters: the app already has versioning, conflict handling and undo — everything needed for autosave — yet trusts users to notice a dot. Native alerts break the otherwise consistent dialog language and can't be styled/themed.
Remediation: autosave with a visible "Saved · 2m ago" status (conflict dialog already handles the race), replace alerts with the in-app dialog/toast pattern, and translate export-blocking paths into variable names.

**[UX-21] Canvas empty state references removed affordances** — **Low**.
Evidence: `VisualDesigner.jsx:2730`: "Drag or click a shape in the Node Palette to add variables" — but the palette no longer shows the four variable shapes (`NodePalette.jsx:24,59-62`); only "+", table-function, and annotation buttons remain.
Remediation: "Click + to add your first Amount, or drag from the Variables panel."

**[UX-22] Positive: drop-on-empty-canvas connection flow is excellent** — no action needed. `onConnectEnd` turns an aborted connection drag into a "create the destination here" menu with kind inference (`VisualDesigner.jsx:1611-1671`, `dropConnect.js`) — genuinely better than Vensim's equivalent. Noted so it isn't "fixed" away.

---

## 4. Consistency

**[UX-23] Terminology has half-forked from SD canon — and from itself** — **High**.
Evidence: `nodeLabels.js` renames Stock→**Amount** (:13), Auxiliary→**Calculation** (:23), Table Function→**Lookup Curve** (:39), Subscript→**Group** (:44), Sector→**Sub-model** (:55) — while **Flow**, **Constant**, **Causal link**, **Reference mode**, **Polarity** stay as jargon. `TableTab.jsx:25` introduces a *fourth* constant label, "Fixed value", deliberately diverging from `NODE_LABELS` (its own comment says so). `InspectorPanel.jsx:533` still says "Table Functions". The stock explanation (:15) never mentions the word "stock", so a Vensim user searching Help for "stock" gets no bridge; only tableFunction/subscript hints include the "(also called…)" mapping (:40, :45).
Why it matters: the stated audience is *strategy analysts/policy modellers* — many of whom learned SD in Vensim/Stella courses where "stock" and "auxiliary" are the words. Plain language is a defensible choice, but it must be (a) complete, (b) consistent across surfaces, and (c) bridged to the canonical terms everywhere, or the app is hardest to learn precisely for people with prior SD training, and its own XMILE export (`ModelDetail.jsx:307`) speaks a vocabulary the UI never taught.
Remediation: one glossary pass — pick one label per concept, add "(stock)" bridges to every hint/explanation, fix `TableTab`'s "Fixed value" and `InspectorPanel`'s stale "Table Functions", and consider a Settings toggle "Use classic SD terminology".

**[UX-24] Polarity/loop colours reuse the error/success palette** — **Medium**.
Evidence: link polarity `−` renders in `d.danger`, `+` in `d.success` (`CausalLinkEdge.jsx:104`); balancing loops use `d.warning`, reinforcing `d.success` (`InspectorPanel.jsx:224`); the same tokens mean "error/warning/valid" in `ValidationPanel.jsx:37-38` and the save-dirty dot.
Why it matters: a negative polarity or balancing loop is not a problem, but it is painted in problem colours a strip above a real validation banner using the identical hues. Novices infer "red minus = mistake"; the alarm colours also lose salience. And red/green polarity badges are the classic deuteranopia pair distinguished otherwise only by an 11px `+`/`−`.
Remediation: give polarity/loop their own neutral hue pair (e.g. blue/orange from the chart palette) or rely on the +/− and R/B glyphs on a single accent colour; reserve danger/warning/success strictly for status.

**[UX-25] Product identity: "SD Studio" vs "Loop"** — **Medium**.
Evidence: repo/docs say SD Studio (`README.md`, `SD_Studio_Kickstart_Package.md`); every user-visible surface says **Loop** (`ModelDetail.jsx:409`, `AboutModal.jsx:55-63`, `ModelLibrary.jsx:476`, `WelcomeModal.jsx:124`); storage keys are `sd.*` (`ThemeContext.jsx:132`, `DismissibleHint.jsx:5`) and deep links are `/project/{id}` "for portability with Compass and Lens" (`App.jsx:11-14`).
Why it matters: support, docs, and training material will name a product the UI never displays (and "Loop" is also a domain term — feedback loop — used constantly in-app: "LoopsPanel", "Loop Inspector").
Remediation: settle the name; if "Loop" wins, rename the docs and reconsider the collision with feedback-loop vocabulary in UI copy.

**[UX-26] Native `confirm/alert` coexists with styled dialogs for the same class of action** — **Low**.
Evidence: styled `ConfirmDeleteDialog` for variable deletes, but `window.confirm` for deleting an entire *model* (`ModelLibrary.jsx:97`), deleting run records (`HistoryPanel.jsx:52`), re-layout-all (`VisualDesigner.jsx:2284`), and leaving with unsaved changes (`ModelDetail.jsx:187`).
Why it matters: the *bigger* deletions get the cruder, unthemed, unlabeled-button dialog; inconsistent muscle memory.
Remediation: reuse `ConfirmDeleteDialog`'s shell for all destructive confirms.

**[UX-27] No shared Button primitive; ~every file re-rolls button styles** — **Low**.
Evidence: `IconButton.jsx` exists (44px hit area, auto aria-label) but is bypassed by most icon-ish buttons: `ValidationPanel.jsx:94-101`, `LoopsPanel.jsx:63-66`, `InspectorPanel.jsx:352-357`, `ModelDetail.jsx:494-501`; text buttons are ad-hoc inline styles everywhere (compare `ModelDetail.jsx:487-507`, `FormsEditor.jsx:661-664`, `RunControls.jsx:34-39` — three different primary-button treatments).
Remediation: add `Button`/`PrimaryButton` primitives beside `IconButton` and migrate opportunistically; the tokens file already carries everything needed.

---

## 5. Accessibility

**[UX-28] Edge interactions (polarity toggle, edge editor) are mouse-only** — **High**.
Evidence: polarity badge is a `div` with `onClick`, `aria-label`, but no `role="button"`, no `tabIndex`, no key handler (`CausalLinkEdge.jsx:131-149`); the click-anywhere-on-curve editor is a transparent SVG `path` with `onClick` only (`:125-130`). The context-menu alternative ("Add causal link…", `VisualDesigner.jsx:2781`) requires right-click/long-press.
Why it matters: polarity is core model semantics; a keyboard-only or switch user can neither inspect nor change it. The 18px badge is also less than half the app's own 44px touch standard (`IconButton.jsx:4-8`) and a single accidental tap silently *inverts model meaning* with no toast.
Remediation: make the badge a real button (focusable, Enter/Space), enlarge the touch target, and flash a small "polarity → −" confirmation; add link polarity editing to the keyboard-reachable Link Inspector (it shows polarity read-only today, `InspectorPanel.jsx:197`).

**[UX-29] ContextMenu lacks menu semantics and arrow-key navigation** — **Medium**.
Evidence: `ContextMenu.jsx:38-63` — plain `div` of `button`s, no `role="menu"/"menuitem"`, no focus trap, no ArrowUp/Down, Escape only.
Why it matters: it's the *only* path to Add ghost, Pin/Unpin, per-sub-model re-layout (`VisualDesigner.jsx:2772-2826`); screen-reader users get an unannounced floating group.
Remediation: menu roles + roving tabindex + focus first item on open.

**[UX-30] Icon-only glyph buttons with `title` but no `aria-label`** — **Medium**.
Evidence: desktop Undo/Redo `↩/↪` have `title` only (`ModelDetail.jsx:494-501` — the mobile pair at `:478-484` *does* have aria-labels, proving the gap is accidental); FormsEditor expand `▸/▾` and delete `✕` buttons have neither (`FormsEditor.jsx:348-360`); TimeScrubber transport buttons are title-only (`TimeScrubber.jsx:42-48`); RunControls `☰` has no label (`RunControls.jsx:46-48`).
Remediation: sweep for `title`-without-`aria-label`; migrating to `IconButton` fixes it structurally.

**[UX-31] Replay "heat" encoding is colour-only, hard-coded, and unexplained** — **Medium**.
Evidence: `StockNode.jsx:20-24` — stock border ramps through raw `#ff4444…#44bb44` (red↔green, ignoring theme and the high-contrast palette) based on where the current value sits in its range; no legend anywhere explains tank fill or heat colour.
Why it matters: red-green ramp is the canonical CVD failure; the semantics ("extremes red") are a guess even for sighted users; in light theme the raw hexes clash with `sdNodeColors.light`.
Remediation: encode extremity with the existing tank-fill level plus a themed two-hue ramp (`t.lerpColor` exists, `tokens.js:121`), and add a one-line legend to the TimeScrubber bar.

**[UX-32] Focus visibility: inputs set `outline: 'none'` without replacement** — **Low**.
Evidence: `FormsEditor.jsx:142` (`inStyle`), `InspectorPanel.jsx:28`, `EquationEditor.jsx:472`, `VariableExplorer.jsx:153`, `OverviewTab.jsx:69` — all suppress the native focus ring; a few compensate with border-colour change on error only, none on focus.
Remediation: `:focus-visible` border/box-shadow using `d.accent` in the shared input style.

**[UX-33] Positive**: high-contrast theme (`ThemeContext.jsx:56-76`), `prefers-color-scheme` handling, `useCoarsePointer` for input-type-aware hit areas (`useMediaQuery.js:22-33`), keyboard-resizable panels with `role="separator"` (`VisualDesigner.jsx:2913-2921`), and ValidationPanel's keyboard-reachable disclosure (`ValidationPanel.jsx:50-60`) are all above baseline.

---

## 6. Feedback & affordances

**[UX-34] "✓ Run saved" can be shown for a failed save** — **Medium**.
Evidence: `saveSliderRun` (`ExecutePanel.jsx:145-151`) sets `setRunSaved('saved')` *unconditionally* right after scheduling the async `createRun` (lines 149-150), duplicating the success path inside `.then`; a network failure only reaches `console.error` (`:146`, and `:181` for auto-saved runs) — the user still sees "✓ Run saved" (`RunControls.jsx:87`).
Why it matters: run history is the audit trail policy modellers rely on; false success is worse than silence.
Remediation: remove the optimistic duplicate; on error, surface a themed banner with retry.

**[UX-35] Undo/Redo controls vanish outside the Design tab while edits remain possible** — **Low**.
Evidence: buttons gated on `activeView === 'model'` (`ModelDetail.jsx:476,493`), but Run-tab surfaces mutate the model through the same history (RunSettingsPanel/GoalsPanel via `onChange`, `ModelDetail.jsx:597-599`); the global Ctrl+Z listener (`:163-171`) still fires there, invisibly.
Remediation: show (or at least keep keyboard-hinted) undo/redo wherever `onChange` is live.

**[UX-36] Save-conflict dialog's *primary* button overwrites the other person** — **Low**.
Evidence: `SaveConflictDialog.jsx:96-97` — "Keep my changes — overwrite theirs" is the accent-filled primary; "Discard my changes" is secondary. Mitigated well by the automatic version backup (`ModelDetail.jsx:244-273` and the explanatory copy at dialog line 88).
Remediation: make both buttons equal-weight; the auto-backup copy earns the right to keep this low severity.

**[UX-37] Positive**: destructive-delete UX is state of the art — `planVariableDelete` cascade preview with clickable "used by" references (`ConfirmDeleteDialog.jsx:97-129`), double-click guards (`:61-67`, `SaveConflictDialog.jsx:31-47`), and a single delete choke point (`VisualDesigner.jsx:1541-1578`) including interception of React Flow's keyboard delete (`onBeforeDelete`).

---

## 7. Charts / results UX

**[UX-38] Units never appear on chart axes; the Overlay mixes units on one y-axis** — **Medium**.
Evidence: `ResultsChart.jsx:177-181` — `YAxis` has no label and no unit; units surface only in the tooltip (`unitByKey`, `:101,186`). The default Overlay plots all recorded series (people, $/month, dimensionless fractions) on a single linear axis.
Why it matters: SD practice (and Vensim's graph tool) treats units as first-class; unitless axes invite the classic "the fraction line is flat" misreading. The app *collects* units diligently (`FormsEditor.jsx:395` even nags about missing flow units) and then never displays them where comparisons happen.
Remediation: show the unit when all visible series share one (`Y (people)`); when mixed, either split into unit groups (small multiples exist already) or add a "mixed units" caption; put units in the legend labels.

**[UX-39] Hash-based series colouring can put two visible lines on near-identical colours** — **Medium**.
Evidence: `tokens.js:150-158` — the comment itself concedes `colorForId` "can't guarantee two simultaneously visible series always land on non-adjacent slots", leaning on line-style (solid stock / dashed flow / dotted aux in `resultsSeries.js`). But the baseline overlay *also* uses dash `6 3` (`ResultsChart.jsx:247`), colliding with the flow dash channel when comparing runs.
Remediation: assign palette slots by visible-legend order (stable within a run) rather than id hash; give baseline a distinct treatment (reduced opacity + thinner, no dash) so dash stays reserved for kind.

**[UX-40] Legend/kind-encoding is undocumented on the chart** — **Low**.
Evidence: nothing in `ResultsChart.jsx` or the Overlay explains that solid=Amount, dashed=Flow, dotted=Calculation; legend click-to-hide is signalled only post-hoc by strikethrough (`:108-115`).
Remediation: a one-line key under the legend, and a hover affordance (cursor + tooltip "click to hide") the first time.

**[UX-41] Positive**: `paddedAutoDomain` (no forced zero, `ResultsChart.jsx:25-32`), capped scrollable legend (`:200-205`), date-axis mode driven by model time unit (`ExecutePanel.jsx:77`), PNG export, stale-result notice (`:322-326`), sticky mobile scrubber (`TimeScrubber.jsx:116-133`), and run metadata footer (`ExecutePanel.jsx:369-373` — method/DT/seed) are all exactly what reproducibility-minded modellers need.

---

## Prioritised summary

| ID | Title | Severity | Effort |
|----|-------|----------|--------|
| UX-01 | Flows drawn as circles, not pipe-and-valve | High | L |
| UX-02 | No cloud sources/sinks on canvas | High | M |
| UX-03 | Pipes visually indistinguishable from causal links | High | M |
| UX-19 | Inspector Name field bypasses rename propagation | High | S |
| UX-18 | Per-keystroke undo + 50-entry cap evicts structural history | High | M |
| UX-23 | Terminology half-forked from SD canon and inconsistent internally | High | M |
| UX-11 | Four-level tab lattice with duplicated names | High | M |
| UX-28 | Polarity toggle/edge editor mouse-only, tiny, silent | High | S |
| UX-12 | "Run" vs "Results(=history)" naming mismatch | Medium | S |
| UX-34 | False "✓ Run saved" on failed save | Medium | S |
| UX-24 | Polarity/loops reuse error/success colours | Medium | S |
| UX-38 | No units on chart axes; mixed-unit overlay | Medium | M |
| UX-31 | Replay heat colours: red-green, unthemed, no legend | Medium | S |
| UX-07 | "✕" overloaded incl. unconfirmed deletes | Medium | S |
| UX-06 | Three icon systems + leftover emoji/typographic glyphs | Medium | M |
| UX-17 | Guided add-quiz mandatory forever for core kinds | Medium | S |
| UX-20 | Manual save, 7px dirty dot, native alerts | Medium | M |
| UX-13 | Cross-mode jumps + stale "Table Functions" label | Medium | S |
| UX-14 | Cryptic layout buttons ("📌⇄ All") & hidden pin model | Medium | S |
| UX-04 | No delay marks on causal links | Medium | S |
| UX-05 | No on-canvas loop labels (R/B) | Medium | M |
| UX-25 | "SD Studio" vs "Loop" identity split | Medium | S |
| UX-29 | ContextMenu lacks menu roles / arrow keys | Medium | S |
| UX-30 | title-only icon buttons missing aria-labels | Medium | S |
| UX-39 | Hash colour assignment + baseline dash collision | Medium | S |
| UX-08 | "▶" = Flow and Play/Run | Low | S |
| UX-09 | "?" text glyph vs existing HelpIcon | Low | S |
| UX-10 | Define tab icons declared, never rendered | Low | S |
| UX-15 | Dead legacy editor tab files | Low | S |
| UX-16 | Goals hidden behind Run-tab toggle | Low | S |
| UX-21 | Stale canvas empty-state copy | Low | S |
| UX-26 | Native confirm/alert vs styled dialogs | Low | S |
| UX-27 | No shared Button primitive | Low | M |
| UX-32 | `outline:none` without focus-visible replacement | Low | S |
| UX-35 | Undo controls hidden where edits still occur | Low | S |
| UX-36 | Conflict dialog primary = overwrite theirs | Low | S |
| UX-40 | Chart kind-encoding (solid/dash/dot) undocumented | Low | S |

**If only five things get fixed**: UX-19 (data corruption via Inspector rename), UX-18 (undo eviction), UX-01/02/03 as one "SD notation" workstream, UX-23 (terminology glossary pass), UX-28 (polarity accessibility/safety). Together they address the two audiences at once: SD-literate users get a diagram they can read, and novices get a safety net that actually holds.
