# Layout Baseline

Quantitative layout-quality numbers for the Loop Canvas Layout ticket
series (docs/decisions/ADR-025-layout-metrics-and-fixtures.md), one section
per phase, oldest first — never edited by hand. Regenerate Phase 0 with
`npm run layout-baseline`; later phases are appended by whichever ticket
adds them.

## Phase 0 — Baseline (Ticket 1)

Captured by `npm run layout-baseline` (`scripts/capture-layout-baseline.mjs`)
against the fixtures in `tests/fixtures/`, run through today's auto-layout
unchanged (dagre, `rankdir: 'LR'`, pipe edges weighted 3, causal links
weighted 1 — the exact same computation the "Auto-layout" toolbar button
runs). Zero layout behavior changed to produce this table — see
docs/decisions/ADR-025-layout-metrics-and-fixtures.md. Each fixture's
`causalLinks` is fully backfilled from its equations first
(`backfillCausalLinks`) — the same step a real import goes through
(`prepareNewModelJson.js`) — so the graph measured is the model's complete
dependency structure, not just whichever links a fixture's author happened
to hand-record.

| Fixture | Nodes | Edges | Edge crossings | Total edge length (px) | Cross-subModel edges | Node overlaps |
|---|---|---|---|---|---|---|
| mid-saas-support | 27 | 34 | 8 | 12260 | 3 | 0 |
| small-predator-prey | 10 | 14 | 0 | 3974 | 0 | 0 |
| uk-power | 77 | 106 | 128 | 57076 | 18 | 0 |

**How to read these columns** (see `src/ui/visual-designer/layoutMetrics.js`
for the exact definitions):
- **Edge crossings** and **total edge length** treat every edge as a
  straight line between its two endpoint centers, not the actual rendered
  bezier curve (`edgeGeometry.js`'s bow/parallel-fan adjustments are a
  cosmetic layer on top of the same topology, not something this metric
  needs to replicate — see that module's own comment for why).
- **Cross-subModel edges** counts a dependency edge only when BOTH
  endpoints carry a `subModelId` and they differ — an edge touching a
  variable with no `subModelId` at all is never counted as crossing.
- **Node overlaps** is a pairwise bounding-box (AABB) intersection count,
  using each kind's fixed `NODE_SHAPES` footprint — merely-touching boxes
  don't count.
- Edges measured are the raw dependency graph only (stock↔flow pipes +
  causal links) — no ghost/collapse rerouting, no sub-model container
  chrome. Later tickets that add satellites/lanes/ghost-v2 rerouting will
  change what `buildLayoutMetricsInput` should draw an edge to; that's a
  deliberate re-scoping for whichever ticket adds it, not a bug in this
  baseline.
