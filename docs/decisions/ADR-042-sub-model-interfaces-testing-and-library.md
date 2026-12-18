# ADR-042: Sub-Model Interfaces, Isolated Testing, and a Copy-Based Library

**Status:** Accepted
**Date:** October 2026

## Context

ADR-024 made sub-models collapsible containers and kept them purely
organizational: `src/engine/` never reads `subModels`/`subModelId`, and
reuse was limited to a one-time duplicate. It named live-linked templates,
a cross-model library, scoped names and nesting as future paths. The
capability register lists the missing molecule/structure library (FN-17)
as a gap (reusable structure and modules are common in SD tools).

As models grow, the question is whether a model should be built from
sub-models that have been checked on their own and can be carried into
other models.

**What common SD practice looks like:**
- **Stella/iThink modules** expose input and output ports. An input is a
  ghost of a variable at another level, bound when the module is placed.
  Connectors, not flows, cross a module boundary.
- **Vensim macros and molecules** reuse *structure*: a macro is a
  parameterised equation block, and molecules (Hines) are small generic
  structures pasted into a model and then owned by it.
- **Simulink referenced subsystems / AnyLogic composite agents** are the
  live-linked tier: one definition, many synced instances, with the
  versioning and scoping burden that brings.
- **Validation literature** (Forrester and Senge; Barlas; Sterman,
  *Business Dynamics* ch. 21; Homer's partial model testing) separates
  structure tests (units, extreme conditions, response to test inputs),
  which a part of a model can pass on its own, from behaviour tests,
  which only the whole model can pass. In SD, behaviour comes from
  feedback, and in large models the dominant loops usually cross
  sub-model boundaries. **A sub-model tested on its own is not a valid
  model in composition.** It is a part that has passed its part tests.
- Reuse pays off most for **molecule-scale generic structures** (aging
  chain, supply line with stock adjustment, Bass diffusion, workforce
  hiring and attrition, expectation formation). Whole sectors rarely
  move between models unchanged, because each model draws its boundary
  for its own purpose.

**What Loop already has:**
- `explainSubModel` (`src/engine/modelExplanation.js`) derives a
  sub-model's boundary: what its equations read from outside, what
  outside equations read from it, and which flows cross it.
- ADR-038's unit registry and `compareUnits`/`convertUnits`
  (`src/engine/units.js`).
- The model test suite (`src/engine/modelTests.js`, `model.tests`) and
  the extreme-conditions battery (`src/engine/extremeConditions.js`).
- `duplicateSubModel`/`buildDuplicateSetPatch` (`VisualDesigner.jsx`)
  copy a sub-model with its internal wiring remapped.
- `renameVariableEverywhere` (`src/engine/variableUsage.js`); names are
  globally unique and equations reference by name.
- `LOOKUP(table, TIME)` drives a variable from a recorded series.

## Decision

Build three phases, in order, each useful on its own. Do **not** build
live-linked instances, nesting or scoped names (see "Out of scope").

The ADR-007/024 rule stands throughout: **the engine never reads
sub-model metadata.** Everything below compiles to the same flat model
the engine runs today, and `tests/engine/subModelEngineIsolation.test.js`
keeps passing.

### Phase 1: Declared interfaces (ports)

A sub-model can opt in to a declared interface. Sub-models that do not
opt in behave exactly as today.

**Schema (additive):**

```js
subModels: [{
  id, name, color, headlineVariableId,
  interface: 'open' | 'declared',   // absent = 'open' (today's behaviour)
}]
// On a member auxiliary, stock, flow or constant:
port: 'in' | 'out' | 'flow' | null  // absent = not a port
```

- **Input port** = an auxiliary *inside* the sub-model with `port: 'in'`
  whose equation is a pass-through (normally just the name of the outside
  variable that feeds it). Inside equations read the port, never the
  outside variable. This is the common ghost-as-input pattern, built from an
  ordinary auxiliary, so the engine sees nothing new. The port carries
  its own `units`, which is what makes binding checkable.
- **Output port** = any existing member flagged `port: 'out'`. Outside
  equations may read output ports only.
- **Flow crossings** (an inside flow that drains or fills an outside
  stock, or the reverse) are allowed only through a `port: 'flow'`: on
  the member flow, or on the member stock an outside flow moves. A flow
  port is already on the boundary, so outside equations may read it as
  they would an output port. In isolation (Phase 2) the outside end becomes a cloud. Library
  insertion (Phase 3) binds it to a stock or a cloud.

**"Declare interface" action.** On a sub-model's Inspector, turn
`explainSubModel`'s derived boundary into ports in one step: create one
input-port auxiliary per distinct outside variable read (named after the
sub-model and the source, unit copied from the source), rewrite the inside
equations to read it (a member-scoped rename, built on the same
equation-rewriting code as `renameVariableEverywhere`), and flag the
outside-read members as output ports. Bit-identical results before and
after are a test requirement: a pass-through auxiliary adds no state.

**Validator (warnings only, never blocking, same rule as W8):** for a
`declared` sub-model,
- an inside equation reads an outside variable that is not via an input port;
- an outside equation reads an inside member that is not an output port;
- a flow crosses the boundary without being a port;
- a port's units differ from the variable bound to it (`compareUnits`),
  with the conversion factor offered when the dimensions match.

**Canvas.** Ports render as small glyphs on the container's edge. When a
container is collapsed, boundary edges end at the port glyph instead of
the box centre: a direct extension of ADR-024's
`buildCollapsedContainerMap` rerouting.

**Everywhere else.** The Model tab's sub-model section and the model
documentation list the declared interface (name, direction, units,
description) instead of the derived boundary. The LLM prompt
(`src/llm/prompts.js`) and the MCP format guide learn the two fields.

### Phase 2: Testing a sub-model on its own

**Harness builder** (`src/engine/subModelHarness.js`, pure):
`buildSubModelHarness(model, subModelId, drivers)` returns a standalone
model JSON: the members, their table functions, internal causal links,
the experiment defaults, with each input port's equation replaced by its
driver and each flow port's outside end set to a cloud. Drivers:

```js
{ kind: 'constant', value }
{ kind: 'step' | 'ramp' | 'pulse', ... }   // the existing test functions
{ kind: 'recorded', series: [{time, value}] } // becomes a table + LOOKUP(t, TIME)
{ kind: 'expression', equation }
```

A `recorded` driver replays what the port saw in a saved full-model run.
That gives a built-in consistency check: run the harness with every input
recorded from run R, and the sub-model's outputs should match run R (exact
under Euler at the same DT, within tolerance under RK4 because of
interpolation between steps). A mismatch means the interface is
incomplete, so this check runs whenever a harness test runs.

**Sub-model tests.** `model.tests` entries gain an optional `subModelId`
and `drivers`. `checkModelTests` is unchanged. A scoped test runs the
harness, then checks the harness result. The extreme-conditions battery
and the units check run on the harness unchanged, with input ports
treated as the parameters to push to extremes.

**Status is computed, not claimed.** A sub-model's badge reads *Tested in
isolation: n/n passing*, or *Changed since last passing* when a
structural hash of its members (equations, units, flows, ports) differs
from the one stored with the last green run. The word "validated" is not
used: the UI and docs say that whole-model tests and loop dominance still
decide whether the composed model is fit for purpose.

**Surfaces.** The Run tab's Tests panel gains a sub-model scope. A
sub-model's Inspector gets *Test on its own*, which opens the harness in
Run view. The MCP gets a `subModelId` argument on `loop_assert_model` and
`loop_extreme_conditions`.

### Phase 3: A library by copying, with provenance

**Storage.** Two Supabase tables, following the `sd_model_versions`
pattern: `sd_submodel_library` (id, owner_id, name, description,
created_at) and `sd_submodel_library_versions` (library_id, version,
payload jsonb, engine_version, test_summary, created_at). Versions are
immutable, enforced by a trigger as for `sd_runs`. RLS: owner read/write
in v1 (decided: owner only).

**Publish** a sub-model from its Inspector. Gate: the interface is
declared, there are no boundary warnings, units are clean, and every
sub-model test passes. The payload is the harness-style fragment:
members, table functions, ports, internal causal links, scoped tests and
drivers, evidence/assumptions/backing links attached to members, layout
relative to the container origin, and the derived description.

**Insert** from the library (a new section beside reference models):
1. Pick an entry and a version.
2. Bind each input port to an outside variable (unit-checked, with
   conversion offered), or keep its default constant. Bind each flow
   port to a stock or a cloud.
3. IDs are remapped with the remapping now inside `buildDuplicateSetPatch`,
   moved into a pure function shared by duplicate and insert. A name
   clash gets the sub-model's name as a prefix.
4. The scoped tests come with it and run on insert, so an engine change
   since publishing shows up at once.

The inserted copy belongs to the model, as Vensim molecules do. It is
never live-linked.

**Provenance.** `subModels[].source = { libraryId, version, contentHash }`.
The sub-model shows *From library vN*, *Modified locally* when its hash
differs, and *vM available* when a newer version exists. **Update** (3c)
shows a structural diff and replaces the members while keeping port
bindings. Local edits are listed before they are overwritten.

**Seed content** (3d): five molecules with ports, docs and tests, namely
aging chain, supply line with stock adjustment, Bass diffusion, workforce
hiring and attrition, and adaptive expectations. This closes FN-17.

### Out of scope

- Live-linked instances, where editing the template changes every copy.
- Nested sub-models and scoped (sub-model-local) names.
- XMILE `<module>` import/export. Ports are shaped to map onto XMILE
  module connections, so this is a later translator change, not a schema
  change.
- Ports on arrayed variables beyond "same dimensions on both sides".

## Delivery plan

Each step is one PR. Engine steps land with Vitest coverage first. Any step
that changes bundled source bumps the MCP version per the repo's process.

| Step | Scope | Main files |
|------|-------|-----------|
| 1a | Schema fields, normalizer default, validator warnings, `declareSubModelInterface` (pure) with the bit-identical test | `modelNormalize.js`, `validator.js`, new `subModelInterface.js`, `modelExplanation.js` |
| 1b | Inspector "Interface" section, port glyphs, collapsed edges ending at ports | `InspectorPanel.jsx`, `SubModelNode.jsx`, `ghosts.js`, `VisualDesigner.jsx` |
| 1c | Model tab, model documentation, LLM prompt, MCP format guide | `ModelTab.jsx`, `modelDocumentation.js`, `prompts.js`, `mcp/` |
| 2a | `buildSubModelHarness` + recorded-input reproduction test | new `subModelHarness.js` |
| 2b | Scoped tests, structural hash and badge, Tests panel scope, *Test on its own* | `modelTests.js`, `ModelTestsPanel.jsx`, Inspector |
| 2c | Extreme conditions on the harness; MCP `subModelId` arguments | `extremeConditions.js`, `mcp/src/tools.js` |
| 3a | Library tables, RLS, immutability trigger, publish with gate | `supabase/migrations/015_*.sql`, new library service + UI |
| 3b | Insert with binding dialog; shared pure remap | `VisualDesigner.jsx` → new pure module, library UI |
| 3c | Provenance badges, "update available", diff-and-update | `subModels[].source`, library UI |
| 3d | Seed molecules | library seed data |

Phase 1 is worth shipping even if Phases 2 and 3 are never built: an
explicit, unit-checked boundary makes a large model easier to read and
review. Phase 2 does not need Phase 3. Phase 3 needs both.

## Consequences

**Good**
- The engine stays flat and untouched, so the determinism, benchmark and
  sub-model isolation guarantees carry over unchanged.
- It builds on existing parts (boundary derivation, units, tests,
  duplicate remap, `LOOKUP(…, TIME)`) rather than adding a parallel system.
- Reuse lands where SD practice says it pays: small generic structures
  that carry their own tests.

**Costs and risks**
- **False confidence.** "Passes on its own" can be read as "valid". This
  is handled by wording, the computed badge, and keeping whole-model
  tests and loop dominance as the bar for the composed model.
- **Pass-through auxiliaries add variables.** They are drawn as port
  glyphs, not full nodes, to limit clutter.
- **Name clashes on insert** are resolved by prefixing, which can produce
  long names. Scoped names would fix this properly but are out of scope.
- **Library drift.** Copies go stale on purpose. Provenance makes the
  staleness visible, and nothing syncs silently.

## Decisions on the open questions (Simon, 23 October 2026)

1. The v1 library is visible to its owner only.
2. Publishing requires every sub-model test to pass.
3. An input port is named after its sub-model and its source, for example
   `Finance Revenue`.
