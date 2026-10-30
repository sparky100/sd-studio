// A results baseline for the engine.
//
// The engine's numbers must not move. That is the guarantee a performance
// change has to keep: the same model, the same seed, the same numbers —
// bit for bit.
//
// This test runs every reference model, the synthetic stress model and the
// arrayed electricity supplier model, and
// compares a digest of the FULL result — every recorded time-series point,
// every final value — against a committed expectation. A digest, not the
// raw numbers, so the file stays small; but a digest of everything, so
// any change to any value fails the test.
//
// The expectation file is `tests/engine/fixtures/results-baseline.json`.
// It is regenerated ONLY deliberately, with:
//   node scripts/writeResultsBaseline.mjs
//
// The engine test suite (BM-1 … BM-10, the validator, the determinism
// rules) is the other half of the guarantee, and runs alongside this.
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildModel } from '../../src/engine/index.js';
import { referenceModels } from '../../src/data/referenceModels.js';
import { digestRun } from '../../src/engine/runDigest.js';
import { buildStressModel } from './stressModel.js';
import { loadSupplierModel, supplierConfig } from './supplierModel.js';
import { fixtureBaselineEntries } from './baselineFixtures.js';

const BASELINE = join(__dirname, 'fixtures', 'results-baseline.json');
const expected = JSON.parse(readFileSync(BASELINE, 'utf8'));

function configFor(model) {
  const ed = model.experimentDefaults || {};
  return {
    stopTime: ed.stopTime ?? 100,
    dt: ed.dt ?? 0.25,
    integrationMethod: ed.integrationMethod || 'rk4',
    warmupPeriod: ed.warmupPeriod ?? 0,
    seed: ed.seed ?? 12345,
    stochasticTerms: !!ed.stochasticTerms,
    outputVariables: ed.outputVariables || [],
    timeUnit: ed.timeUnit,
    startDate: ed.startDate,
  };
}

describe('the engine produces the same results it always did', () => {
  for (const model of referenceModels) {
    test(`${model.id}`, () => {
      const result = buildModel(model, configFor(model)).run();
      expect(digestRun(result)).toBe(expected[model.id]);
    });
  }

  test('the synthetic stress model', () => {
    // The benchmark register's stress model runs 40,000 steps (about 47
    // seconds) to measure throughput. The baseline needs the same
    // STRUCTURE in a test's time budget, so it runs a shorter horizon —
    // 2,000 steps, which is still 1.6 million equation evaluations.
    const model = buildStressModel({ stopTime: 200 });
    const result = buildModel(model, configFor(model)).run();
    expect(digestRun(result)).toBe(expected['__stress__']);
  }, 60_000);

  test('the arrayed electricity supplier model', () => {
    // The reference models' only arrayed one is small. This one has 89
    // subscripted variables over four segments, so it covers the per-element
    // scope path at a realistic size.
    const model = loadSupplierModel();
    const result = buildModel(model, supplierConfig(model)).run();
    expect(digestRun(result)).toBe(expected['__supplier_v3__']);
  }, 60_000);

  // Every runnable tests/fixtures/*.json model, plus the other integration
  // method for three of them, and a seeded stochastic model
  // (fx-stochastic-noise-stock), which covers the random-draw path.
  for (const { key, model, config } of fixtureBaselineEntries(configFor)) {
    test(key, () => {
      const result = buildModel(model, config).run();
      expect(digestRun(result)).toBe(expected[key]);
    });
  }
});
