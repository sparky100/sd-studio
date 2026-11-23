import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildModel } from '../../src/engine/index.js';
import { flattenSubscriptedModel, unflattenSubscriptedResult } from '../../src/engine/subscriptFlatten.js';
import { checkModelTests } from '../../src/engine/modelTests.js';

const model = JSON.parse(readFileSync(new URL('../../models/uk-electricity-supplier/uk_electricity_supplier_essence.json', import.meta.url), 'utf8'));

// The essence model's experimentDefaults carries
// stopWhen: { Failed >= 0.99 }. A supplier that has failed is not simulated
// for the rest of the horizon: the run ends, and the last recorded state is
// the failure. Without the rule the same scenario runs on for years with
// 1e-92 accounts and a meaningless margin per account.
function run({ scenario = null, config = {} } = {}) {
  const m = structuredClone(model);
  if (scenario) {
    const sc = m.scenarios.find(s => s.name.startsWith(scenario));
    for (const [id, value] of Object.entries(sc.overrides)) {
      const c = m.constants.find(v => v.id === id);
      if (c) c.value = value;
    }
  }
  const flat = flattenSubscriptedModel(m);
  return unflattenSubscriptedResult(buildModel(flat.model, config).run(), flat);
}

const customersAt = (series, i) => (series[i] && typeof series[i] === 'object'
  ? Object.values(series[i]).reduce((a, b) => a + b, 0)
  : series[i]);

describe('UK electricity supplier (essence): the run stops when the supplier fails', () => {
  it('the baseline trades to the horizon and never fails', () => {
    const r = run();
    expect(r.meta.stopped).toBeNull();
    expect(r.timeAxis.at(-1)).toBe(5);
    expect(Math.max(...r.timeSeries.s_Failed)).toBe(0);
    const tests = checkModelTests(model, r);
    expect(tests.filter(t => !t.evaluated || !t.passed)).toEqual([]);
  });

  it('the under-hedged price shock stops at the failure, not at stopTime', () => {
    const r = run({ scenario: '2.' });
    expect(r.meta.stopped).toBeTruthy();
    expect(r.meta.stopped.variable).toBe('Failed');
    expect(r.meta.stopped.time).toBeGreaterThan(1.0);
    expect(r.meta.stopped.time).toBeLessThan(1.3);
    expect(r.timeAxis.at(-1)).toBe(r.meta.stopped.time);
    expect(r.timeSeries.s_Failed.at(-1)).toBeGreaterThanOrEqual(0.99);
    // The failure is in the last quarter of 2027; nothing after it is simulated.
    expect(r.timeAxis.at(-1)).toBeLessThan(2);
  });

  it('without the rule the same run carries on with an empty supplier base', () => {
    // What the rule prevents: years of post-failure arithmetic (1e-92
    // accounts, absurd per-account ratios) presented as results.
    const r = run({ scenario: '2.', config: { stopWhen: null } });
    expect(r.meta.stopped).toBeNull();
    expect(r.timeAxis.at(-1)).toBe(5);
    expect(customersAt(r.timeSeries.s_Customers, r.timeAxis.length - 1)).toBeLessThan(1e-10);
  });
});
