// Prints a real explanation, so the shape of the answer can be read
// rather than inferred from the tests. A manual script, not a test.

import { referenceModels } from '../src/data/referenceModels.js';
import { explainVariable, explainSubModel } from '../src/engine/modelExplanation.js';
import { backfillCausalLinks } from '../src/ui/shared/equationCausalLinks.js';

const raw = referenceModels.find(rm => rm.id === 'ref-population-collapse') || referenceModels[0];
// A model that came through the app has its causal links derived from its
// equations (prepareNewModelJson does this on import); the hand-written
// reference fixtures do not, and without them the loop detector sees no
// feedback at all.
const model = { ...raw, causalLinks: backfillCausalLinks(raw) };
console.log(`\n=== ${model.name} ===\n`);

const target = (model.auxiliaries || [])[0];
const e = explainVariable(model, target.id);

console.log(`--- explainVariable: ${e.name} (${e.kind}) ---`);
console.log(`${e.source.label}: ${e.source.text}`);
console.log(`units: ${e.units || '—'}`);
if (e.description) console.log(`description: ${e.description}`);
console.log(`sub-model: ${e.subModel ? e.subModel.name : '—'}`);

function show(node, indent = 2) {
  const pad = ' '.repeat(indent);
  const flag = node.cycle ? '  [feedback loop — already shown above]' : node.truncated ? '  [expansion stopped here]' : node.parseError ? `  [could not be read: ${node.parseError}]` : '';
  console.log(`${pad}${node.name}  (${node.kind}${node.units ? ', ' + node.units : ''})${flag}`);
  if (node.source && node.source.label !== 'Value') {
    console.log(`${pad}  ${node.source.label}: ${node.source.text}`);
  }
  for (const c of node.children) show(c, indent + 4);
  for (const f of node.inflows) { console.log(`${pad}  + inflow →`); show(f, indent + 4); }
  for (const f of node.outflows) { console.log(`${pad}  - outflow →`); show(f, indent + 4); }
}
console.log('\nderivation:');
show(e.derivation);

if (e.loops.length) {
  console.log(`\nloops (${e.loops.length}):`);
  for (const l of e.loops) console.log(`  ${l.type} ${l.label}: ${l.members.join(' → ')}`);
}
if (e.references.length) {
  console.log(`\nused by (${e.references.length}):`);
  for (const r of e.references) console.log(`  ${r.name} (via ${r.via})`);
}
if (e.backing.length) {
  console.log(`\nbacking (${e.backing.length}):`);
  for (const b of e.backing) console.log(`  ${b.recordType}: ${b.detail}`);
}
if (e.warnings.length) {
  console.log(`\nwarnings (${e.warnings.length}):`);
  for (const w of e.warnings) console.log(`  ${w}`);
}

const sm = (model.subModels || [])[0];
if (sm) {
  const s = explainSubModel(model, sm.id);
  console.log(`\n--- explainSubModel: ${s.name} ---`);
  console.log(`members (${s.memberCount}): ${s.members.map(m => m.name).join(', ')}`);
  console.log(`\ntakes in from outside:`);
  for (const i of s.boundary.inputs) console.log(`  ${i.name} (${i.kind}) via ${i.via}${i.from ? ` from ${i.from}` : ''}`);
  console.log(`\nfeeds to the outside:`);
  for (const o of s.boundary.outputs) console.log(`  ${o.name} (${o.kind}) via ${o.via}${o.to ? ` to ${o.to}` : ''}`);
  console.log(`\nevidence coverage: ${s.evidenceCoverage.backed} of ${s.evidenceCoverage.total}`);
  console.log(`\nloops (${s.loops.length}): ${s.loops.map(l => `${l.type} ${l.label}`).join(', ') || 'none'}`);
}
console.log();
