// Phase 5d: compiled equations must compute exactly what the tree-walking
// evaluator computes — the same bits, the same errors. Three checks:
// every function and operator on hand-picked inputs, a seeded fuzzer over
// random expressions, and whole runs of every model both ways.
import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseEquation, evaluateEquation, evaluateCompiled, FUNCTION_CATALOG } from '../../src/engine/equations.js';
import { buildModel } from '../../src/engine/index.js';
import { digestRun } from '../../src/engine/runDigest.js';
import { referenceModels } from '../../src/data/referenceModels.js';
import { loadSupplierModel, supplierConfig } from './supplierModel.js';

// Run a thunk and describe its outcome so two outcomes can be compared:
// a value (compared with Object.is, so NaN and -0 count) or an error message.
function outcome(fn) {
  try {
    const v = fn();
    return { v };
  } catch (e) {
    return { error: `${e.constructor.name}: ${e.message}` };
  }
}

// Every name the expressions below use, so the parser accepts them; some
// are deliberately missing from the scope.
const NAMES = new Set(['x', 'y', 'z', 'big', 'tiny', 'nan', 'missing', 'pop', 'grid', 'curve', 'nosuch']);
const parse = src => parseEquation(src, NAMES);

function expectSame(src, scope, rng = null, resolvers = null) {
  const parsed = parse(src);
  expect(parsed.ok, `${src}: ${parsed.error}`).toBe(true);
  const tree = outcome(() => evaluateEquation(parsed.ast, { ...scope }, rng, resolvers));
  const compiled = outcome(() => evaluateCompiled(parsed.ast, { ...scope }, rng, resolvers));
  if ('v' in tree && 'v' in compiled && typeof tree.v === 'number') {
    expect(Object.is(tree.v, compiled.v), `${src}: ${tree.v} vs ${compiled.v}`).toBe(true);
  } else {
    expect(compiled, src).toEqual(tree);
  }
}

const tables = { curve: { name: 'curve', xyData: [[0, 0], [5, 2], [10, 1]] } };
const arrays = { pop: { a: 1, b: 2, c: 3 }, grid: { 'a|x': 1, 'a|y': 2, 'b|x': 3, 'b|y': 4 } };
const baseScope = {
  TIME: 3.5, x: 2, y: -1.5, z: 0, big: 1e308, tiny: 5e-324, nan: NaN,
  __tableFunctions: tables, __arrays: arrays,
  __subscriptRanges: { Reg: { id: 'Reg', name: 'Reg', elements: ['a', 'b'] }, Dir: { id: 'Dir', name: 'Dir', elements: ['x', 'y'] } },
  __subscriptsByName: { pop: ['Seg'], grid: ['Reg', 'Dir'] },
};

describe('every function and operator, hand-picked inputs', () => {
  const exprs = [
    'x + y', 'x - y', 'x * y', 'x / y', 'x / z', 'x ^ y', 'y ^ 0.5', '-x', 'NOT x', 'NOT z',
    'x < y', 'x > y', 'x <= x', 'x >= y', 'x = 2', 'x <> 2', 'x AND z', 'x OR z', 'nan = nan',
    'IF_THEN_ELSE(z = 0, 0, x / z)', 'IF_THEN_ELSE(x, y, missing)', 'IF_THEN_ELSE(nan, 1, 2)',
    'MAX(x, y)', 'MIN(x, nan)', 'ABS(y)', 'STEP(5, 3)', 'STEP(5, 4)', 'RAMP(2, 1)', 'RAMP(2, 1, 4)', 'RAMP(2, 1, 2)', 'PULSE(1, 3, 1)', 'PULSE_TRAIN(1, 0, 1, 2)',
    'SQRT(y)', 'EXP(x)', 'LN(z)', 'LOG(x)', 'SIN(x)', 'COS(x)', 'TAN(x)', 'MODULO(-7, 3)', 'MODULO(x, z)',
    'ROUND(2.5)', 'ROUND(-2.5)', 'INTEGER(y)', 'XIDZ(x, z, 9)', 'ZIDZ(x, z)', 'ZIDZ(x, y)',
    'LOOKUP(curve, TIME)', 'LOOKUP(curve, 20)', 'LOOKUP(nosuch, 1)', 'LOOKUP(x + 1, 2)',
    'pop[b]', 'grid[b, x]', 'pop[q]', 'x[a]', 'SUM(pop)', 'MEAN(pop)', 'VMAX(pop)', 'VMIN(pop)', 'SUM(x)',
    'missing + 1', 'big * 10', 'tiny / 2', '0 * -1', '-(0)',
    'NORMAL(10, 2)', 'UNIFORM(0, 1)', 'UNIFORM(1, 0)', 'TRIANGULAR(0, 1, 2)', 'EXPONENTIAL(2)', 'POISSON(3)', 'LOGNORMAL(0, 1)',
    'DELAY1(x, 2)', 'SMOOTH(x, 3)', 'INITIAL(x * 2)', 'TREND(x, 2, 0)',
  ];
  for (const src of exprs) {
    test(src, () => {
      expectSame(src, baseScope);
      // With a seeded random number generator (inline draws).
      let seed = 7;
      const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      let seed2 = 7;
      const rng2 = () => { seed2 = (seed2 * 16807) % 2147483647; return seed2 / 2147483647; };
      const parsed = parse(src);
      const a = outcome(() => evaluateEquation(parsed.ast, { ...baseScope }, rng));
      const b = outcome(() => evaluateCompiled(parsed.ast, { ...baseScope }, rng2));
      expect(b).toEqual(a);
      // With resolvers, recording every call they receive.
      const record = log => ({
        resolveDelay: (fn, args, i) => { log.push(['delay', fn, args, i]); return 1.25; },
        resolveInitial: (get, i) => { log.push(['initial', get(), i]); return 2.5; },
        sampleDraw: (fn, args, i) => { log.push(['draw', fn, args, i]); return 0.75; },
        resolveStateful: (fn, args, i) => { log.push(['stateful', fn, args, i]); return 3.5; },
      });
      const la = []; const lb = [];
      const ra = outcome(() => evaluateEquation(parsed.ast, { ...baseScope }, rng, record(la)));
      const rb = outcome(() => evaluateCompiled(parsed.ast, { ...baseScope }, rng2, record(lb)));
      expect(rb).toEqual(ra);
      expect(lb).toEqual(la);
    });
  }
});

describe('seeded fuzzer: random expressions', () => {
  // A small PRNG so the fuzz is the same every run.
  let s = 20261030;
  const rand = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const pick = list => list[Math.floor(rand() * list.length)];
  const vars = ['x', 'y', 'z', 'TIME', 'nan', 'big'];
  const ops = ['+', '-', '*', '/', '^', '<', '>', '<=', '>=', '=', '<>', 'AND', 'OR'];
  const fns = FUNCTION_CATALOG
    .filter(f => !['SUM', 'MEAN', 'VMAX', 'VMIN', 'LOOKUP'].includes(f.name))
    .map(f => ({ name: f.name, arity: Math.max(1, (f.signature || f.syntax || '').split(',').length) }));
  function gen(depth) {
    const r = rand();
    if (depth <= 0 || r < 0.25) return rand() < 0.5 ? pick(vars) : String(pick([0, 1, 2, -3, 0.5, 1e-9, 100]));
    if (r < 0.55) return `(${gen(depth - 1)} ${pick(ops)} ${gen(depth - 1)})`;
    if (r < 0.62) return `-${gen(depth - 1)}`;
    if (r < 0.66) return `NOT ${gen(depth - 1)}`;
    if (r < 0.72) return `IF_THEN_ELSE(${gen(depth - 1)}, ${gen(depth - 1)}, ${gen(depth - 1)})`;
    if (r < 0.75) return `LOOKUP(curve, ${gen(depth - 1)})`;
    const f = pick(fns);
    return `${f.name}(${Array.from({ length: f.arity }, () => gen(depth - 1)).join(', ')})`;
  }
  test('5,000 random expressions give the same bits or the same error', () => {
    let parsedCount = 0;
    for (let i = 0; i < 5000; i++) {
      const src = gen(4);
      const parsed = parse(src);
      if (!parsed.ok) continue;
      parsedCount++;
      const scope = { ...baseScope, x: pick([2, -1, 0, 3.7]), y: pick([-1.5, 0, 8]), z: pick([0, 1e-12]) };
      expectSame(src, scope);
    }
    expect(parsedCount).toBeGreaterThan(4000);
  });
});

// Whole runs, every recorded value, both ways. savePer = dt records every
// step, so every value the engine computes at every step is compared.
function runBoth(model, config) {
  const tree = digestRun(buildModel(model, { ...config, compiledEquations: false }).run());
  const compiled = digestRun(buildModel(model, { ...config, compiledEquations: true }).run());
  return { tree, compiled };
}

function configFor(model) {
  const ed = model.experimentDefaults || {};
  return {
    stopTime: ed.stopTime ?? 100, dt: ed.dt ?? 0.25, integrationMethod: ed.integrationMethod || 'rk4',
    warmupPeriod: ed.warmupPeriod ?? 0, seed: ed.seed ?? 12345, stochasticTerms: !!ed.stochasticTerms,
    outputVariables: ed.outputVariables || [], timeUnit: ed.timeUnit, startDate: ed.startDate,
  };
}

describe('whole runs: compiled and tree-walking give identical results', () => {
  for (const model of referenceModels) {
    for (const method of ['rk4', 'euler']) {
      test(`${model.id} (${method})`, () => {
        const { tree, compiled } = runBoth(model, { ...configFor(model), integrationMethod: method });
        expect(compiled).toBe(tree);
      });
    }
  }

  const fixturesDir = join(__dirname, '..', 'fixtures');
  for (const file of readdirSync(fixturesDir).filter(f => f.endsWith('.json'))) {
    const model = JSON.parse(readFileSync(join(fixturesDir, file), 'utf8'));
    if (buildModel(model, configFor(model)).errors().length > 0) continue; // layout-only fixtures
    test(`fixture ${file}`, () => {
      const { tree, compiled } = runBoth(model, configFor(model));
      expect(compiled).toBe(tree);
    });
  }

  test('the arrayed electricity supplier model, every step recorded', () => {
    const model = loadSupplierModel();
    const config = { ...supplierConfig(model), savePer: undefined };
    const { tree, compiled } = runBoth(model, config);
    expect(compiled).toBe(tree);
  }, 60_000);

  test('stochastic terms with a fixed seed', () => {
    const model = {
      stocks: [{ id: 's', name: 'S', initialEquation: '10', nonNegative: false }],
      flows: [{ id: 'f', name: 'Noise', equation: 'NORMAL(0, 1) + UNIFORM(-1, 1) * S / 100', sourceStockId: null, destStockId: 's', biflow: true }],
      auxiliaries: [], constants: [], tableFunctions: [],
    };
    const { tree, compiled } = runBoth(model, { stopTime: 50, dt: 0.25, integrationMethod: 'rk4', seed: 99, stochasticTerms: true });
    expect(compiled).toBe(tree);
  });
});
