// Read a Node .cpuprofile and report where the time went.
//
//   node --cpu-prof --cpu-prof-dir=scripts/.prof scripts/profilePublishedModel.mjs
//   node scripts/readProfile.mjs
//
// Uses the profile's own time deltas, so the percentages are of WALL
// TIME rather than of sample counts — and the fetch and the one-off
// model clone in the profiling script are excluded by reporting the
// engine's share of the whole run.
import { readFileSync, readdirSync } from 'node:fs';

const dir = 'scripts/.prof';
const files = readdirSync(dir).filter(f => f.endsWith('.cpuprofile'));
if (files.length === 0) {
  console.error('No .cpuprofile in scripts/.prof — run the profiler first.');
  process.exit(1);
}
const prof = JSON.parse(readFileSync(`${dir}/${files[0]}`, 'utf8'));
const byId = new Map(prof.nodes.map(n => [n.id, n]));

// timeDeltas[i] is the time before samples[i] was taken.
const deltas = prof.timeDeltas || prof.samples.map(() => 1);
const self = new Map();
const byFile = new Map();
let wall = 0;
for (let i = 0; i < prof.samples.length; i++) {
  const dt = deltas[i] ?? 0;
  const n = byId.get(prof.samples[i]);
  if (!n) { wall += dt; continue; }
  const f = n.callFrame;
  const file = (f.url || '').split('/').slice(-1)[0] || '(node)';
  const key = `${f.functionName || '(anonymous)'} @ ${file}:${f.lineNumber}`;
  self.set(key, (self.get(key) || 0) + dt);
  byFile.set(file, (byFile.get(file) || 0) + dt);
  wall += dt;
}
const ms = v => (v / 1000).toFixed(0);
const pct = v => ((v / wall) * 100).toFixed(1).padStart(5);

const ENGINE = /equations\.js|integrator\.js|subscriptUtils\.js|index\.js|validator\.js/;
let engine = 0;
for (const [file, t] of byFile) if (ENGINE.test(file)) engine += t;

console.log(`\nTotal wall time in the profile: ${ms(wall)} ms`);
console.log(`Engine time (equations, integrator, subscripts): ${ms(engine)} ms — ${pct(engine)} of wall`);
console.log('\nSelf time by function:');
for (const [k, v] of [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14)) {
  console.log(`  ${pct(v)}%  ${ms(v).padStart(6)} ms  ${k}`);
}
const of = (re) => [...self.entries()].filter(([k]) => re.test(k)).reduce((s, [, v]) => s + v, 0);
const evaluator = of(/equations\.js/);
const evalNode = of(/evalNode/);
const buildScope = of(/buildScope/);
const topo = of(/topologicalSort/);
console.log(`\nWithin the engine:`);
console.log(`  equations.js (the tree-walking evaluator): ${pct(evaluator)} of wall — ${((evaluator / engine) * 100).toFixed(0)}% of engine time`);
console.log(`  of which evalNode:                          ${pct(evalNode)} of wall`);
console.log(`  buildScope (per-step scope build):           ${pct(buildScope)} of wall — ${((buildScope / engine) * 100).toFixed(0)}% of engine time`);
console.log(`  topologicalSort (per run):                  ${pct(topo)} of wall`);
console.log(`\nSo compiling the equations to closures could remove at most ~${((evaluator / engine) * 100).toFixed(0)}% of the`);
console.log("engine's time on a real model — not the 10-50x the plan's synthetic stress benchmark promises.");
