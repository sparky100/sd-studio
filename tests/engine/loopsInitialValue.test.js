import { describe, test, expect } from 'vitest';
import { detectLoops } from '../../src/engine/loops.js';
import { backfillCausalLinks } from '../../src/ui/shared/equationCausalLinks.js';

// Inventory starts at desired_inventory, which follows shipments. The only
// real loop is Inventory → shipments → Inventory; the initial value is read
// once and closes no loop.
const base = {
  stocks: [{ id: 'inv', name: 'Inventory', initialEquation: 'desired_inventory' }],
  flows: [
    { id: 'prod', name: 'production', equation: '10', destStockId: 'inv' },
    { id: 'ship', name: 'shipments', equation: 'Inventory / 4', sourceStockId: 'inv' },
  ],
  auxiliaries: [
    { id: 'exp', name: 'expected_demand', equation: 'SMOOTH(shipments, 2)' },
    { id: 'des', name: 'desired_inventory', equation: 'expected_demand * 4' },
  ],
  constants: [],
};

const describeLoops = r => [...r.reinforcing, ...r.balancing].map(l => `${l.type}:${l.nodeIds.join('>')}`);

describe('detectLoops — stock initial values', () => {
  test('the arrow the sync draws for an initial value makes no loop', () => {
    const synced = { ...base, causalLinks: backfillCausalLinks(base) };
    expect(synced.causalLinks.some(l => l.fromId === 'des' && l.toId === 'inv')).toBe(true);
    expect(describeLoops(detectLoops(synced))).toEqual(['B:inv>ship']);
    expect(describeLoops(detectLoops(synced))).toEqual(describeLoops(detectLoops(base)));
  });

  test('a drawn arrow into a stock its initial value does not name still counts', () => {
    const m = {
      ...base,
      stocks: [{ ...base.stocks[0], initialEquation: '40' }],
      causalLinks: [{ id: 'sketch', fromId: 'des', toId: 'inv', polarity: '+' }],
    };
    expect(describeLoops(detectLoops(m))).toContain('R:inv>ship>exp>des');
  });

  test('changing the initial value is a new search, not a cached answer', () => {
    const links = [{ id: 'l1', fromId: 'des', toId: 'inv', polarity: '+' }];
    const withInit = { ...base, causalLinks: links };
    const sketch = { ...base, causalLinks: links, stocks: [{ ...base.stocks[0], initialEquation: '40' }] };
    expect(detectLoops(withInit).reinforcing).toHaveLength(0);
    expect(detectLoops(sketch).reinforcing).toHaveLength(1);
  });
});
