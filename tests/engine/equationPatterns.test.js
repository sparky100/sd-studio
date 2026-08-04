import { describe, test, expect } from 'vitest';
import {
  EQUATION_PATTERNS,
  suggestPatternsForVariable,
  autoFillSlots,
  instantiatePattern,
  formatReferenceForEquation,
  candidatesForSlot,
} from '../../src/engine/equationPatterns.js';

function model(overrides = {}) {
  return {
    stocks: [],
    flows: [],
    auxiliaries: [],
    constants: [],
    tableFunctions: [],
    subscriptRanges: [],
    ...overrides,
  };
}

describe('EQUATION_PATTERNS', () => {
  test('every pattern has required fields', () => {
    for (const p of EQUATION_PATTERNS) {
      expect(p.id).toBeTruthy();
      expect(p.label).toBeTruthy();
      expect(p.description).toBeTruthy();
      expect(p.appliesTo).toBeInstanceOf(Array);
      expect(p.appliesTo.length).toBeGreaterThan(0);
      expect(p.template).toContain('{');
      expect(p.slots).toBeInstanceOf(Array);
      expect(p.slots.length).toBeGreaterThan(0);
      for (const slot of p.slots) {
        expect(slot.key).toBeTruthy();
        expect(slot.label).toBeTruthy();
        expect(slot.kinds).toBeInstanceOf(Array);
      }
    }
  });

  test('every slot key in template is declared', () => {
    for (const p of EQUATION_PATTERNS) {
      const keys = new Set(p.slots.map(s => s.key));
      const matches = p.template.match(/\{(\w+)\}/g) || [];
      for (const m of matches) {
        const key = m.slice(1, -1);
        expect(keys.has(key)).toBe(true);
      }
    }
  });
});

describe('formatReferenceForEquation', () => {
  test('bare name for scalar references', () => {
    const m = model({
      stocks: [{ id: 's1', name: 'Population' }],
      constants: [{ id: 'c1', name: 'birth_rate' }],
    });
    expect(formatReferenceForEquation(m, 's1', 'birth_rate')).toBe('birth_rate');
    expect(formatReferenceForEquation(m, 's1', 'Population')).toBe('Population');
  });

  test('quotes names with spaces', () => {
    const m = model({
      stocks: [{ id: 's1', name: 'Population' }],
      constants: [{ id: 'c1', name: 'Growth Rate' }],
    });
    expect(formatReferenceForEquation(m, 's1', 'Growth Rate')).toBe('"Growth Rate"');
  });

  test('placeholder bracket for cross-range subscripted reference', () => {
    const m = model({
      subscriptRanges: [
        { id: 'r1', name: 'Cities', elements: ['London', 'Paris'] },
        { id: 'r2', name: 'Ages', elements: ['Young', 'Old'] },
      ],
      stocks: [
        { id: 's1', name: 'Population', subscript: 'r1' },
        { id: 's2', name: 'Wealth', subscript: 'r2' },
      ],
    });
    expect(formatReferenceForEquation(m, 's1', 'Population')).toBe('Population');
    expect(formatReferenceForEquation(m, 's1', 'Wealth')).toBe('Wealth[Young]');
  });
});

describe('autoFillSlots', () => {
  test('proportional growth prefers connected stock', () => {
    const m = model({
      stocks: [{ id: 's1', name: 'Population' }],
      constants: [{ id: 'c1', name: 'birth_rate' }],
    });
    const flow = { id: 'f1', name: 'births', sourceStockId: null, destStockId: 's1' };
    const filled = autoFillSlots(EQUATION_PATTERNS.find(p => p.id === 'proportional-growth'), { ...m, flows: [flow] }, 'f1', 'flow');
    expect(filled.rate?.name).toBe('birth_rate');
    expect(filled.quantity?.name).toBe('Population');
  });

  test('net flow prefers other flows', () => {
    const m = model({
      flows: [
        { id: 'f1', name: 'inflow' },
        { id: 'f2', name: 'outflow' },
      ],
    });
    const filled = autoFillSlots(EQUATION_PATTERNS.find(p => p.id === 'net-flow'), m, 'f1', 'flow');
    expect(filled.inflow?.name).toBe('outflow');
    expect(filled.outflow?.name).toBe('outflow');
  });

  test('avoids referencing the owner itself', () => {
    const m = model({
      flows: [{ id: 'f1', name: 'flow_1' }],
      auxiliaries: [{ id: 'a1', name: 'aux_1' }],
      constants: [{ id: 'c1', name: 'const_1' }],
    });
    const filled = autoFillSlots(EQUATION_PATTERNS.find(p => p.id === 'proportional-growth'), m, 'f1', 'flow');
    expect(filled.quantity?.id).not.toBe('f1');
  });
});

describe('instantiatePattern', () => {
  test('replaces placeholders with formatted names', () => {
    const m = model({
      stocks: [{ id: 's1', name: 'Population' }],
      constants: [{ id: 'c1', name: 'birth_rate' }],
    });
    const pattern = EQUATION_PATTERNS.find(p => p.id === 'proportional-growth');
    const eq = instantiatePattern(pattern, {
      rate: { name: 'birth_rate' },
      quantity: { name: 'Population' },
    }, m, 's1');
    expect(eq).toBe('birth_rate * Population');
  });

  test('leaves unfilled placeholders intact', () => {
    const m = model({ stocks: [{ id: 's1', name: 'Population' }] });
    const pattern = EQUATION_PATTERNS.find(p => p.id === 'proportional-growth');
    const eq = instantiatePattern(pattern, { quantity: { name: 'Population' } }, m, 's1');
    expect(eq).toBe('{rate} * Population');
  });

  test('quotes names with spaces', () => {
    const m = model({
      stocks: [{ id: 's1', name: 'Population' }],
      constants: [{ id: 'c1', name: 'Growth Rate' }],
    });
    const pattern = EQUATION_PATTERNS.find(p => p.id === 'proportional-growth');
    const eq = instantiatePattern(pattern, {
      rate: { name: 'Growth Rate' },
      quantity: { name: 'Population' },
    }, m, 's1');
    expect(eq).toBe('"Growth Rate" * Population');
  });
});

describe('suggestPatternsForVariable', () => {
  test('returns only patterns applicable to the kind', () => {
    const m = model({
      stocks: [{ id: 's1', name: 'Population' }],
      flows: [{ id: 'f1', name: 'births' }],
      auxiliaries: [{ id: 'a1', name: 'growth' }],
      constants: [{ id: 'c1', name: 'birth_rate' }],
    });
    const flowSuggs = suggestPatternsForVariable(m, 'f1', 'flow');
    const auxSuggs = suggestPatternsForVariable(m, 'a1', 'auxiliary');
    const stockSuggs = suggestPatternsForVariable(m, 's1', 'stock-initial');
    expect(flowSuggs.length).toBeGreaterThan(0);
    expect(auxSuggs.length).toBeGreaterThan(0);
    expect(stockSuggs.length).toBeGreaterThan(0);
    expect(flowSuggs.some(s => s.pattern.id === 'net-flow')).toBe(true);
    expect(stockSuggs.some(s => s.pattern.id === 'net-flow')).toBe(false);
  });

  test('ranks fully-filled patterns higher', () => {
    const m = model({
      stocks: [{ id: 's1', name: 'Population' }],
      constants: [{ id: 'c1', name: 'birth_rate' }],
    });
    const flow = { id: 'f1', name: 'births', sourceStockId: null, destStockId: 's1' };
    const suggs = suggestPatternsForVariable({ ...m, flows: [flow] }, 'f1', 'flow');
    const top = suggs[0];
    expect(top.pattern.slots.every(slot => top.assignments[slot.key])).toBe(true);
  });
});

describe('candidatesForSlot', () => {
  test('filters and scores by kind', () => {
    const m = model({
      stocks: [{ id: 's1', name: 'Population' }],
      constants: [{ id: 'c1', name: 'birth_rate' }],
    });
    const slot = { key: 'rate', label: 'Rate', kinds: ['constant', 'auxiliary'] };
    const candidates = candidatesForSlot(m, 's1', slot);
    expect(candidates.map(c => c.name)).toEqual(['birth_rate']);
  });

  test('excludes the owner', () => {
    const m = model({
      stocks: [{ id: 's1', name: 'Population' }],
    });
    const slot = { key: 'quantity', label: 'Quantity', kinds: ['stock'] };
    const candidates = candidatesForSlot(m, 's1', slot);
    expect(candidates.length).toBe(0);
  });
});
