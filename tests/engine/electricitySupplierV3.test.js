import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildModel } from '../../src/engine/index.js';
import { flattenSubscriptedModel, unflattenSubscriptedResult } from '../../src/engine/subscriptFlatten.js';
import { checkModelTests } from '../../src/engine/modelTests.js';

const model = JSON.parse(readFileSync(new URL('../../models/uk-electricity-supplier/uk_electricity_supplier_v3.json', import.meta.url), 'utf8'));
const flat = flattenSubscriptedModel(model);
let result;
beforeAll(() => {
  result = unflattenSubscriptedResult(buildModel(flat.model, { dt: 1 / 104 }).run(), flat);
}, 30000);

describe('corrected electricity supplier model', () => {
  it('retains the original independent checks without changing their expectations', () => {
    const tests = checkModelTests(model, result);
    expect(tests).toHaveLength(32);
    expect(tests.filter(t => !t.evaluated || !t.passed)).toEqual([]);
  });

  it('holds each fixing between calendar events and captures once on a key change', () => {
    const series = result.timeSeries;
    for (const [keyId, sampleId, inputId] of [
      ['a_window_closes', 'a_locked_annual_index', 'a_window_annual'],
      ['a_window_closes', 'a_locked_quarter_index', 'a_window_quarter'],
      ['a_quarter_starts', 'a_cap_annual_index', 'a_locked_annual_index'],
      ['a_quarter_starts', 'a_cap_quarter_index', 'a_locked_quarter_index'],
    ]) {
      let captures = 0;
      for (let i = 1; i < result.timeAxis.length; i++) {
        if (series[keyId][i] === series[keyId][i - 1]) {
          expect(series[sampleId][i]).toBe(series[sampleId][i - 1]);
        } else {
          captures++;
          expect(series[sampleId][i]).toBe(series[inputId][i]);
        }
      }
      expect(captures).toBe(20);
    }
    expect(series.a_cap_annual_index[0]).toBe(model.constants.find(v => v.name === 'oct_2026_cap_wholesale').value);
  });

  it('allows management to perceive operating losses in the under-hedged shock', () => {
    const shock = structuredClone(model);
    shock.constants.find(v => v.name === 'price_shock_size').value = 1.5;
    shock.constants.find(v => v.name === 'hedge_ratio_target').value = { Default: 0.5, Fixed: 0.5, Prepay: 0.5, SmartToU: 0.5 };
    const scenario = flattenSubscriptedModel(shock);
    const run = buildModel(scenario.model, { dt: 1 / 104 }).run();
    expect(Math.min(...run.timeSeries.s_Perceived_margin)).toBeLessThan(-1);
    expect(run.warnings.some(w => w.includes('Perceived_margin'))).toBe(false);
  }, 30000);
});
