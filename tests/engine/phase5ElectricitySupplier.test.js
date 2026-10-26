// Optional Phase 5 integration suite for the user's *actual* synthetic GB
// electricity supplier model. Its pinned JSON is deliberately NOT embedded
// in source code: add the exact reviewed fixture as described in the Phase 5
// evaluation protocol. No fixture => explicit skipped suite, never a pass.
import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildModel } from '../../src/engine/index.js';
import { checkModelTests, testSummary } from '../../src/engine/modelTests.js';

const fixture = fileURLToPath(new URL('./fixtures/uk-electricity-supplier-gap3.json', import.meta.url));
const installed = existsSync(fixture);
const readSupplier = () => JSON.parse(readFileSync(fixture, 'utf8'));

describe.skipIf(!installed)('Phase 5: pinned UK electricity supplier reference', () => {
  test('structural, audit and provenance inventory', () => {
    const model = readSupplier();
    for (const [key, count] of Object.entries({
      stocks: 19, flows: 45, auxiliaries: 138, constants: 182,
      scenarios: 12, tests: 32, outputGroups: 8, subscriptRanges: 1,
    })) expect(model[key]?.length, key).toBe(count);
    expect(model.causalLinks.length).toBeGreaterThanOrEqual(600);
    expect(model.evidence.length).toBeGreaterThan(0);
    expect(model.assumptions.length).toBeGreaterThan(0);
    expect(model.backingLinks.length).toBeGreaterThan(1000);
    expect(model.experimentDefaults).toMatchObject({
      startTime: 0, stopTime: 5, dt: 1 / 52, integrationMethod: 'euler',
    });
    const unique = list => new Set(list.map(item => item.id)).size === list.length;
    for (const key of ['stocks', 'flows', 'auxiliaries', 'constants', 'causalLinks', 'tests'])
      expect(unique(model[key]), `duplicate IDs in ${key}`).toBe(true);
    const ids = new Set([...model.stocks, ...model.flows, ...model.auxiliaries, ...model.constants].map(v => v.id));
    for (const flow of model.flows) {
      if (flow.sourceStockId) expect(ids.has(flow.sourceStockId), flow.name).toBe(true);
      if (flow.destStockId) expect(ids.has(flow.destStockId), flow.name).toBe(true);
    }
  });

  test('the stored baseline validates, runs and passes its 32 internal tests', () => {
    const model = readSupplier();
    const runner = buildModel(model);
    expect(runner.validate().errors).toEqual([]);
    const result = runner.run();
    expect(result.timeAxis.length).toBeGreaterThan(200);
    const summary = testSummary(checkModelTests(model, result));
    expect(summary).toEqual({ passed: 32, failed: 0, unevaluated: 0, total: 32 });
    const output = id => result.timeSeries[id];
    const customers = output('a_total_customers');
    const freeCash = output('a_free_cash');
    const credit = output('a_total_credit_balances');
    const supplierFailed = output('a_supplier_failed');
    for (const trace of [customers, freeCash, credit, supplierFailed]) {
      expect(trace?.length).toBe(result.timeAxis.length);
      expect(trace.every(Number.isFinite)).toBe(true);
    }
    expect(customers[0]).toBeCloseTo(250000, 5);
    expect(credit.every(value => value >= -1e-6)).toBe(true);
    expect(supplierFailed.every(value => value === 0)).toBe(true);
  }, 120_000);
});
