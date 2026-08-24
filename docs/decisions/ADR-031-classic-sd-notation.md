# ADR-031: Classic SD Notation (Pipes, Valves, Clouds)

**Status:** Accepted
**Date:** August 2026

## Context

The Phase 2 UX review (`docs/reviews/2026-08/ux-review.md`, UX-01 through
UX-05) found that the canvas does not use classic system-dynamics
notation, the visual language every Vensim/Stella/iThink user (and most
textbook SD material) reads a stock-flow diagram in:

- **UX-01 (High):** flows render as circles (`FlowNode.jsx`,
  `nodeShapes.js`'s `flow: { shape: 'circle', diameter: 84 }`), visually
  almost identical to auxiliaries (also a circle), differing only by
  border colour. The single most important structural distinction in an
  SD diagram — the conserved-material backbone — is not visually
  privileged. A stock→flow→stock chain should read as *rectangle →
  double-line pipe with a valve (bow-tie) → rectangle*; here it reads as
  *rectangle → curved arrow → circle → curved arrow → rectangle*, with
  nothing to tell a flow from an auxiliary at a glance.
- **UX-02 (High):** no cloud sources/sinks. `VisualDesigner.jsx` only
  creates a pipe edge when a flow's `sourceStockId`/`destStockId` is
  set — a boundary flow (material entering/leaving the model) simply has
  no pipe on that side, and looks identical to a flow someone forgot to
  connect. In SD notation the cloud is a first-class statement ("this
  material crosses the model boundary"); model-boundary critique, a core
  Forrester-Sterman practice, is impossible from the diagram alone
  without it.
- **UX-03 (High):** pipes and causal links are nearly indistinguishable —
  both are curved bezier arrows with the same arrowhead marker, differing
  only by a 0.5px stroke width and a hue. Conservation (physical flow) vs.
  information (causal influence) is *the* semantic split of a stock-flow
  diagram; on a dense model the two edge classes visually merge.
- **UX-04 (Medium):** the causal-link `delay` attribute (`none`/`short`/
  `long`, already editable in the Inspector) has no diagram notation at
  all — data the user enters is silently invisible on the canvas.
- **UX-05 (Medium):** detected feedback loops (`detectLoops`, already
  computed and shown in `LoopsPanel`/the Loop Inspector) have no
  on-canvas `R1`/`B1` label — the knowledge is trapped in a side panel
  instead of annotating the diagram the way Vensim/Stella users do.

### Option analysis

Two shapes of remediation were considered:

1. **Partial fix** — heavier/straighter pipe strokes and a delay mark
   only, leaving flows as circles and boundary flows unmarked. Lower
   effort, but leaves UX-01 and UX-02 (the two *High*-severity findings)
   unaddressed — a flow still reads as an auxiliary, and a model's
   boundary is still invisible from the diagram. Rejected: it fixes the
   edge-class confusion (UX-03) but not the two node-level
   misreadings that are the more severe problems.
2. **Full classic notation** (chosen, per the review's decision register
   as Decision D2) — pipe-and-valve flows, cloud sources/sinks, straight
   heavy pipes distinct from thin curved causal links, delay marks, and
   optional on-canvas loop labels. Higher effort and, per the
   layout-safety analysis below, real risk concentrated in one piece
   (the flow node's footprint change) — but it's the only option that
   actually closes UX-01/02, the findings the review's own "if only five
   things get fixed" summary names as one of the five together with
   UX-19 (data corruption), UX-18 (undo eviction), UX-23 (terminology),
   and UX-28 (polarity accessibility).

Full classic notation was adopted, shipped as four independently
revertible slices (2G1-2G4) specifically so the effort/risk could be
staged from lowest to highest rather than landed as one large change.

## Layout-safety analysis

*(Read before touching any of 2G1-2G4.)*

A great deal of engineering already went into the auto-layout system
(dagre-based `autoLayout.js`, `layoutMetrics.js`, sub-model lanes
`laneLayout.js` — ADR-027, satellite-constant docking `satellites.js` —
ADR-026, ghost placement `ghosts.js`/`autoGhosting.js` — ADR-028,
alignment guides, edge-attachment geometry `edgeGeometry.js`). That work
is not to be put at risk by this notation change. Before scoping the
slices below, every one of the 13 files that import `NODE_SHAPES` was
checked directly, not assumed: `autoLayout.js`, `layoutMetrics.js`,
`satellites.js`, `ghosts.js`, `autoGhosting.js`, `alignmentGuides.js`,
`laneLayout.js`, `edgeGeometry.js`, `PipeFlowEdge.jsx`,
`CausalLinkEdge.jsx`, `VisualDesigner.jsx`, `SelectionToolbar.jsx`,
`layoutPipeline.js`.

Every one reads node dimensions **generically** —
`shape.shape === 'circle' ? diameter : {width, height}` off
`NODE_SHAPES[kind]`. None hardcodes "flow is a circle," or any other
kind-specific shape assumption. This is the load-bearing fact the rest of
this ADR depends on:

- **`NODE_SHAPES` really is the single point of truth.** Changing
  `NODE_SHAPES.flow`'s `shape`/dimensions is picked up automatically by
  dagre sizing, satellite chip placement, ghost bounding boxes, alignment
  guides, lane spacing, and edge-attachment geometry — no per-file
  follow-up edits needed for *layout math* itself.
- **The one thing that must be kept in lockstep by hand** (the same
  "two places must agree by convention" pattern `satellites.js`'s own
  header comment already flags for `NODE_SHAPES.constant`): the value
  declared in `NODE_SHAPES[kind]` and the actual rendered DOM size of
  that kind's node component. React Flow's live-measured size
  (`node.measured.width/height`) overrides the `NODE_SHAPES` fallback
  once painted, so a mismatch isn't silently wrong forever — but it does
  cause a one-frame layout jump on first paint, every time. A guardrail
  test (render each affected node kind once, assert its measured
  bounding box equals its `NODE_SHAPES` entry) ships with 2G3.
- **2G1 (pipe styling) needs none of this.** It changes stroke width and
  bow curvature only — dagre routes on node position and edge weight,
  never on how a path curves between two already-placed points. Zero
  `NODE_SHAPES` risk.
- **2G2 (clouds) must NOT go through `satellites.js`.** That system is
  specifically for *satellite constants* — a real `model.constants` row,
  referenced by exactly one equation, rendered as a smaller docked
  version of the same node id. A cloud has no model-variable identity at
  all; routing it through that mechanism would be a category error.
  Clouds are a derived rendering overlay instead, following the same
  "live-refit, not a dagre participant" pattern `VisualDesigner.jsx`'s
  `buildSubModelContainers`/`fittedNodes` already uses for sub-model
  bounding boxes — never fed into dagre, never has a stored layout entry.
  This means clouds touch **zero** layout files.
- **2G3 (flow circle→rect) is the one real risk**, and it's a
  *magnitude*-of-change risk, not an *architecture* risk — the pipeline
  already generalizes correctly, but the new footprint (88×64 rect vs
  84×84 circle) changes spacing everywhere flows appear, and
  `tests/ui/circleNodesGrowToFit.test.jsx` explicitly exercises
  flow-as-circle behaviour (long-name overflow handling) and needs its
  flow-specific assertions rewritten, not just re-run.

**Ground rules for all slices:**

1. `NODE_SHAPES` changes and the corresponding node component's rendered
   size land in the *same commit*.
2. `npm run layout-baseline` is re-captured in any PR that changes node
   geometry (2G2, 2G3), and the diff reviewed deliberately, not
   rubber-stamped.
3. The full layout test suite must be green, with any test whose
   assertions hardcode circle-specific expectations reviewed line-by-line
   for 2G3, not just re-run and trusted.
4. Each slice ships alone and is revertible alone.

## Decision

Ship as four independently shippable slices, in increasing order of
risk/effort:

- **2G1 — Pipe vs causal-link differentiation** (addresses UX-03).
  Pipes become near-straight (`PIPE_BOW_RANGE` narrowed toward 0) and
  heavy, rendered as a classic double-line: the existing path drawn
  twice, a 6px outer stroke in the pipe colour plus a 3px inner stroke in
  the canvas background colour on top of it, giving a hollow-pipe look
  with no new path geometry (as shipped — supersedes an earlier "stroke
  2px → 4px, bump `defaultEdgeOptions.style`" draft of this same idea;
  that single-stroke approach couldn't produce the hollow-pipe look at
  all, and `defaultEdgeOptions.style` turned out to be a pre-existing,
  unrelated risk this slice deliberately left untouched). Causal links
  are unchanged — thin (1.5px) and curved. Zero `NODE_SHAPES`/layout risk
  (stroke/curvature only).
- **2G2 — Cloud sources/sinks** (addresses UX-02). A derived render-time
  overlay for any flow with a null `sourceStockId`/`destStockId` —
  computed fresh every render from that flow's already-resolved
  position, never persisted, never a dagre input. `NODE_SHAPES.cloud` is
  read-only input to edge-attachment geometry, not a layout-algorithm
  participant.
- **2G3 — Valve-on-pipe flow rendering** (addresses UX-01, the
  highest-risk slice). `FlowNode.jsx`'s circle becomes a valve
  (bow-tie) glyph sitting on the pipe; `NODE_SHAPES.flow` changes shape
  from `circle` to `rect`. This is the one slice that actually changes a
  node footprint, hence the layout-safety ground rules above. Ships with
  the new glyph LIVE by default and the old circle renderer kept dormant
  behind a `CLASSIC_FLOW_GLYPH` constant (`false`) for one-line revert —
  read as this ADR's own intent (a rollout safety net for the chosen
  direction, not an opt-in feature flag to leave off), since this ADR
  designates full classic notation as the decision, not an experiment.
- **2G4 — Delay marks + optional loop labels** (addresses UX-04, UX-05).
  Pure rendering additions — a delay mark is a `CausalLinkEdge.jsx`
  rendering detail keyed off already-stored, already-editable data; loop
  labels are an opt-in canvas overlay over already-detected loops.

See `docs/reviews/2026-08/phase-2-plan.md`'s PR 2G section for each
slice's full implementation spec and acceptance criteria, and that same
document's per-slice "Status: shipped" notes for what actually landed.

## Consequences

- Flows and auxiliaries become visually distinguishable at a glance
  (valve-on-pipe vs. a plain circle), closing the review's most severe
  finding.
- A model's boundary (material entering/leaving) becomes visible on the
  canvas for the first time, enabling boundary critique directly from the
  diagram.
- Pipes and causal links become distinguishable by form alone (straight
  and heavy vs. curved and thin), not just a subtle stroke/hue
  difference — this also makes the `opposePipe` bow-deconfliction
  machinery a candidate for removal in a future cleanup once proven
  unnecessary (not removed as part of this ADR — kept until then, since a
  straight pipe still occupies the same visual corridor a bowed one did).
- `NODE_SHAPES.flow`'s shape change (2G3) is the one geometry change in
  this body of work with real layout-regression risk; it ships behind a
  one-line-revert rollout constant for one release specifically because
  of that risk, per the layout-safety analysis above.
- Delay marks and loop labels surface data that already existed
  (`link.delay`, `detectLoops`'s output) but was previously trapped in
  side panels — no new model data, no new persistence.
