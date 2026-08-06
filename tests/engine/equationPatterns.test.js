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

  // Regression: the indexing condition used to require BOTH the owner and
  // the target to be subscripted before adding [Element] -- an unsubscripted
  // owner referencing a subscripted target (very plausible: an unsubscripted
  // flow auto-filling with its structurally-connected subscripted stock)
  // returned a bare name, which the validator unconditionally rejects for
  // any subscripted variable. Per ADR-004, only a SAME-range subscripted
  // owner may reference a subscripted target bare; every other case
  // (including an unsubscripted owner) needs Var[Element].
  test('placeholder bracket when the owner has no subscript at all but the target does', () => {
    const m = model({
      subscriptRanges: [{ id: 'r1', name: 'Regions', elements: ['North', 'South'] }],
      stocks: [{ id: 's1', name: 'Population', subscript: 'r1' }],
      flows: [{ id: 'f1', name: 'growth' }], // unsubscripted
    });
    expect(formatReferenceForEquation(m, 'f1', 'Population')).toBe('Population[North]');
  });

  test('bare name when both owner and target share the same subscript range', () => {
    const m = model({
      subscriptRanges: [{ id: 'r1', name: 'Regions', elements: ['North', 'South'] }],
      stocks: [{ id: 's1', name: 'Population', subscript: 'r1' }],
      flows: [{ id: 'f1', name: 'growth', subscript: 'r1' }],
    });
    expect(formatReferenceForEquation(m, 'f1', 'Population')).toBe('Population');
  });

  test('bare name when the owner is subscripted but the target is not', () => {
    const m = model({
      subscriptRanges: [{ id: 'r1', name: 'Regions', elements: ['North', 'South'] }],
      flows: [{ id: 'f1', name: 'growth', subscript: 'r1' }],
      constants: [{ id: 'c1', name: 'rate' }], // unsubscripted
    });
    expect(formatReferenceForEquation(m, 'f1', 'rate')).toBe('rate');
  });

  test('one placeholder element per dimension for a 2-dimensional target (first real element of each range)', () => {
    const m = model({
      subscriptRanges: [
        { id: 'region', name: 'Region', elements: ['East', 'West'] },
        { id: 'product', name: 'Product', elements: ['Widget', 'Gadget'] },
      ],
      stocks: [{ id: 's1', name: 'Stock', subscripts: ['region', 'product'] }],
      flows: [{ id: 'f1', name: 'growth' }], // unsubscripted
    });
    expect(formatReferenceForEquation(m, 'f1', 'Stock')).toBe('Stock[East, Widget]');
  });

  test('bare name when owner and target share the SAME dimensions in the SAME order', () => {
    const m = model({
      subscriptRanges: [
        { id: 'region', name: 'Region', elements: ['East', 'West'] },
        { id: 'product', name: 'Product', elements: ['Widget', 'Gadget'] },
      ],
      stocks: [{ id: 's1', name: 'Stock', subscripts: ['region', 'product'] }],
      flows: [{ id: 'f1', name: 'growth', subscripts: ['region', 'product'] }],
    });
    expect(formatReferenceForEquation(m, 'f1', 'Stock')).toBe('Stock');
  });

  test('bracket (not bare) when owner and target share the same dimensions in a DIFFERENT order', () => {
    const m = model({
      subscriptRanges: [
        { id: 'region', name: 'Region', elements: ['East', 'West'] },
        { id: 'product', name: 'Product', elements: ['Widget', 'Gadget'] },
      ],
      stocks: [{ id: 's1', name: 'Stock', subscripts: ['region', 'product'] }],
      flows: [{ id: 'f1', name: 'growth', subscripts: ['product', 'region'] }],
    });
    expect(formatReferenceForEquation(m, 'f1', 'Stock')).toBe('Stock[East, Widget]');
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
        { id: 'f3', name: 'another_flow' },
      ],
    });
    const filled = autoFillSlots(EQUATION_PATTERNS.find(p => p.id === 'net-flow'), m, 'f1', 'flow');
    expect(filled.inflow?.name).toBe('outflow');
    expect(filled.outflow?.name).toBe('another_flow'); // not the same flow as 'inflow' -- see the dedup test below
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

  // Regression: each slot used to be filled independently by score, with no
  // exclusion of a variable already picked for an earlier DISTINCT slot in
  // the same pattern. With only one eligible non-self candidate available,
  // logistic-growth's `stock` and `capacity` slots (template:
  // `rate * stock * (1 - stock/capacity)`) could both silently resolve to
  // the SAME stock -- making the `(1 - stock/stock)` term always zero, a
  // degenerate equation that parses fine and looks plausible.
  test('does not assign the same variable to two different slots when only one eligible candidate exists', () => {
    const m = model({
      stocks: [{ id: 's1', name: 'Population' }],
      constants: [{ id: 'c1', name: 'growth_rate' }],
    });
    const filled = autoFillSlots(EQUATION_PATTERNS.find(p => p.id === 'logistic-growth'), m, 'a1', 'auxiliary');
    expect(filled.stock?.name).toBe('Population');
    // 'capacity' also accepts 'stock' kind, but Population is already
    // claimed by 'stock' -- with no other eligible candidate, it must be
    // left unfilled rather than duplicating Population here too.
    expect(filled.capacity).toBeNull();
  });

  test('a variable used by one slot can still be reused by another if a distinct candidate is also available', () => {
    const m = model({
      stocks: [{ id: 's1', name: 'Population' }],
      constants: [{ id: 'c1', name: 'growth_rate' }, { id: 'c2', name: 'carrying_capacity' }],
    });
    const filled = autoFillSlots(EQUATION_PATTERNS.find(p => p.id === 'logistic-growth'), m, 'a1', 'auxiliary');
    expect(filled.rate?.name).toBe('growth_rate');
    expect(filled.stock?.name).toBe('Population');
    expect(filled.capacity?.name).toBe('carrying_capacity');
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
