import { describe, test, expect } from 'vitest';
import { NODE_SHAPES, STOCK_WITH_UNITS_HEIGHT, estimatedNodeSizes } from '../../src/ui/visual-designer/nodeShapes.js';
import { backfillGraphPositions } from '../../src/ui/visual-designer/autoLayout.js';
import { computeSDAwareLayout } from '../../src/ui/visual-designer/laneLayout.js';

// Measured in Chrome (Dec 2026): stock 140x65, stock with units 140x78,
// one-line flow 88x76, once the Run value footer is always reserved.
describe('first-layout node sizes', () => {
  test('defaults match the drawn stock and flow boxes', () => {
    expect(NODE_SHAPES.stock).toMatchObject({ width: 140, height: 65 });
    expect(NODE_SHAPES.flow).toMatchObject({ width: 88, height: 76 });
    expect(STOCK_WITH_UNITS_HEIGHT).toBe(78);
  });

  test('a stock with units is estimated taller; measured sizes win', () => {
    const model = { stocks: [{ id: 'a', units: 'people' }, { id: 'b' }, { id: 'c', units: 'km' }] };
    const sizes = estimatedNodeSizes(model, new Map([['c', { width: 140, height: 109 }]]));
    expect(sizes.get('a')).toEqual({ width: 140, height: 78 });
    expect(sizes.has('b')).toBe(false);
    expect(sizes.get('c')).toEqual({ width: 140, height: 109 });
  });

  const model = (units) => ({
    stocks: [{ id: 's1', name: 'stock', units }],
    flows: [{ id: 'f1', name: 'inflow', sourceStockId: null, destStockId: 's1' }],
    auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [],
    graph: { nodes: {} },
  });

  test('backfill centres a flow on a stock with units at its drawn height', () => {
    const { s1, f1 } = backfillGraphPositions(model('people')).graph.nodes;
    expect(Math.abs((f1.y + 76 / 2) - (s1.y + 78 / 2))).toBeLessThanOrEqual(0.5);
  });

  test('the lane layout centres a flow on a stock with units at its drawn height', () => {
    const { s1, f1 } = computeSDAwareLayout(model('people'));
    expect(Math.abs((f1.y + 76 / 2) - (s1.y + 78 / 2))).toBeLessThanOrEqual(0.5);
  });
});
