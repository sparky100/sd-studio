// A quick performance sanity check for the model-explanation engine.
//
// The explanation engine parses every equation in the model to build its
// reference map, so the question is whether that stays cheap on a model
// of a realistic size. This is a manual script, not a test — the number
// is informational, and the hard correctness guards live in
// tests/engine/modelExplanation.test.js.

import { referenceModels } from '../src/data/referenceModels.js';
import { explainModel, explainVariable, explainSubModel, buildDerivation } from '../src/engine/modelExplanation.js';

const model = referenceModels.find(rm => rm.id === 'ref-population-collapse')
  || referenceModels.find(rm => rm.stocks?.length)
  || referenceModels[0];

const count = (model.stocks?.length || 0) + (model.flows?.length || 0) + (model.auxiliaries?.length || 0) + (model.constants?.length || 0);

console.log(`model: ${model.name} — ${count} variables`);

let t0 = performance.now();
const summary = explainModel(model);
const tSummary = performance.now() - t0;

t0 = performance.now();
const varId = (model.auxiliaries?.[0] || model.stocks?.[0])?.id;
const one = explainVariable(model, varId);
const tVariable = performance.now() - t0;

t0 = performance.now();
const tree = buildDerivation(model, varId);
const tTree = performance.now() - t0;

t0 = performance.now();
const smId = (model.subModels?.[0])?.id;
const sub = smId ? explainSubModel(model, smId) : null;
const tSub = performance.now() - t0;

// The Inspector re-renders on every canvas drag frame, and the explanation
// is computed there — so this number is a per-frame budget, not a
// one-off.
t0 = performance.now();
for (let i = 0; i < 20; i++) explainVariable(model, varId);
const tPerFrame = (performance.now() - t0) / 20;

console.log(`explainModel        ${tSummary.toFixed(1)} ms  (${summary.variables.length} variables indexed)`);
console.log(`explainVariable     ${tVariable.toFixed(1)} ms  (${one?.name})`);
console.log(`buildDerivation     ${tTree.toFixed(1)} ms  (${tree?.children?.length ?? 0} top-level children)`);
console.log(`explainSubModel     ${tSub.toFixed(1)} ms  (${sub?.memberCount ?? 0} members, ${sub?.boundary?.inputs?.length ?? 0} in / ${sub?.boundary?.outputs?.length ?? 0} out)`);
console.log(`per Inspector frame ${tPerFrame.toFixed(1)} ms  (20 calls)`);

// ── Scaling ──────────────────────────────────────────────────────────────────
// The Inspector re-renders on every canvas drag frame, and the explanation
// is computed there, so the per-frame cost is what matters. A synthetic
// model at the scale of a real pathways model (the largest thing the app
// is expected to hold) is the worst case.
function bigModel(stocks, flows, auxes, links) {
  const m = {
    name: 'Synthetic pathways',
    stocks: [], flows: [], auxiliaries: [], constants: [],
    subModels: [{ id: 'sm1', name: 'Supply' }],
    causalLinks: [], goals: [],
    experimentDefaults: { stopTime: 100, dt: 0.25, integrationMethod: 'rk4', seed: 42 },
  };
  for (let i = 0; i < stocks; i++) {
    m.stocks.push({ id: `s${i}`, name: `Stock ${i}`, units: 'GW', initialEquation: '10', subModelId: 'sm1' });
  }
  for (let i = 0; i < flows; i++) {
    m.flows.push({ id: `f${i}`, name: `Flow ${i}`, units: 'GW/yr', equation: `Stock ${i % stocks} * 0.1`, sourceStockId: `s${i % stocks}`, destStockId: `s${(i + 1) % stocks}` });
  }
  for (let i = 0; i < auxes; i++) {
    m.auxiliaries.push({ id: `a${i}`, name: `Aux ${i}`, units: '1', equation: `Stock ${i % stocks} / 2` });
  }
  for (let i = 0; i < links; i++) {
    m.causalLinks.push({ id: `cl${i}`, fromId: `s${i % stocks}`, toId: `a${i % auxes}`, polarity: '+' });
  }
  return m;
}

const big = bigModel(40, 60, 200, 200);
t0 = performance.now();
const bigVar = explainVariable(big, 'a0');
const tBigVar = performance.now() - t0;

t0 = performance.now();
for (let i = 0; i < 20; i++) explainVariable(big, 'a0');
const tBigFrame = (performance.now() - t0) / 20;

t0 = performance.now();
const bigSummary = explainModel(big);
const tBigModel = performance.now() - t0;

console.log(`\nsynthetic: ${bigSummary.counts.stocks} stocks, ${bigSummary.counts.flows} flows, ${bigSummary.counts.auxiliaries} auxiliaries, ${bigSummary.counts.causalLinks} links`);
console.log(`  explainVariable      ${tBigVar.toFixed(1)} ms (cold)`);
console.log(`  per Inspector frame  ${tBigFrame.toFixed(1)} ms  (20 calls)`);
console.log(`  explainModel         ${tBigModel.toFixed(1)} ms  (${bigSummary.variables.length} variables indexed)`);
console.log(`  loops detected       ${bigSummary.loops.length}`);
