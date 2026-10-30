// Compare two engine checkouts on one model, value for value.
//
//   node scripts/compareEngines.mjs <rootA> <rootB> <modelFile> [stopTime]
//
// Imports src/engine/index.js from each checkout (for example the working
// tree and a git worktree of main), runs the same model with the same
// settings in both, and compares every timeSeries value and every
// finalState value with Object.is. Prints "identical (N values)", or the
// first difference (variable id, element, time index, both values), and
// exits 1 on any difference.
//
// It is the side-by-side check for a speed-up: the answer must be
// identical, bit for bit.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [rootA, rootB, modelFile, stopArg] = process.argv.slice(2);
if (!rootA || !rootB || !modelFile) {
  console.error('usage: node scripts/compareEngines.mjs <rootA> <rootB> <modelFile> [stopTime]');
  process.exit(2);
}

const model = JSON.parse(readFileSync(resolve(modelFile), 'utf8'));
const ed = model.experimentDefaults || {};
const config = {
  stopTime: stopArg !== undefined ? Number(stopArg) : (ed.stopTime ?? 100),
  dt: ed.dt ?? 0.25,
  integrationMethod: ed.integrationMethod || 'rk4',
  warmupPeriod: ed.warmupPeriod ?? 0,
  seed: ed.seed ?? 12345,
  stochasticTerms: !!ed.stochasticTerms,
  outputVariables: ed.outputVariables || [],
  timeUnit: ed.timeUnit,
  startDate: ed.startDate,
};

async function runIn(root) {
  const engine = await import(pathToFileURL(resolve(root, 'src/engine/index.js')).href);
  return engine.buildModel(structuredClone(model), config).run();
}

// Walk two values in step. Returns the first difference, or null. Counts
// every leaf it compares in `counter.n`.
function firstDifference(a, b, path, counter) {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return { path, a, b, note: 'length differs' };
    }
    for (let i = 0; i < a.length; i++) {
      const d = firstDifference(a[i], b[i], [...path, i], counter);
      if (d) return d;
    }
    return null;
  }
  if ((a && typeof a === 'object') || (b && typeof b === 'object')) {
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') {
      return { path, a, b, note: 'shape differs' };
    }
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    for (const k of keys) {
      const d = firstDifference(a[k], b[k], [...path, k], counter);
      if (d) return d;
    }
    return null;
  }
  counter.n++;
  return Object.is(a, b) ? null : { path, a, b };
}

function describe(d) {
  const [section, id, ...rest] = d.path;
  const where = rest.map(p => (typeof p === 'number' ? `time index ${p}` : `element ${p}`));
  const parts = [`${section}`];
  if (id !== undefined) parts.push(`variable ${id}`);
  parts.push(...where);
  const note = d.note ? ` (${d.note})` : '';
  return `${parts.join(', ')}: ${JSON.stringify(d.a)} vs ${JSON.stringify(d.b)}${note}`;
}

const [resultA, resultB] = [await runIn(rootA), await runIn(rootB)];
const counter = { n: 0 };
const sections = [
  ['timeAxis', resultA.timeAxis, resultB.timeAxis],
  ['timeSeries', resultA.timeSeries, resultB.timeSeries],
  ['finalState', resultA.finalState, resultB.finalState],
];

for (const [name, a, b] of sections) {
  const d = firstDifference(a ?? null, b ?? null, [name], counter);
  if (d) {
    console.log(`different at ${describe(d)}`);
    process.exit(1);
  }
}
console.log(`identical (${counter.n} values)`);
