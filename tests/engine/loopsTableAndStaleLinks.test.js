import { describe, test, expect } from 'vitest';
import { detectLoops } from '../../src/engine/loops.js';
import { parseEquation } from '../../src/engine/equations.js';
import { inferPolarity, modelPolarityContext, tableMonotonicity } from '../../src/engine/polarityInference.js';
import { computeLoopDominance } from '../../src/engine/loopDominance.js';
import { buildModel } from '../../src/engine/index.js';
import { referenceModels } from '../../src/data/referenceModels.js';
import { backfillCausalLinks } from '../../src/ui/shared/equationCausalLinks.js';

// ADR-034 (November 2026 addendum): loops through standalone table
// functions, drawn links the equations don't contain, and the gap-closing
// pipeline that was labelled reinforcing.

const rising = [{ x: 0, y: 0 }, { x: 50, y: 0.5 }, { x: 100, y: 1 }];
const falling = [{ x: 0, y: 1 }, { x: 50, y: 0.5 }, { x: 100, y: 0 }];
const all = m => [...m.reinforcing, ...m.balancing];

function tankWithTable(xyData, flow) {
  return {
    stocks: [{ id: 's', name: 'Tank', initialEquation: '40', nonNegative: true }],
    flows: [flow],
    auxiliaries: [],
    constants: [],
    tableFunctions: [{ id: 't', name: 'Effect', inputVariableId: 's', xyData, interpolation: 'linear' }],
    causalLinks: [],
    experimentDefaults: { stopTime: 10, dt: 0.25 },
  };
}

describe('table function variables are nodes of loops', () => {
  test('an outflow scaled by a rising table of its own stock closes a second balancing loop', () => {
    const m = tankWithTable(rising, { id: 'f', name: 'drain', equation: 'Tank * Effect / 10', sourceStockId: 's', destStockId: null });
    const loops = detectLoops(m);
    expect(loops.reinforcing).toEqual([]);
    expect(loops.balancing.map(l => l.nodeIds)).toEqual(expect.arrayContaining([['s', 'f'], ['s', 't', 'f']]));
    expect(loops.balancing.every(l => !l.polarityUncertain)).toBe(true);
  });

  test('a falling table on an inflow (crowding) reads as balancing', () => {
    const m = tankWithTable(falling, { id: 'f', name: 'fill', equation: '10 * Effect', sourceStockId: null, destStockId: 's' });
    const [loop] = all(detectLoops(m));
    expect(loop).toMatchObject({ type: 'B', label: 'B1', nodeIds: ['s', 't', 'f'], polarityUncertain: false });
  });

  test('a table with a peak is a loop of uncertain polarity, never a guess', () => {
    const peak = [{ x: 0, y: 0 }, { x: 50, y: 1 }, { x: 100, y: 0 }];
    const m = tankWithTable(peak, { id: 'f', name: 'fill', equation: '10 * Effect', sourceStockId: null, destStockId: 's' });
    const [loop] = all(detectLoops(m));
    expect(loop.polarityUncertain).toBe(true);
    expect(loop.label).toMatch(/\?$/);
  });

  test('the quick dominance analysis scores a loop through a table variable', () => {
    const m = tankWithTable(rising, { id: 'f', name: 'drain', equation: 'Tank * Effect / 10', sourceStockId: 's', destStockId: null });
    const d = computeLoopDominance(m, buildModel(m).run());
    const tableLoop = d.loops.find(l => l.nodeIds.includes('t'));
    expect(tableLoop).toBeTruthy();
    const shares = d.intervals.map(i => i.shares.find(s => s.loopId === tableLoop.id).share);
    expect(shares.every(s => s != null)).toBe(true);
    expect(Math.max(...shares)).toBeGreaterThan(0);
  });

  test('Population Collapse: resource feedback through its two effect tables is found and balancing', () => {
    const template = referenceModels.find(m => m.id === 'ref-population-collapse');
    const found = detectLoops({ ...template, causalLinks: backfillCausalLinks(template) });
    const viaTable = found.balancing.filter(l => l.nodeIds.some(id => template.tableFunctions.some(t => t.id === id)));
    expect(viaTable).toHaveLength(2);
    expect(viaTable.every(l => !l.polarityUncertain)).toBe(true);
    // Resources → ratio → Effect of Resources → consumption → resources:
    // consumption slows as resources run down.
    expect(viaTable.some(l => l.nodeIds.length === 4 && l.nodeIds.includes('resource_consumption'))).toBe(true);
  });
});

describe('LOOKUP polarity follows the curve', () => {
  const names = new Set(['x', 'Up', 'Down', 'Hill']);
  const model = {
    constants: [],
    tableFunctions: [
      { id: 'u', name: 'Up', xyData: rising },
      { id: 'd', name: 'Down', xyData: falling },
      { id: 'h', name: 'Hill', xyData: [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 0 }] },
    ],
  };
  const sign = eq => inferPolarity(parseEquation(eq, names).ast, 'x', modelPolarityContext(model));
  test('rising, falling and non-monotone curves', () => {
    expect(sign('LOOKUP(Up, x)')).toBe('+');
    expect(sign('LOOKUP(Down, x)')).toBe('-');
    expect(sign('LOOKUP(Down, -x)')).toBe('+');
    expect(sign('LOOKUP(Hill, x)')).toBe('unknown');
  });
  test('every per-element curve must agree', () => {
    expect(tableMonotonicity({ xyData: rising, exceptTables: { West: falling } })).toBe('unknown');
    expect(tableMonotonicity({ xyData: [{ x: 0, y: 1 }, { x: 1, y: 1 }] })).toBe('unknown');
  });
});

describe('drawn links the equations do not contain', () => {
  const base = {
    stocks: [{ id: 's', name: 'Stock', initialEquation: '10', nonNegative: true }],
    flows: [{ id: 'f', name: 'inflow', equation: '2 * k', sourceStockId: null, destStockId: 's' }],
    auxiliaries: [],
    constants: [{ id: 'k', name: 'k', value: 2 }],
  };

  test('a drawn link into a flow whose equation does not read the source closes no loop', () => {
    const m = { ...base, causalLinks: [{ id: 'l', fromId: 's', toId: 'f', polarity: '-' }] };
    const loops = detectLoops(m);
    expect(all(loops)).toEqual([]);
    expect(loops.staleLinkIds).toEqual(['l']);
  });

  test('the same drawn link is an edge while the flow is still a sketch or a placeholder', () => {
    for (const equation of ['', '0', '5']) {
      const m = { ...base, flows: [{ ...base.flows[0], equation }], causalLinks: [{ id: 'l', fromId: 's', toId: 'f', polarity: '-' }] };
      const loops = detectLoops(m);
      expect(loops.balancing).toHaveLength(1);
      expect(loops.staleLinkIds).toEqual([]);
    }
  });

  test('a drawn link into a constant is stale; a drawn arrow into a stock is kept (loopsInitialValue)', () => {
    const m = {
      ...base,
      auxiliaries: [{ id: 'a', name: 'level', equation: 'Stock' }],
      causalLinks: [
        { id: 'toConst', fromId: 'a', toId: 'k', polarity: '+' },
        { id: 'toStock', fromId: 'a', toId: 's', polarity: '+' },
        { id: 'real', fromId: 's', toId: 'a', polarity: '+' },
      ],
    };
    const loops = detectLoops(m);
    expect(all(loops).map(l => l.linkIds)).toEqual([['real', 'toStock']]);
    expect(loops.staleLinkIds).toEqual(['toConst']);
  });
});

describe('gap-closing pipeline (the reported case)', () => {
  // Capacity is built through a construction pipeline toward a target:
  // starts close the gap between target and capacity + pipeline.
  const pipeline = {
    stocks: [
      { id: 'cap', name: 'Capacity', initialEquation: '10', nonNegative: true },
      { id: 'pipe', name: 'Pipeline', initialEquation: '0', nonNegative: true },
    ],
    flows: [
      { id: 'starts', name: 'starts', equation: 'MAX(0, target - Capacity - Pipeline) / decision_time', sourceStockId: null, destStockId: 'pipe' },
      { id: 'done', name: 'completions', equation: 'Pipeline / build_time', sourceStockId: 'pipe', destStockId: 'cap' },
      { id: 'ret', name: 'retirement', equation: 'Capacity / lifetime', sourceStockId: 'cap', destStockId: null },
    ],
    auxiliaries: [],
    constants: [
      { id: 'c1', name: 'target', value: 50 }, { id: 'c2', name: 'decision_time', value: 2 },
      { id: 'c3', name: 'build_time', value: 3 }, { id: 'c4', name: 'lifetime', value: 25 },
    ],
    causalLinks: [],
  };

  test('every loop is balancing and none is uncertain, with or without synced arrows', () => {
    for (const m of [pipeline, { ...pipeline, causalLinks: backfillCausalLinks(pipeline) }]) {
      const loops = detectLoops(m);
      expect(loops.reinforcing).toEqual([]);
      expect(loops.balancing).toHaveLength(4); // capacity gap, supply line, completions drain, retirement
      expect(loops.balancing.every(l => !l.polarityUncertain && !l.label.endsWith('?'))).toBe(true);
    }
  });
});
