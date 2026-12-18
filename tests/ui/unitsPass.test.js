import { describe, test, expect } from 'vitest';
import { findMissingUnits, applyUnitsPatch, buildUnitsPatchPrompt } from '../../src/ui/ai-designer/unitsPass.js';

const model = {
  stocks: [{ id: 's1', name: 'homes', units: '', initialEquation: '100' }],
  flows: [{ id: 'f1', name: 'installs', units: ' ', equation: 'homes / 5', sourceStockId: null, destStockId: 's1' }],
  auxiliaries: [{ id: 'a1', name: 'share', units: 'fraction', equation: '0.5' }],
  constants: [{ id: 'c1', name: 'delay', value: 5 }],
  experimentDefaults: { timeUnit: 'years' },
};

describe('unitsPass', () => {
  test('finds blank and missing units on every kind', () => {
    expect(findMissingUnits(model).map(m => `${m.kind}:${m.name}`)).toEqual(['stock:homes', 'flow:installs', 'constant:delay']);
  });

  test('applies only blank units, one guess line, and never changes a set unit', () => {
    const r = applyUnitsPatch(model, { units: [
      { name: 'homes', units: 'homes' }, { name: 'installs', units: 'homes/year' },
      { name: 'share', units: 'percent' }, { name: 'nope', units: 'x' },
    ] });
    expect(r.model.stocks[0].units).toBe('homes');
    expect(r.model.flows[0].units).toBe('homes/year');
    expect(r.model.auxiliaries[0].units).toBe('fraction');
    expect(r.blocked.map(b => b.name).sort()).toEqual(['nope', 'share']);
    expect(r.guesses).toHaveLength(1);
    expect(r.guesses[0]).toContain('homes: homes');
    expect(r.guesses[0]).toContain('installs: homes/year');
  });

  test('cannot touch equations or structure, and `only` limits the elements', () => {
    const r = applyUnitsPatch(model, { units: [{ name: 'homes', units: 'homes', initialEquation: '5' }, { name: 'delay', units: 'years' }] }, { only: new Set(['c1']) });
    expect(r.model.stocks[0].units).toBe('');
    expect(r.model.stocks[0].initialEquation).toBe('100');
    expect(r.model.constants[0].units).toBe('years');
  });

  test('the prompt lists only what is missing, with the time unit', () => {
    const p = buildUnitsPatchPrompt(model);
    expect(p).toContain('UNITS MISSING (3)');
    expect(p).toContain('UNITS ALREADY SET');
    expect(p).toContain('share (auxiliary): fraction');
    expect(p).toContain('homes/years');
  });
});
