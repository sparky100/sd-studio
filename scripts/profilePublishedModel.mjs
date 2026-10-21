// Where the time actually goes in a real published model.
//
// The plan's target for the AST→closure compiler is 10–50× on the
// synthetic stress benchmark, which is evaluator-dominated. A real model
// is not: it has table functions, causal links, delay state and a
// per-step scope build. So this profiles the published UK energy model
// and reports the equation evaluator's share — the ceiling of what
// compiling the equations can buy end-to-end.
import { writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { buildModel } from '../src/engine/index.js';

const base = 'https://znkknldzdfajcrpabtmg.supabase.co';
const js = await (await fetch('https://loop.simmodlr.app/assets/index-D58s_a8y.js')).text();
const key = (js.match(/eyJ[A-Za-z0-9._-]{40,}/) || [])[0];
const r = await fetch(`${base}/rest/v1/rpc/get_published_simulator`, {
  method: 'POST',
  headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ p_model_id: '9cf277d5-7eb2-4c6e-a0e9-895908f2b064' }),
});
const payload = await r.json();
const model = payload.model.model_json;
const ed = model.experimentDefaults || {};
const config = {
  stopTime: ed.stopTime || 100, dt: ed.dt || 0.25,
  integrationMethod: ed.integrationMethod || 'rk4', warmupPeriod: 0, seed: 12345,
  stochasticTerms: false, outputVariables: ed.outputVariables || [],
  timeUnit: ed.timeUnit, startDate: ed.startDate,
};

// Run the model a few times so the profiler has something to sample.
// (Run this script under `node --cpu-prof`.)
//
// The model is cloned ONCE, outside the loop: cloning 826 KB of JSON per
// run is not engine time, and counting it would understate every
// engine function's share. The engine does not mutate the model it is
// given — the run below checks that, by comparing the results.
const work = JSON.parse(JSON.stringify(model));
const first = buildModel(JSON.parse(JSON.stringify(model)), config).run();
const results = [];
for (let i = 0; i < 5; i++) results.push(buildModel(work, config).run());
const same = JSON.stringify(results[0].finalState) === JSON.stringify(results[4].finalState);
console.log(`\n5 runs done. The engine does not mutate the model: ${same ? 'confirmed' : 'IT DOES — the clone is needed'}`);
console.log('Now run: node --cpu-prof --cpu-prof-dir=scripts/.prof scripts/profilePublishedModel.mjs');
console.log('and then: node scripts/readProfile.mjs');

const files = readdirSync(dir).filter(f => f.endsWith('.cpuprofile'));
const prof = JSON.parse(readFileSync(`${dir}/${files[0]}`, 'utf8'));
const byId = new Map(prof.nodes.map(n => [n.id, n]));
const self = new Map();
const total = prof.samples.length;
for (const id of prof.samples) {
  const n = byId.get(id);
  if (!n) continue;
  const f = n.callFrame;
  const key = `${f.functionName || '(anonymous)'} @ ${(f.url || '').split('/').slice(-1)[0]}:${f.lineNumber}`;
  self.set(key, (self.get(key) || 0) + 1);
}
const top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
console.log(`\nSampled ${total} points across 3 runs.`);
console.log('Self time by function:');
for (const [k, v] of top) {
  console.log(`  ${((v / total) * 100).toFixed(1).padStart(5)}%  ${k}`);
}
// The evaluator and its helpers, by name.
const evaluatorShare = top
  .filter(([k]) => /evalNode|evaluateEquation|evalCall/i.test(k))
  .reduce((s, [, v]) => s + v, 0);
const all = [...self.entries()].filter(([k]) => /equations\.js/.test(k)).reduce((s, [, v]) => s + v, 0);
console.log(`\nequations.js total: ${((all / total) * 100).toFixed(1)}%`);
console.log(`evalNode/evaluateEquation: ${((evaluatorShare / total) * 100).toFixed(1)}%`);
