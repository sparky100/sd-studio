import { describe, expect, test } from 'vitest';
import { parseEquation, evaluateEquation } from '../../src/engine/equations.js';
import { inferPolarity, modelPolarityContext } from '../../src/engine/polarityInference.js';
import { detectLoops, clearLoopCache } from '../../src/engine/loops.js';
import { refreshArrowPolarities } from '../../src/ui/shared/equationCausalLinks.js';

// Small, self-contained reproduction of the backup equations in the GB model.
// No initial values, units, descriptions or sampled trajectory prove a sign.
const backup = () => ({
  stocks: ['backup_original', 'backup_extended', 'contracted_capacity_revenue'].map(name => ({ id: name, name, nonNegative: true })),
  constants: Object.entries({ backup_lifetime: 20, backup_extension_life: 10, backup_retention_switch: 1,
    backup_return_scale: 100, economic_exit_rate: 0.1, backup_avoidable_cost: 50,
    capacity_floor: 0.01, backup_availability: 0.9, capacity_contract_fraction: 0.8,
    capacity_price_cap: 100, backup_decision_time: 2 }).map(([name, value]) => ({ id: name, name, value })),
  auxiliaries: Object.entries({
    backup_capacity: 'backup_original + backup_extended',
    prospective_backup_contribution: 'SIN(TIME)', backup_refurbishment_requirement: '10',
    backup_cash_contribution: 'SIN(TIME)', forecast_capacity_shortfall: 'MAX(0, 100 - backup_capacity)',
    auction_capacity_price: 'MIN(capacity_price_cap, MAX(0, forecast_capacity_shortfall))',
    backup_retention_response: 'backup_retention_switch * MIN(1, MAX(0, prospective_backup_contribution - backup_refurbishment_requirement) / backup_return_scale)',
    economic_exit_fraction: 'economic_exit_rate * MIN(1, MAX(0, -XIDZ(backup_cash_contribution, MAX(capacity_floor, backup_capacity), 0)) / backup_avoidable_cost)',
  }).map(([name, equation]) => ({ id: name, name, equation })),
  flows: Object.entries({
    backup_retirement: 'backup_original / backup_lifetime * (1 - backup_retention_response) + backup_original * economic_exit_fraction',
    backup_life_extension: 'backup_original / backup_lifetime * backup_retention_response',
    extended_backup_retirement: 'backup_extended / backup_extension_life + backup_extended * economic_exit_fraction',
    capacity_revenue_renewal: 'MAX(0, backup_capacity * backup_availability * capacity_contract_fraction - XIDZ(contracted_capacity_revenue, MAX(1, auction_capacity_price), 0)) * auction_capacity_price / backup_decision_time',
    capacity_revenue_loss: 'contracted_capacity_revenue * XIDZ(backup_retirement + extended_backup_retirement, MAX(capacity_floor, backup_capacity), 0)',
  }).map(([name, equation]) => ({ id: name, name, equation })),
  causalLinks: [],
});
const parse = equation => {
  const parsed = parseEquation(equation, new Set(equation.match(/[A-Za-z_][A-Za-z0-9_]*/g)));
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.ast;
};
const sign = (equation, source = 'x', model = {}) => inferPolarity(parse(equation), source, modelPolarityContext(model));

describe('polarity value domains', () => {
  test.each([
    ['backup_original', 'backup_retirement', '+'],
    ['backup_original', 'backup_life_extension', '+'],
    ['backup_extended', 'extended_backup_retirement', '+'],
    ['contracted_capacity_revenue', 'capacity_revenue_renewal', '-'],
    ['contracted_capacity_revenue', 'capacity_revenue_loss', '+'],
    ['backup_retirement', 'capacity_revenue_loss', '+'],
    ['extended_backup_retirement', 'capacity_revenue_loss', '+'],
  ])('GB backup: %s → %s is %s', (source, target, expected) => {
    const m = backup(), v = m.flows.find(v => v.name === target);
    expect(sign(v.equation, source, m)).toBe(expected);
  });

  test('retention above one is not silently assumed to be a fraction', () => {
    const m = backup();
    m.constants.find(c => c.name === 'backup_retention_switch').value = 2;
    expect(sign(m.flows[0].equation, 'backup_original', m)).toBe('unknown');
  });

  test('same-direction repeated products work only with proved factor domains', () => {
    const m = { stocks: [{ name: 'x', nonNegative: true }] };
    expect(sign('x * x', 'x', m)).toBe('+');
    expect(sign('x * x')).toBe('unknown');
    expect(sign('x - 2 * x')).toBe('unknown');
    expect(sign('0 * x')).toBe('unknown');
    expect(sign('x + 0 * x')).toBe('+');
    expect(sign('EXP(-x)')).toBe('-');
  });

  test('array constants use all elements; explicit indices use their own values', () => {
    const m = { constants: [{ name: 'hours', value: { Low: 10, High: 20, Stress: 0 } }] };
    expect(sign('x * hours', 'x', m)).toBe('+');
    m.constants[0].value.High = -5;
    expect(sign('x * hours', 'x', m)).toBe('unknown');
    expect(sign('x * hours[Low]', 'x', m)).toBe('+');
    expect(sign('x * hours[High]', 'x', m)).toBe('-');
    expect(sign('x * hours[Stress]', 'x', m)).toBe('unknown');
    expect(sign('x * MIN(hours[Low], 15)', 'x', m)).toBe('+');
  });

  test.each(['SUM', 'MEAN', 'VMIN', 'VMAX'])('%s preserves input direction', fn => {
    expect(sign(`${fn}(x)`)).toBe('+');
  });

  test('XIDZ/ZIDZ distinguish numerator effects from the discontinuity at zero', () => {
    const m = { stocks: [{ name: 'y', nonNegative: true }], constants: [{ name: 'negative', value: -2 }] };
    expect(sign('XIDZ(x, MAX(1, y), 0)', 'x', m)).toBe('+');
    expect(sign('XIDZ(x, y, 0)', 'x', m)).toBe('+');
    expect(sign('XIDZ(10, MAX(1, x), 0)')).toBe('-');
    expect(sign('XIDZ(10, MAX(0, x), 0)')).toBe('unknown');
    expect(sign('XIDZ(10, x, 0)')).toBe('unknown');
    expect(sign('XIDZ(x, y, -x)', 'x', m)).toBe('unknown');
    expect(sign('XIDZ(x, 2, -x)')).toBe('+');
    expect(sign('XIDZ(x, negative, 0)', 'x', m)).toBe('-');
    expect(sign('ZIDZ(x, MAX(1, y))', 'x', m)).toBe('+');
    expect(sign('ZIDZ(10, MAX(0, x))')).toBe('unknown');
    expect(sign('XIDZ(x, 0, 0)')).toBe('unknown');
  });

  test('overrides and cycles cannot manufacture a factor sign', () => {
    const m = { auxiliaries: [{ name: 'factor', equation: 'MAX(0, x)', exceptEquations: { High: '-1' } }] };
    expect(sign('x * factor', 'x', m)).toBe('unknown');
    m.auxiliaries[0].exceptEquations.High = 'bad(';
    expect(sign('x * factor', 'x', m)).toBe('unknown');
    expect(sign('x * a', 'x', { auxiliaries: [{ name: 'a', equation: 'b' }, { name: 'b', equation: 'a' }] })).toBe('unknown');
    expect(sign('x * y', 'x', { stocks: [{ name: 'y', initialEquation: '10' }] })).toBe('unknown');
  });

  test('proved repeated-expression directions agree with independent numeric evaluation', () => {
    const m = { stocks: [{ name: 'x', nonNegative: true }] };
    for (const equation of ['x * x', 'x / 20 * (1 - MIN(1, MAX(0, y))) + x * MAX(0, y)',
      'MAX(0, 100 - XIDZ(x, MAX(1, y), 0))', 'EXP(-x)']) {
      const ast = parse(equation), inferred = sign(equation, 'x', m);
      expect(['+', '-']).toContain(inferred);
      for (const y of [-2, 0, 0.5, 1, 100]) for (const x of [0, 0.1, 1, 10, 1000]) {
        const delta = evaluateEquation(ast, { x: x + 0.01, y }) - evaluateEquation(ast, { x, y });
        expect(inferred === '+' ? delta >= -1e-12 : delta <= 1e-12).toBe(true);
      }
    }
  });

  test('loop cache includes parameter magnitudes, array elements and overrides', () => {
    clearLoopCache();
    const m = { stocks: [{ id: 's', name: 'x', nonNegative: true }],
      constants: [{ name: 'fraction', value: 0.5 }], auxiliaries: [],
      flows: [{ id: 'f', name: 'out', sourceStockId: 's', equation: 'x * (1 - fraction)' }] };
    expect(detectLoops(m).balancing).toHaveLength(1);
    expect(detectLoops({ ...m, constants: [{ name: 'fraction', value: 2 }] }).reinforcing).toHaveLength(1);
    m.constants = [{ name: 'fraction', value: { Low: 0.5, High: 0.8 } }];
    expect(detectLoops(m).balancing[0].polarityUncertain).toBe(false);
    expect(detectLoops({ ...m, constants: [{ name: 'fraction', value: { Low: 0.5, High: 2 } }] }).balancing[0].polarityUncertain).toBe(true);
    const withFactor = { ...m, auxiliaries: [{ name: 'factor', equation: '1' }], flows: [{ ...m.flows[0], equation: 'x * factor' }] };
    expect(detectLoops(withFactor).balancing[0].polarityUncertain).toBe(false);
    expect(detectLoops({ ...withFactor, auxiliaries: [{ name: 'factor', equation: '1', exceptEquations: { High: '-1' } }] }).balancing[0].polarityUncertain).toBe(true);
  });

  test('refresh improves inferred arrows and preserves manual assertions', () => {
    const m = backup();
    m.causalLinks = ['equation', 'manual'].map((polaritySource, i) => ({ id: String(i), fromId: 'backup_original', toId: 'backup_retirement', polarity: 'unknown', polaritySource }));
    const refreshed = refreshArrowPolarities(m);
    expect(refreshed[0].polarity).toBe('+');
    expect(refreshed[1]).toBe(m.causalLinks[1]);
  });
});
