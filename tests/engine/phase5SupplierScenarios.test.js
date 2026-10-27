// Phase 5: independently defined behavioural checks for saved supplier
// scenarios. Not a proof of external economic validity or model calibration.
// Runs the *same* immutable pinned model used by the baseline test.
import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildModel } from '../../src/engine/index.js';
import { applyOverrides } from '../../src/engine/applyOverrides.js';

const fixture = fileURLToPath(new URL('./fixtures/uk-electricity-supplier-gap3.json', import.meta.url));
const load = () => JSON.parse(readFileSync(fixture, 'utf8'));
const output = (result, id) => {
  const trace = result.timeSeries[id];
  expect(trace?.length, `output missing: ${id}`).toBe(result.timeAxis.length);
  expect(trace.every(Number.isFinite), `invalid output: ${id}`).toBe(true);
  return trace;
};
const minimum = trace => Math.min(...trace);
const maximum = trace => Math.max(...trace);
const firstFailure = result => output(result, 'a_supplier_failed').some(value => value > 0.5);
const runScenario = (model, scenario) => {
  const { model: variant, skipped } = applyOverrides(model, scenario?.overrides);
  expect(skipped, `stale override in ${scenario?.name || 'baseline'}`).toEqual([]);
  expect(buildModel(variant).validate().errors).toEqual([]);
  return buildModel(variant).run();
};

describe('Phase 5: supplier scenario behaviour versus pinned baseline', () => {
  test('wholesale shock raises collateral; reduced hedge cover and loss of credit worsen survival', () => {
    const model = load();
    const find = prefix => {
      const match = model.scenarios.find(s => s.name.startsWith(prefix));
      expect(match, `missing saved scenario: ${prefix}`).toBeDefined();
      return match;
    };
    const baseline = runScenario(model);
    const shock = runScenario(model, find('1. Price shock'));
    const underhedged = runScenario(model, find('2. Price shock, under-hedged'));
    const unfinanced = runScenario(model, find('11. Price shock, no borrowing'));

    // Directional, externally specified tests: these do not derive their
    // expected results from embedded model tests or stored result digests.
    const collateral = result => maximum(output(result, 's_Collateral_posted'));
    const cash = result => minimum(output(result, 'a_free_cash'));
    const customers = result => output(result, 'a_total_customers').at(-1);
    const borrowing = result => maximum(output(result, 's_Borrowing'));
    const margin = result => minimum(output(result, 'a_capital_ratio'));

    expect(firstFailure(baseline)).toBe(false);
    expect(firstFailure(shock)).toBe(false);
    expect(collateral(shock)).toBeGreaterThan(collateral(baseline));
    expect(cash(shock)).toBeLessThan(cash(baseline));
    expect(borrowing(shock)).toBeGreaterThan(0);

    expect(firstFailure(underhedged)).toBe(true);
    expect(customers(underhedged)).toBeLessThan(customers(shock));
    expect(margin(underhedged)).toBeLessThan(margin(shock));

    expect(firstFailure(unfinanced)).toBe(true);
    expect(borrowing(unfinanced)).toBeCloseTo(0, 6);
    expect(cash(unfinanced)).toBeLessThan(0);

    // The model must not have mutated while applying scenario overrides.
    expect(model.constants.find(c => c.id === 'c_price_shock_size').value).toBe(0);
    expect(model.constants.find(c => c.id === 'c_facility_per_account').value).toBe(80);
  }, 240_000);
});
