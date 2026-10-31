# ADR-044: A Formula Reading View (Plan A)

**Status:** Accepted
**Amended:** October 2026 — the reading view's UI (`FormulaStructureSection.jsx`, `FormulaReader.jsx`) was unmounted when "How this works" replaced it in the Inspector and Define cards, and deleted on 2026-10-31. The engine half (`src/engine/formulaOutline.js`) stays: formula shape checks and the model documentation use it.
**Date:** October 2026

## Context

The electric-supplier model's tariff calculation is one expression with 27
references, four levels of nesting and the same five-term segment mix written
twice — once as a multiplier, once as the denominator of a load-shape ratio:

```
((share_standard * kwh_standard + … ) * (capped_flag * (cap_nonwholesale_unit + …) * seg_cap_factor
  + (1 - capped_flag) * (cap_nonwholesale_unit + … * retail_losses * ( … ) / 10 - our_offer_discount))
  / 100 + days_per_year / 100 * cap_standing_charge * seg_cap_factor) * (1 + dd_buffer)
```

It runs correctly. It cannot be *read*: two of its brackets change what
happens on either side of a `/10`, and nothing in the app says so.

**What Loop already had:** the Explain panel (ADR-042's neighbour work) derives
a variable's formula and everything it is built from — but that is a view
*across* variables. Within one formula there was only the text. Three specific
constraints stood in the way of doing better:

1. `getReferencedVariables` (`src/engine/equations.js`) reduces an `IndexedVar`
   to its base name, so `demand[East]` and `demand[West]` are the same node;
   and `astFor` (`src/engine/modelExplanation.js`) reads only the base
   equation, never `exceptEquations`. Subscripted names therefore lost both
   their element and their per-element formula before any explanation saw them.
2. The equation field's visible text is an `aria-hidden` overlay with
   `pointer-events: none`, over a `<textarea>` whose own text is transparent
   (`EquationEditor.jsx`). The glyphs you can see cannot receive a hover.
3. The tokenisers disagree: `tokenizeFormula` (`formulaHighlight.js`) is
   tolerant and colour-classifies names but discards source offsets; the
   engine's own `tokenise` records `start`/`end` but throws on invalid input.

**The design question** was whether to make long formulas impossible (split
every subexpression into a named variable) or to make them readable. Formula
length and element count are the same budget: a model with hundreds of
elements stays navigable partly *because* one formula is long. Splitting is a
real, permanent change to the model — it adds elements to the canvas and to
every list, chart and export — and it is the author's decision, not the
reader's.

## Decision

**Build a reading layer, not a splitter.** Nothing is written to `model_json`,
no variable is created, and the equation is untouched. Everything is computed
from the AST the engine already parses, at render time.

1. **`src/engine/formulaOutline.js`** (new, pure).
   - `buildFormulaOutline(ast)` — the formula as nested blocks: sums with
     signed terms, products with `×`/`÷` factors, powers, `IF_THEN_ELSE`,
     function calls, and the `flag × A + (1 − flag) × B` idiom named as
     "either/or on <flag>". Each block has a one-line rendering that
     **parenthesises where the parenthesis changes the meaning** — a sum
     inside a product, a subtraction or division on the right of its own
     operator — so the outline never reads as a formula the engine would not
     run.
   - `formulaSize` / `overBudget` / `sizeWords` — references, operators,
     function calls, depth. `FORMULA_BUDGET` is 8 references and 3 levels
     deep, and it is a **warning, never a gate**: this model exceeds it and
     refusing to save it would be absurd.
   - `findRepeatedParts` — structural keys, so the two copies of a
     subexpression are found, badged with the same letter, and never confused
     with a similar-looking one. Only substantial repeats are marked (≥5
     nodes, ≥2 references); `x * y` appearing twice is not news.
   - `outlineToText` — the same tree as indented text, for print and
     Markdown.
2. **`src/ui/shared/FormulaReader.jsx`** — the outline, rendered. Blocks
   collapse; a repeated block carries its badge; a variable name is a button
   that selects the variable on the canvas and shows a peek on hover.
3. **`VariablePeek.jsx` + `peekVariable` (`modelExplanation.js`)** — name,
   kind, units, the author's description, the value or equation, the
   sub-model. When there is no description it says so and shows the equation
   instead; a card that renders empty teaches people to stop hovering.
4. **The Inspector's "How this formula is built"** section, directly under
   the equation field, open by default when the formula is over budget and
   folded below it. It is a section rather than a separate panel because the
   question ("what is this name?") is asked *at* the name.
5. **Per-element overrides are counted, not shown.** The outline explains the
   apply-to-all formula and says how many elements differ. Explaining one
   element's formula as if it were every element's is exactly the
   confident-and-wrong failure this panel exists to avoid; the element-aware
   version is separate work.
6. **The other surfaces read the same thing:**
   - **Define** — the same section on each variable card, collapsed.
   - **Table (Edit)** — `FormulaTokens` renders the formula cell as coloured,
     hoverable spans, so the view that lists every formula in the model
     answers the same question. It uses the app's tolerant tokenizer
     (`classifyFormulaSpans`), which degrades on a half-typed formula instead
     of throwing, and a token is a span rather than a button so a click still
     opens the editor.
   - **Model documentation** — a long formula's parts, as indented text, via
     `outlineToText`. Only over-budget formulas: listing the parts of every
     `price * 2` would triple the document to say nothing.

## Consequences

- A 27-variable formula can be read a block at a time, on the same screen as
  the field it came from, with every name explained without leaving the page.
- The two traps in the supplier formula become visible: `seg_cap_factor`
  appears twice, on two different sides of the capped/uncapped branch, and the
  repeated segment mix is badged twice so a reader can see it is the same
  thing rather than trusting that it is.
- **Hover lives on the read view, not the editor.** The editable field keeps
  its existing highlight overlay; no hover logic is added behind a transparent
  textarea. `tokenizeFormula`'s lack of offsets is therefore not touched, and
  `classifyFormulaSpans` (which does colour and classify names) is reused only
  for its colour map.
- **Touch has no hover.** Tapping a name selects it, and the Inspector's own
  "How this works" section then gives the same facts for that variable. A
  tap-to-pin peek is not built.
- The outline is memoised on the formula text plus a structure token (the
  variable arrays), not on `model` — the Inspector re-renders on every frame of
  a canvas drag, and a drag replaces `model.graph` while keeping the arrays.
- `peekVariable` is cached per model object (`WeakMap`) and skips loop
  detection, evidence assembly and the derivation tree: it runs on hover, and
  a hover must not rebuild a 300-variable index.

## Out of scope (deliberately)

- **Splitting a formula into named variables** ("Name this part", "Split this
  formula"). This is the permanent fix and the next decision, not this one. It
  needs selection in the equation field, a naming step, and a placement rule
  so a split does not simply move the problem onto the canvas.
- **Element-aware explanation** (`demand[East]` as its own node, per-element
  overrides expanded, an element selector). ADR-041's `subscriptFlatten.js`
  is the machine for it; this ADR only keeps the element visible in the
  outline.
- **Per-term values from a run.** Design has no run series (only the loop
  ranking), so a term's value needs either the last run plumbed into the
  canvas or a trace run.
- The mobile card's one-line formula preview (hover means nothing on touch)
  and the published simulator (which carries no equations).

## Verification

`tests/engine/formulaOutline.test.js` (35): sums and signs, `a - (b + c)`,
products with `÷`, `a / (b / c)` not distributed, precedence, indexed
references keeping their element, quoted names, function calls, `IF_THEN_ELSE`,
the capped/uncapped branch named, size and budget words, repeat detection
(including the trivial-repeat threshold and the three-mark cap), the parse
error path, parenthesisation in the one-line rendering, and `outlineToText`.

`tests/ui/FormulaReader.test.jsx` (14): the outline and its size, hover peeks
(with and without a description), click-to-select, the repeated-part badge,
collapse/expand, the parse-error message, the section opening by itself over
budget and folding below it, a single name or number getting no section, and
the override count being named.

`tests/ui/InspectorPanel.test.jsx` (+5): the section's wiring in the Inspector
— long opens, short folds, a stock says "initial value", a constant gets none,
and it still renders without `onSelect`.

`tests/ui/TableTab.test.jsx` (+2): a name in a formula cell answers a hover
with its description and value, and a click on the same name still opens the
editor.

`tests/ui/FormsEditor.test.jsx` (+2): an expanded Define card shows the
section; a one-name formula gets none.

`tests/reports/modelDocumentation.test.js` (+3): a long formula is listed as
its parts in both Markdown and HTML (including the named branch), a short one
is not, and a constant never is.

Verified on the merged tree: engine 94 files / 1,769 passing; UI suite 196
files / 2,383 tests with 2,382 passing (the exception is the environment's
`formatValue` currency symbol, unrelated); production build succeeds; MCP
bundle 0.8.14 rebuilt and `check` passes.
