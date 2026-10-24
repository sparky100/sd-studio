#!/usr/bin/env node
// Regenerates layout-baseline.md by running the current auto-layout
// algorithm (dagre, via src/ui/visual-designer/autoLayout.js) against the
// three fixture models in tests/fixtures/, then measuring the result with
// src/ui/visual-designer/layoutMetrics.js. This is the "does this layout
// change actually help" instrument for the whole Loop Canvas Layout ticket
// series (docs/decisions/ADR-025) — each ticket that changes layout
// behavior re-runs this and appends a new section to the same file, so
// every phase can be diffed against every prior one.
//
// Usage: npm run layout-baseline
//
// Node-side, not a browser/Vitest run: layoutMetrics.js and autoLayout.js
// are both pure JS with zero React/DOM dependency (same convention as
// scripts/generate-prompt-pack.mjs importing straight from src/llm/), so
// this runs the exact same production code without needing jsdom.

import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, basename } from 'node:path';
import { computeAutoLayout } from '../src/ui/visual-designer/autoLayout.js';
import { computeLayoutMetrics, buildLayoutMetricsInput } from '../src/ui/visual-designer/layoutMetrics.js';
import { classifySatelliteConstants } from '../src/ui/visual-designer/satellites.js';
import { computeSDAwareLayout, groupBySubModel, buildCrossLaneWeights, computeLaneOrder, laneOrderCost } from '../src/ui/visual-designer/laneLayout.js';
import { applyAutoGhostPolicy } from '../src/ui/visual-designer/autoGhosting.js';
import { runSDAwareLayoutPipeline } from '../src/ui/visual-designer/layoutPipeline.js';
import { normalizeSubModels } from '../src/engine/modelNormalize.js';
import { backfillCausalLinks } from '../src/ui/shared/equationCausalLinks.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = join(__dirname, '..', 'tests', 'fixtures');
const OUT_PATH = join(__dirname, '..', 'layout-baseline.md');

const KIND_LIST_KEY = { stock: 'stocks', flow: 'flows', auxiliary: 'auxiliaries', constant: 'constants', tableFunction: 'tableFunctions' };

// Builds computeAutoLayout's {nodes, edges} input from a model — the exact
// same node list and edge weighting (pipe=3, causal link=1) VisualDesigner.
// jsx's handleAutoLayout uses for its "Auto-layout"/"Re-layout" toolbar
// button, so this script's positions are what a user actually gets from
// that button, not a bespoke layout invented just for measurement.
//
// satelliteByConstantId (optional, Ticket 2): a docked constant is excluded
// from the layout input the exact same way handleAutoLayout's own filter
// excludes one — see that function's comment (VisualDesigner.jsx) for why:
// a docked chip has no independent position, so computing one for it is
// both wasted work and would distort neighboring nodes' rank assignment
// for no visible benefit.
function buildAutoLayoutInput(model, satelliteByConstantId = null) {
  const nodes = [];
  for (const [kind, listKey] of Object.entries(KIND_LIST_KEY)) {
    for (const v of (model[listKey] || [])) {
      if (satelliteByConstantId?.has(v.id)) continue;
      nodes.push({ id: v.id, kind });
    }
  }
  const edges = [];
  for (const f of (model.flows || [])) {
    if (f.sourceStockId) edges.push({ source: f.sourceStockId, target: f.id, weight: 3 });
    if (f.destStockId) edges.push({ source: f.id, target: f.destStockId, weight: 3 });
  }
  for (const l of (model.causalLinks || [])) edges.push({ source: l.fromId, target: l.toId, weight: 1 });
  return { nodes, edges };
}

// Every fixture is a raw import-shaped document (tests/fixtures/README.md)
// — normalizeSubModels + backfillCausalLinks is exactly the preparation
// prepareNewModelJson.js applies to a real import before it's ever opened
// (minus the position backfill, since this script computes its own layout
// right after via computeAutoLayout). Skipping this step here would
// measure a materially incomplete graph: the fixtures' own causalLinks
// arrays only record a model author's hand-picked "headline loop" links
// (or, for small-predator-prey and mid-saas-support, none at all) — most
// of a model's actual dependency structure lives in equations that were
// never manually wired up as a visible link. Auto-layout, and this
// baseline, need the same full graph a real import gets.
function loadFixture(fileName) {
  const raw = JSON.parse(readFileSync(join(FIXTURES_DIR, fileName), 'utf8'));
  const normalized = normalizeSubModels(raw);
  return { ...normalized, causalLinks: backfillCausalLinks(normalized) };
}

const fixtureFiles = readdirSync(FIXTURES_DIR).filter(f => f.endsWith('.json')).sort();
const fixtures = fixtureFiles.map(fileName => ({ name: basename(fileName, '.json'), model: loadFixture(fileName) }));

const COLUMNS = [
  ['fixture', 'Fixture'],
  ['nodeCount', 'Nodes'],
  ['edgeCount', 'Edges'],
  ['edgeCrossings', 'Edge crossings'],
  ['totalEdgeLength', 'Total edge length (px)'],
  ['crossSubModelEdgeCount', 'Cross-subModel edges'],
  ['nodeOverlapCount', 'Node overlaps'],
  ['minNodeClearance', 'Min clearance (px)'],
  ['tightPairCount', 'Tight pairs (<24px)'],
];

function toMarkdownTable(rows) {
  const header = `| ${COLUMNS.map(([, label]) => label).join(' | ')} |`;
  const sep = `|${COLUMNS.map(() => '---').join('|')}|`;
  const body = rows.map(r => `| ${COLUMNS.map(([key]) => r[key]).join(' | ')} |`).join('\n');
  return [header, sep, body].join('\n');
}

// Runs one phase's measurement across every fixture. satelliteByConstantId
// is a per-fixture Map producer (or null for Phase 0's "nothing has changed
// yet" baseline) — kept as a function rather than a precomputed value since
// each fixture needs its OWN classification, not one shared Map.
function measurePhase(classifyFn) {
  return fixtures.map(({ name, model }) => {
    const satelliteByConstantId = classifyFn ? classifyFn(model) : null;
    const { nodes, edges } = buildAutoLayoutInput(model, satelliteByConstantId);
    const positions = computeAutoLayout(nodes, edges);
    const input = buildLayoutMetricsInput(model, positions, { satelliteByConstantId });
    return { fixture: name, ...computeLayoutMetrics(input) };
  });
}

// Phase 2 (Ticket 3) measures a genuinely different algorithm — lanes, not
// plain whole-model dagre — so it calls computeSDAwareLayout directly
// rather than reusing buildAutoLayoutInput/computeAutoLayout above (those
// stay exactly as Phase 0/1 left them, the historical comparison point).
function measureLanePhase() {
  return fixtures.map(({ name, model }) => {
    const satelliteByConstantId = classifySatelliteConstants(model);
    const positions = computeSDAwareLayout(model, { satelliteByConstantId });
    const input = buildLayoutMetricsInput(model, positions, { satelliteByConstantId });
    return { fixture: name, ...computeLayoutMetrics(input) };
  });
}

// Phase 3 (Ticket 4) layers the auto-ghost policy on top of Phase 2's exact
// same lane layout — same positions, same lane order — then measures the
// GHOST-REROUTED graph (buildLayoutMetricsInput now redirects an edge to
// its nearest physical instance when model.graph.ghosts is non-empty; see
// that module's own comment). Isolates the auto-ghosting change from any
// layout change: every number this phase moves is attributable to ghost
// rerouting alone, nothing else.
function measureGhostPhase() {
  return fixtures.map(({ name, model }) => {
    const satelliteByConstantId = classifySatelliteConstants(model);
    const positions = computeSDAwareLayout(model, { satelliteByConstantId });
    const autoGhostResult = applyAutoGhostPolicy(model, positions, undefined, undefined, { stockAliases: false });
    const modelWithGhosts = autoGhostResult
      ? { ...model, graph: { ...(model.graph || {}), ghosts: autoGhostResult.ghosts, autoGhostSeen: autoGhostResult.autoGhostSeen } }
      : model;
    const input = buildLayoutMetricsInput(modelWithGhosts, positions, { satelliteByConstantId });
    return { fixture: name, ...computeLayoutMetrics(input), newGhostCount: autoGhostResult ? autoGhostResult.ghosts.length - (model.graph?.ghosts?.length || 0) : 0 };
  });
}

// Phase 4 (ADR-030) runs runSDAwareLayoutPipeline directly — the SAME
// function VisualDesigner.jsx's handleSDAwareLayout (the manual "⇄ Auto"
// button) now delegates to, and the SAME function every import/open call
// site (prepareNewModelJson.js, AIDesigner.jsx, InterviewDesigner.jsx,
// ModelDetail.jsx) runs via ensureImportedModelLayout. Measuring THIS
// function, not a bespoke re-implementation of its steps, is itself the
// proof that "import path == button path" holds for these fixtures —
// there is no second code path left to drift out of sync. Also passes
// chipCountByConsumerId into the metrics input (the other half of
// ADR-030's fix) so a docked satellite's reserved chip row is finally
// visible to nodeOverlapCount/minNodeClearance/tightPairCount too.
function measureImportParityPhase({ stockAliases = false } = {}) {
  return fixtures.map(({ name, model }) => {
    const satelliteByConstantId = classifySatelliteConstants(model);
    const chipCountByConsumerId = new Map();
    for (const consumerId of satelliteByConstantId.values()) {
      chipCountByConsumerId.set(consumerId, (chipCountByConsumerId.get(consumerId) || 0) + 1);
    }
    const { mergedNodes, autoGhostResult } = runSDAwareLayoutPipeline(model, { existingPositions: {}, stockAliases });
    const modelWithGhosts = autoGhostResult
      ? { ...model, graph: { ...(model.graph || {}), ghosts: autoGhostResult.ghosts, autoGhostSeen: autoGhostResult.autoGhostSeen } }
      : model;
    const input = buildLayoutMetricsInput(modelWithGhosts, mergedNodes, { satelliteByConstantId, chipCountByConsumerId });
    const newGhosts = autoGhostResult ? autoGhostResult.ghosts.slice(model.graph?.ghosts?.length || 0) : [];
    const stockIds = new Set((model.stocks || []).map(st => st.id));
    return { fixture: name, ...computeLayoutMetrics(input), newGhostCount: newGhosts.length, newStockAliasCount: newGhosts.filter(g => stockIds.has(g.variableId)).length };
  });
}

// Idempotent, append-friendly: replaces only the section under its OWN
// heading on re-run, leaving every other phase's section (before or after
// it) untouched — so re-running `npm run layout-baseline` after a later
// ticket has already appended its own phase never clobbers that phase.
function upsertSection(existing, heading, section) {
  const headingIndex = existing.indexOf(heading);
  if (headingIndex === -1) return existing.trimEnd() + '\n\n' + section;
  const before = existing.slice(0, headingIndex);
  const after = existing.slice(headingIndex + heading.length);
  const nextHeadingIndex = after.indexOf('\n## ');
  const afterThisSection = nextHeadingIndex === -1 ? '' : after.slice(nextHeadingIndex + 1);
  return before + section + (afterThisSection ? '\n' + afterThisSection : '');
}

const HEADER = `# Layout Baseline

Quantitative layout-quality numbers for the Loop Canvas Layout ticket
series (docs/decisions/ADR-025-layout-metrics-and-fixtures.md) and its
post-review amendment pass (ADR-030), one section per phase, oldest
first — never edited by hand. Every phase this script knows about (see
\`capture-layout-baseline.mjs\`'s own \`phase0\`-\`phase6\` definitions) is
regenerated by \`npm run layout-baseline\`; a future change that adds a new
phase extends the script with its own section rather than hand-editing
this file.
`;

const METHODOLOGY = `**How to read these columns** (see \`src/ui/visual-designer/layoutMetrics.js\`
for the exact definitions):
- **Edge crossings** and **total edge length** treat every edge as a
  straight line between its two endpoint centers, not the actual rendered
  bezier curve (\`edgeGeometry.js\`'s bow/parallel-fan adjustments are a
  cosmetic layer on top of the same topology, not something this metric
  needs to replicate — see that module's own comment for why).
- **Cross-subModel edges** counts a dependency edge only when BOTH
  endpoints carry a \`subModelId\` and they differ — an edge touching a
  variable with no \`subModelId\` at all is never counted as crossing.
- **Node overlaps** is a pairwise bounding-box (AABB) intersection count,
  using each kind's fixed \`NODE_SHAPES\` footprint — merely-touching boxes
  don't count.
- **Min clearance** (ADR-030) is the smallest gap between any two node
  boxes — negative means those two boxes genuinely overlap (Node overlaps'
  own strict AABB test says the same thing, just as a count, not a
  distance); positive is a real gap. **Tight pairs** counts pairs closer
  than 24px without technically overlapping — the "crammed together"
  complaint Node overlaps alone was blind to. Phase 0-3 compute both using
  the exact NODE_SHAPES-only sizing those phases always used (no measured
  size, no chip-row awareness) so they stay meaningful as fixed historical
  comparison points; Phase 4 on additionally passes chip-row/measured-size
  awareness (see that phase's own section).`;

const phase0Rows = measurePhase(null);
const phase0 = {
  heading: '## Phase 0 — Baseline (Ticket 1)',
  body: `Captured against the fixtures in \`tests/fixtures/\`, run through today's
auto-layout unchanged (dagre, \`rankdir: 'LR'\`, pipe edges weighted 3,
causal links weighted 1 — the exact same computation the "Auto-layout"
toolbar button ran before Ticket 2 renamed it "Re-layout"). Zero layout
behavior changed to produce this table. Each fixture's \`causalLinks\` is
fully backfilled from its equations first (\`backfillCausalLinks\`) — the
same step a real import goes through (\`prepareNewModelJson.js\`) — so the
graph measured is the model's complete dependency structure, not just
whichever links a fixture's author happened to hand-record.

${toMarkdownTable(phase0Rows)}

${METHODOLOGY}
- Edges measured are the raw dependency graph only (stock↔flow pipes +
  causal links) — no ghost/collapse rerouting, no sub-model container
  chrome, no satellite docking (Ticket 2 — see Phase 1 below). Later
  tickets that add lanes/ghost-v2 rerouting will change what
  \`buildLayoutMetricsInput\` should draw an edge to; that's a deliberate
  re-scoping for whichever ticket adds it, not a bug in this baseline.
`,
};

const phase1Rows = measurePhase(classifySatelliteConstants);
const phase1 = {
  heading: '## Phase 1 — Satellite Constants + Pinning (Ticket 2)',
  body: `Same fixtures, same auto-layout algorithm — the only change from Phase 0 is
that a single-consumer constant (Ticket 2, \`classifySatelliteConstants\` in
\`satellites.js\`) is excluded from both the layout input and the metrics
entirely, the same way \`buildLayoutMetricsInput\`'s
\`satelliteByConstantId\` option and \`VisualDesigner.jsx\`'s own
\`handleAutoLayout\` filter now exclude it from the real canvas. Pinning
(the other half of Ticket 2) has no effect on THIS table — every fixture
here is freshly laid out with nothing pinned, matching Phase 0's own "fresh
layout" starting point; pinning only changes what a SUBSEQUENT re-layout
leaves alone, which isn't something a one-shot baseline capture exercises.

${toMarkdownTable(phase1Rows)}

${METHODOLOGY}
- Edges measured exclude a docked satellite's own edge to its consumer (the
  node itself is skipped, so that edge has nowhere to terminate — see
  \`buildLayoutMetricsInput\`'s own comment). Any node/edge count drop
  between Phase 0 and Phase 1 on the SAME fixture is exactly the "half the
  canvas... doing no structural work" reduction Ticket 2 targeted, not
  layout-quality noise.
`,
};

const phase2Rows = measureLanePhase();
const uk = phase2Rows.find(r => r.fixture === 'uk-power');
const uk1 = phase1Rows.find(r => r.fixture === 'uk-power');
const ukCrossingDelta = uk1 ? Math.round((1 - uk.edgeCrossings / uk1.edgeCrossings) * 1000) / 10 : null;
const phase2 = {
  heading: '## Phase 2 — SD-Aware Lane Layout (Ticket 3)',
  body: `Replaces plain whole-model dagre with \`computeSDAwareLayout\`
(\`laneLayout.js\`): connected-component spine extraction per sub-model
(stock↔flow chains laid out left-to-right, multiple disjoint chains
stacked vertically), a hand-rolled multi-pass Sugiyama-style rank+
barycenter placement for auxiliaries/full-node constants above each
lane's spine, and sub-model lanes stacked top-to-bottom in an order
chosen by brute-force minimum-linear-arrangement search over cross-lane
edge weight (not hardcoded — verified on UK Power: Generation and Costs
share the heaviest cross-lane weight of any pair and the search does
place them adjacent).

${toMarkdownTable(phase2Rows)}

${METHODOLOGY}
- Node overlaps are 0 on every fixture — the earlier draft of this
  algorithm did NOT hold that during development; two real bugs (an edge
  field-name mismatch that silently dropped every spine→auxiliary rank
  edge, and a fixed 40px sibling gap that didn't scale with actual node
  size) were caught by exactly this table showing a regression and fixed
  before landing — see docs/decisions/ADR-027's own "Findings" section.
- **Edge crossings — the honest result:** UK Power's crossing count is
  ${uk.edgeCrossings}${ukCrossingDelta !== null ? ` (${ukCrossingDelta >= 0 ? '−' : '+'}${Math.abs(ukCrossingDelta)}% vs Phase 1's ${uk1.edgeCrossings})` : ''},
  short of the ticket's own "at least 50% below Phase 1" bar. Root cause,
  verified by isolating which specific edges cross the most (not
  guessed): the large majority of crossings involve a CROSS-lane edge —
  concretely, \`network_investment\`'s equation sums three stocks that
  live in a DIFFERENT lane (Generation) than it does (Costs), so three
  long lines each cross straight through Generation's own dense internal
  content on their way to a Costs-lane target, no matter how the lanes
  are ordered or how good Generation's own internal layout is. This is
  the EXACT class of problem the ticket pack's own Ticket 4 (ghost/alias
  variables) is scoped to solve — "these produce long cross-lane edges
  that no layout can fix" is that ticket's own stated problem
  description. Lane-based organization, clean spines, and correct
  adjacency discovery are all genuine, measured wins here (see the
  node/edge-count columns and the small fixture holding at 0
  crossings — no regression); eliminating cross-lane crossings
  specifically is not a Ticket-3-alone win, by the ticket pack's own
  architecture.
`,
};

const phase3Rows = measureGhostPhase();
const uk3 = phase3Rows.find(r => r.fixture === 'uk-power');
const ukCrossingDelta3 = uk ? Math.round((1 - uk3.edgeCrossings / uk.edgeCrossings) * 1000) / 10 : null;
const phase3 = {
  heading: '## Phase 3 — Auto-Ghost Policy (Ticket 4)',
  body: `Same fixtures, same lane positions as Phase 2 (\`computeSDAwareLayout\`,
unchanged) — the only variable is \`autoGhosting.js\`'s policy layered on
top: any already-ghostable variable (auxiliary/constant/table function —
ADR-015's own v1 scope, never a stock or flow) referenced from a different
sub-model than its own (any count), or referenced by ${'`'}3+${'`'} equations overall,
gets one extra placement per remote/dense consumer cluster, positioned at
that cluster's centroid with a small spiral collision search so it never
lands on top of an existing node. \`buildLayoutMetricsInput\` now redirects
each edge to its nearest physical instance whenever \`graph.ghosts\` is
non-empty (reusing \`ghosts.js\`'s own production resolver), so this phase
measures the graph a user would actually SEE after auto-ghosting, not the
raw dependency graph Phase 0-2 measured.

${toMarkdownTable(phase3Rows)}

New ghosts placed per fixture: ${phase3Rows.map(r => `${r.fixture} (${r.newGhostCount})`).join(', ')}.

${METHODOLOGY}
- **UK Power now meets the ticket pack's own 50%-crossing-reduction bar**:
  ${uk3.edgeCrossings} crossings${ukCrossingDelta3 !== null ? ` (${ukCrossingDelta3 >= 0 ? '−' : '+'}${Math.abs(ukCrossingDelta3)}% vs Phase 2's ${uk.edgeCrossings})` : ''},
  with 0 node overlaps — the first pass at ghost placement (anchor +
  fixed offset, no collision handling) actually regressed overlaps to 20;
  switching to the spiral search documented in \`autoGhosting.js\`'s own
  \`findClearPosition\` fixed that while keeping nearly all of the crossing
  win (a straight-line "push straight down" fallback tried first gave back
  roughly half the reduction for the same zero-overlap result — see
  ADR-028's "Findings").
- **This does NOT close Ticket 3's own honest gap for every edge** —
  \`network_investment\`'s three longest cross-lane lines (ADR-027's
  root-caused example) sum three STOCK values, and stocks are never
  ghostable (ADR-015's deliberate v1 scope: a duplicated stock has no
  principled way to pick which physical instance a pipe edge should
  connect to). Auto-ghosting fixes every crossing caused by a widely- or
  cross-lane-referenced AUXILIARY/CONSTANT/TABLE-FUNCTION hub — a real,
  measured majority of UK Power's Phase 2 crossings — while this specific
  stock-hub family remains exactly as Phase 2 left it, by design, not by
  oversight.
`,
};

const phase4Rows = measureImportParityPhase();
const uk4 = phase4Rows.find(r => r.fixture === 'uk-power');
const phase4 = {
  heading: '## Phase 4 — Spacing & Import-Parity Amendments (ADR-030)',
  body: `A post-review amendment pass, not a new ticket in the original series —
four defects reported against real usage: auto-layout not applying on
paste/import, nodes packed too close together, edge arrowheads landing on
satellite chip rows, and cross-lane bundled edges detouring toward a
distant shared point. Same fixtures, but this phase runs
\`runSDAwareLayoutPipeline\` (\`layoutPipeline.js\`) directly instead of a
bespoke re-implementation of its steps — see that function's own header
comment for why that, not a second parallel computation, is what makes
"import layout == button layout" true by construction rather than by two
implementations happening to agree.

Spacing constants changed from Phase 2/3's own values: \`AUX_MIN_GAP\`
20→60px and the flat \`AUX_RANK_STEP\` (110px, height-blind) replaced by
height-aware banding at a 60px gap — both now match
\`computeAutoLayout\`'s own dagre \`nodesep: 60\` used everywhere else in
the same layout, instead of packing the auxiliary/constant band 3-4x
tighter than the rest of it. Lane-to-lane stacking now targets a stable
48px gap between rendered CONTAINER BORDERS (accounting for sub-model
container chrome, which the old flat 100px \`LANE_GAP\` never did) rather
than 100px between raw member bounding boxes, which rendered as 24px (or
negative, once a satellite chip row was involved) between borders. A
docked satellite's chip row is now reserved everywhere — lane bounds,
same-rank sibling spacing, and edge attachment (a floating edge widens its
effective attachment box to clear the row instead of landing on it).
Cross-lane edge bundling now caps how far any single edge's curve may
deviate from its own straight chord (\`MAX_BUNDLE_PULL\`, 80px) regardless
of how far the shared bundle point sits — a nearby edge bundles exactly as
before, a far one gets a gentle nudge instead of a grotesque detour with
its polarity badge stranded along the way (a purely cosmetic change,
invisible to every metric in this table — see \`edgeBundling.js\`'s own
comment).

${toMarkdownTable(phase4Rows)}

New ghosts placed per fixture: ${phase4Rows.map(r => `${r.fixture} (${r.newGhostCount})`).join(', ')}.

${METHODOLOGY}
- **Zero overlaps and zero tight pairs on every fixture**, including
  \`table-fn-clinic\` (ADR-030's own purpose-built fixture — the three
  above it all happen to contain zero table functions, so none of them
  could exercise \`laneLayout.js\`'s prior table-function placement
  omission, a genuine regression this phase also fixes). UK Power:
  ${uk4.nodeOverlapCount} overlaps, ${uk4.minNodeClearance}px minimum
  clearance, ${uk4.tightPairCount} tight pairs — Phase 2/3 both already
  read 0 overlaps on this same fixture using the OLD chip/table-function-
  blind sizing, which is precisely the "0 while the canvas doesn't" gap
  this phase's own \`minNodeClearance\`/chip-row awareness closes.
- **This table itself caught a real bug before it shipped**: the first
  version of this amendment left \`autoGhosting.js\`'s own collision-box
  construction chip-blind — a fresh auto-ghost's clear-position search
  only ever saw a chip-bearing consumer's BARE \`NODE_SHAPES\` box, so a
  ghost could land within (this run: UK Power showed a genuine 1-node
  overlap, −22px clearance) that consumer's real, wider rendered
  footprint. Fixed by threading the same \`chipCountByConsumerId\`
  \`laneLayout.js\`/\`layoutMetrics.js\` already use into
  \`applyAutoGhostPolicy\`'s own existing-box construction
  (\`effectiveBoxFor\`, \`autoGhosting.js\`) — exactly the kind of
  divergence-between-assumed-and-rendered-size bug this whole metrics
  module exists to catch, caught by it.
- Edge crossings/total edge length shift somewhat from Phase 3 on most
  fixtures (UK Power: ${uk3.edgeCrossings}→${uk4.edgeCrossings} crossings)
  — NOT a layout-algorithm change (still the same \`computeSDAwareLayout\`
  call, same topology): the spacing constants themselves changed
  (\`AUX_MIN_GAP\`/\`AUX_VERTICAL_GAP\`/lane stacking, above), which moves
  where auxiliaries/constants/lanes land even with no chip or ghost
  involved, and a chip-aware auto-ghost search can additionally choose a
  different clear spot than the old chip-blind one did for the same
  candidate. \`small-predator-prey\` (no sub-models, no auto-ghost
  candidates at all) keeps Phase 3's exact 0 crossings — the one fixture
  genuinely unaffected by anything in this phase beyond a few px of edge
  length from the spacing constants alone.
`,
};

// Phase 5 (ADR-027 amendment, heuristic lane ordering) changes only which
// lane order computeSDAwareLayout picks, so its table reports that choice
// directly: the lane-order cost (computeLaneOrder's own sum of cross-lane
// weight x lane distance) for the input order and for the chosen order.
// The layout numbers for the same code are Phase 4's table above, which
// already runs the new ordering.
const MAX_PERMUTE_LANES = 8; // mirrors laneLayout.js, only to label the method column
const phase5Rows = fixtures.map(({ name, model }) => {
  const groups = groupBySubModel(model);
  const laneOf = new Map();
  const lanes = [];
  for (const [laneId, group] of groups) {
    const members = [...group.stocks, ...group.flows, ...group.auxiliaries, ...group.constants, ...group.tableFunctions];
    if (laneId !== null && members.length > 0) lanes.push(laneId);
    for (const v of members) laneOf.set(v.id, laneId);
  }
  const weights = buildCrossLaneWeights(model, laneOf);
  const chosen = computeLaneOrder(lanes, weights);
  const method = lanes.length <= 1 ? 'none needed' : lanes.length <= MAX_PERMUTE_LANES ? 'brute force' : 'local search';
  return { fixture: name, lanes: lanes.length, method, inputCost: laneOrderCost(lanes, weights), chosenCost: laneOrderCost(chosen, weights) };
});
const phase5 = {
  heading: '## Phase 5 — Heuristic Lane Ordering Beyond 8 Lanes (ADR-027 amendment)',
  body: `Before this phase, \`computeLaneOrder\` kept the input lane order for
any model with more than 8 sub-models (\`MAX_PERMUTE_LANES\`), which is
exactly the size where a good order matters most. Beyond 8 lanes it now
runs a deterministic local search (swaps, single-lane moves and segment
reversals, from both the input order and a greedy seed), and at 8 lanes or
fewer it still brute-forces, so every fixture at or under the ceiling
keeps exactly the order it had. \`twelve-sector-city\` is this phase's own
fixture: 12 sub-models listed in a scrambled order, the first fixture over
the ceiling.

| Fixture | Lanes | Method | Input-order cost | Chosen-order cost |
|---|---|---|---|---|
${phase5Rows.map(r => `| ${r.fixture} | ${r.lanes} | ${r.method} | ${r.inputCost} | ${r.chosenCost} |`).join('\n')}

The layout effect is in Phase 4's table above, which runs the same
pipeline with the new ordering. Measured once with the old code (input
order kept) for comparison, \`twelve-sector-city\` had 400 edge crossings
and 68,712px total edge length.
`,
};

// Phase 6 (ADR-043) is Phase 4's exact pipeline with stocks allowed into
// the one-time auto-ghost policy as value-only aliases (stockAliases on,
// the app's default). Every number this phase moves against Phase 4 comes
// from those aliases alone.
const phase6Rows = measureImportParityPhase({ stockAliases: true });
const uk6 = phase6Rows.find(r => r.fixture === 'uk-power');
const phase6 = {
  heading: '## Phase 6 — Value-Only Stock Aliases (ADR-043)',
  body: `ADR-028's auto-ghosting could not touch UK Power's largest crossing
family, \`network_investment\` reading three generation-capacity stocks in
another lane, because stocks were never ghostable. A stock's ghost is now a
value-only alias: it shows the stock's value and takes causal links, but
pipes always stay on the real stock. Stocks join the same one-time policy
for readers in other sub-models only (never their home lane). Same
pipeline and fixtures as Phase 4.

${toMarkdownTable(phase6Rows)}

New ghosts placed per fixture (of which stock aliases): ${phase6Rows.map(r => `${r.fixture} (${r.newGhostCount}, ${r.newStockAliasCount})`).join(', ')}.

- UK Power: ${uk4.edgeCrossings} → ${uk6.edgeCrossings} crossings, ${uk4.totalEdgeLength} → ${uk6.totalEdgeLength}px total edge length, ${uk6.nodeOverlapCount} overlaps, ${uk6.tightPairCount} tight pairs.
`,
};

const existing = existsSync(OUT_PATH) ? readFileSync(OUT_PATH, 'utf8') : '';
// The intro header is always rewritten fresh from HEADER above (not
// upsertSection'd like a phase) — it has no heading of its own to anchor
// on, and unlike a phase section it's meant to track the script's CURRENT
// wording, not freeze at whatever it said the day a given phase first ran.
const firstHeadingIndex = existing.indexOf('\n## ');
let body = HEADER + '\n' + (firstHeadingIndex === -1 ? '' : existing.slice(firstHeadingIndex + 1));
for (const { heading, body: sectionBody } of [phase0, phase1, phase2, phase3, phase4, phase5, phase6]) {
  body = upsertSection(body, heading, `${heading}\n\n${sectionBody}`);
}

writeFileSync(OUT_PATH, body);
console.log(`Wrote ${OUT_PATH}`);
console.log('Phase 0:');
console.log(toMarkdownTable(phase0Rows));
console.log('Phase 1:');
console.log(toMarkdownTable(phase1Rows));
console.log('Phase 2:');
console.log(toMarkdownTable(phase2Rows));
console.log('Phase 3:');
console.log(toMarkdownTable(phase3Rows));
console.log('Phase 4:');
console.log(toMarkdownTable(phase4Rows));
console.log('Phase 5:');
console.log(phase5Rows);
console.log('Phase 6:');
console.log(toMarkdownTable(phase6Rows));
