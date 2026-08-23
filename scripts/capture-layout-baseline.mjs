#!/usr/bin/env node
// Regenerates layout-baseline.md by running the current auto-layout
// algorithm (dagre, via src/ui/visual-designer/autoLayout.js) against the
// three fixture models in tests/fixtures/, then measuring the result with
// src/ui/visual-designer/layoutMetrics.js. This is the "does this layout
// change actually help" instrument for the whole Loop Canvas Layout ticket
// series (docs/decisions/ADR-025) — each ticket that changes layout
// behavior re-runs this and appends a new dated section to the same file,
// so every phase can be diffed against every prior one.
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
import { normalizeSubModels } from '../src/engine/modelNormalize.js';
import { backfillCausalLinks } from '../src/ui/shared/equationCausalLinks.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = join(__dirname, '..', 'tests', 'fixtures');
const OUT_PATH = join(__dirname, '..', 'layout-baseline.md');

const KIND_LIST_KEY = { stock: 'stocks', flow: 'flows', auxiliary: 'auxiliaries', constant: 'constants', tableFunction: 'tableFunctions' };

// Builds computeAutoLayout's {nodes, edges} input from a model — the exact
// same node list and edge weighting (pipe=3, causal link=1) VisualDesigner.
// jsx's handleAutoLayout uses for its "Auto-layout" toolbar button, so this
// script's positions are what a user actually gets from that button, not a
// bespoke layout invented just for measurement.
function buildAutoLayoutInput(model) {
  const nodes = [];
  for (const [kind, listKey] of Object.entries(KIND_LIST_KEY)) {
    for (const v of (model[listKey] || [])) nodes.push({ id: v.id, kind });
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

const rows = fixtureFiles.map(fileName => {
  const model = loadFixture(fileName);
  const { nodes, edges } = buildAutoLayoutInput(model);
  const positions = computeAutoLayout(nodes, edges);
  const input = buildLayoutMetricsInput(model, positions);
  const metrics = computeLayoutMetrics(input);
  return { fixture: basename(fileName, '.json'), ...metrics };
});

const COLUMNS = [
  ['fixture', 'Fixture'],
  ['nodeCount', 'Nodes'],
  ['edgeCount', 'Edges'],
  ['edgeCrossings', 'Edge crossings'],
  ['totalEdgeLength', 'Total edge length (px)'],
  ['crossSubModelEdgeCount', 'Cross-subModel edges'],
  ['nodeOverlapCount', 'Node overlaps'],
];

function toMarkdownTable(rows) {
  const header = `| ${COLUMNS.map(([, label]) => label).join(' | ')} |`;
  const sep = `|${COLUMNS.map(() => '---').join('|')}|`;
  const body = rows.map(r => `| ${COLUMNS.map(([key]) => r[key]).join(' | ')} |`).join('\n');
  return [header, sep, body].join('\n');
}

const table = toMarkdownTable(rows);

const PHASE_HEADING = '## Phase 0 — Baseline (Ticket 1)';
const section = `${PHASE_HEADING}

Captured by \`npm run layout-baseline\` (\`scripts/capture-layout-baseline.mjs\`)
against the fixtures in \`tests/fixtures/\`, run through today's auto-layout
unchanged (dagre, \`rankdir: 'LR'\`, pipe edges weighted 3, causal links
weighted 1 — the exact same computation the "Auto-layout" toolbar button
runs). Zero layout behavior changed to produce this table — see
docs/decisions/ADR-025-layout-metrics-and-fixtures.md. Each fixture's
\`causalLinks\` is fully backfilled from its equations first
(\`backfillCausalLinks\`) — the same step a real import goes through
(\`prepareNewModelJson.js\`) — so the graph measured is the model's complete
dependency structure, not just whichever links a fixture's author happened
to hand-record.

${table}

**How to read these columns** (see \`src/ui/visual-designer/layoutMetrics.js\`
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
- Edges measured are the raw dependency graph only (stock↔flow pipes +
  causal links) — no ghost/collapse rerouting, no sub-model container
  chrome. Later tickets that add satellites/lanes/ghost-v2 rerouting will
  change what \`buildLayoutMetricsInput\` should draw an edge to; that's a
  deliberate re-scoping for whichever ticket adds it, not a bug in this
  baseline.
`;

// Idempotent, append-friendly: re-running this script only ever replaces
// the section under PHASE_HEADING, leaving any later "## Phase N" sections
// a subsequent ticket's own capture step already appended untouched. A
// future ticket that adds its own phase either extends this script with a
// second heading/section pair, or appends its own section the same way —
// either way this file accumulates one section per ticket rather than
// getting clobbered by the next `npm run layout-baseline`.
const HEADER = `# Layout Baseline

Quantitative layout-quality numbers for the Loop Canvas Layout ticket
series (docs/decisions/ADR-025-layout-metrics-and-fixtures.md), one section
per phase, oldest first — never edited by hand. Regenerate Phase 0 with
\`npm run layout-baseline\`; later phases are appended by whichever ticket
adds them.
`;

let body;
if (existsSync(OUT_PATH)) {
  const existing = readFileSync(OUT_PATH, 'utf8');
  const headingIndex = existing.indexOf(PHASE_HEADING);
  if (headingIndex === -1) {
    body = existing.trimEnd() + '\n\n' + section;
  } else {
    const before = existing.slice(0, headingIndex);
    const after = existing.slice(headingIndex + PHASE_HEADING.length);
    const nextHeadingIndex = after.indexOf('\n## ');
    const afterThisSection = nextHeadingIndex === -1 ? '' : after.slice(nextHeadingIndex + 1);
    body = before + section + (afterThisSection ? '\n' + afterThisSection : '');
  }
} else {
  body = HEADER + '\n' + section;
}

writeFileSync(OUT_PATH, body);
console.log(`Wrote ${OUT_PATH}`);
console.log(table);
