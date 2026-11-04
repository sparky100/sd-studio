import { describe, test, expect } from 'vitest';
import { classifySatelliteConstants, applySatelliteDocking, dockedPosition, isDockedSatelliteEdge, chipRowExtent, SATELLITE_CHIP_WIDTH, SATELLITE_CHIP_HEIGHT } from '../../src/ui/visual-designer/satellites.js';

function baseModel(overrides = {}) {
  return {
    stocks: [{ id: 's1', name: 'reservoir', initialEquation: '100' }],
    flows: [{ id: 'f1', name: 'inflow', equation: 'rate', sourceStockId: null, destStockId: 's1' }],
    auxiliaries: [{ id: 'a1', name: 'aux1', equation: 'rate * 2' }],
    constants: [{ id: 'c1', name: 'rate', value: 5 }],
    tableFunctions: [], causalLinks: [],
    ...overrides,
  };
}

describe('classifySatelliteConstants', () => {
  test('a constant referenced by exactly one equation is docked to that consumer', () => {
    const map = classifySatelliteConstants(baseModel());
    // 'rate' is referenced by both f1's equation AND a1's equation — that's
    // TWO equation references, so it should NOT be a satellite here.
    expect(map.has('c1')).toBe(false);
  });

  test('a constant referenced by exactly one equation (single consumer) docks to it', () => {
    const model = baseModel({ auxiliaries: [{ id: 'a1', name: 'aux1', equation: '1' }] }); // no longer references rate
    const map = classifySatelliteConstants(model);
    expect(map.get('c1')).toBe('f1');
  });

  test('an orphan constant (zero equation references) is never a satellite', () => {
    const model = baseModel({
      flows: [{ id: 'f1', name: 'inflow', equation: '1', sourceStockId: null, destStockId: 's1' }],
      auxiliaries: [],
    });
    expect(classifySatelliteConstants(model).has('c1')).toBe(false);
  });

  test('a causal link alone (no equation reference) never counts toward satellite status', () => {
    const model = baseModel({
      flows: [{ id: 'f1', name: 'inflow', equation: '1', sourceStockId: null, destStockId: 's1' }],
      auxiliaries: [],
      causalLinks: [{ id: 'cl1', fromId: 'c1', toId: 'f1' }], // a link with no backing equation reference
    });
    expect(classifySatelliteConstants(model).has('c1')).toBe(false);
  });

  test('a stock initialEquation reference counts as a consumer too', () => {
    const model = baseModel({
      stocks: [{ id: 's1', name: 'reservoir', initialEquation: 'rate' }],
      flows: [{ id: 'f1', name: 'inflow', equation: '1', sourceStockId: null, destStockId: 's1' }],
      auxiliaries: [],
    });
    expect(classifySatelliteConstants(model).get('c1')).toBe('s1');
  });

  test('a two-consumer constant (e.g. shared support_staff-style) stays a full node', () => {
    const model = baseModel({
      flows: [{ id: 'f1', name: 'inflow', equation: 'rate', sourceStockId: null, destStockId: 's1' }],
      auxiliaries: [{ id: 'a1', name: 'aux1', equation: 'rate * 2' }],
    });
    expect(classifySatelliteConstants(model).has('c1')).toBe(false);
  });

  test('empty model produces an empty map, never throws', () => {
    expect(classifySatelliteConstants({}).size).toBe(0);
  });

  test('repeated references and per-element fields on one consumer remain a single satellite', () => {
    const model = baseModel({ auxiliaries: [], flows: [{ id: 'f1', name: 'inflow', equation: 'rate + rate', exceptEquations: { North: 'rate * 2' } }] });
    expect(classifySatelliteConstants(model).get('c1')).toBe('f1');
  });
});

describe('dockedPosition', () => {
  const consumer = { position: { x: 100, y: 100 }, type: 'auxiliary', measured: undefined };

  test('a single chip centers under the consumer', () => {
    const pos = dockedPosition(consumer, 0, 1);
    // auxiliary default is an 84px circle (nodeShapes.js) — center x = 100+42 = 142
    expect(pos.x).toBeCloseTo(142 - SATELLITE_CHIP_WIDTH / 2, 1);
    expect(pos.y).toBeGreaterThan(100 + 84); // below the consumer's bottom edge
  });

  test('multiple chips fan out left-to-right, still centered as a group', () => {
    const p0 = dockedPosition(consumer, 0, 3);
    const p1 = dockedPosition(consumer, 1, 3);
    const p2 = dockedPosition(consumer, 2, 3);
    expect(p1.x).toBeGreaterThan(p0.x);
    expect(p2.x).toBeGreaterThan(p1.x);
    expect(p0.y).toBe(p1.y);
    expect(p1.y).toBe(p2.y);
    // The middle chip of an odd-sized row should sit closest to the consumer's own center.
    const consumerCenterX = 100 + 42;
    expect(Math.abs((p1.x + SATELLITE_CHIP_WIDTH / 2) - consumerCenterX)).toBeLessThan(1);
  });

  test('a live measured size overrides the NODE_SHAPES fallback', () => {
    const measuredConsumer = { position: { x: 0, y: 0 }, type: 'auxiliary', measured: { width: 200, height: 40 } };
    const pos = dockedPosition(measuredConsumer, 0, 1);
    expect(pos.y).toBeCloseTo(40 + 6, 1); // DOCK_GAP is 6
  });
});

describe('chipRowExtent', () => {
  test('zero chips has zero footprint', () => {
    expect(chipRowExtent(0)).toEqual({ width: 0, height: 0 });
  });

  test('one chip: width is exactly the chip width, height is DOCK_GAP + chip height', () => {
    expect(chipRowExtent(1)).toEqual({ width: SATELLITE_CHIP_WIDTH, height: 6 + SATELLITE_CHIP_HEIGHT });
  });

  test('two chips: width includes the horizontal gap between them; height unchanged', () => {
    const two = chipRowExtent(2);
    expect(two.width).toBe(2 * SATELLITE_CHIP_WIDTH + 4);
    expect(two.height).toBe(chipRowExtent(1).height);
  });
});

describe('applySatelliteDocking', () => {
  function nodes() {
    return [
      { id: 'f1', type: 'flow', position: { x: 300, y: 0 }, data: {} },
      { id: 'c1', type: 'constant', position: { x: 900, y: 900 }, data: { id: 'c1', name: 'rate', value: 5 } },
      { id: 'c2', type: 'constant', position: { x: 950, y: 950 }, data: { id: 'c2', name: 'other', value: 1 } },
    ];
  }

  test('no satellites: returns the exact same array reference', () => {
    const ns = nodes();
    expect(applySatelliteDocking(ns, new Map())).toBe(ns);
  });

  test('a docked constant is repositioned under its consumer, marked non-draggable and docked', () => {
    const ns = nodes();
    const result = applySatelliteDocking(ns, new Map([['c1', 'f1']]));
    const c1 = result.find(n => n.id === 'c1');
    expect(c1.position).not.toEqual({ x: 900, y: 900 });
    expect(c1.draggable).toBe(false);
    expect(c1.data.docked).toBe(true);
    expect(c1.data.dockedConsumerId).toBe('f1');
    // The consumer is now stamped with dockedChipCount (ADR-030 — so edge
    // attachment can widen its effective box to clear the chip row), so it
    // gets a new object; an unrelated constant that docks nothing is
    // untouched (same reference).
    const f1 = result.find(n => n.id === 'f1');
    expect(f1.data.dockedChipCount).toBe(1);
    expect(f1.position).toEqual(ns[0].position);
    expect(result.find(n => n.id === 'c2')).toBe(ns[2]);
  });

  test('a consumer with no docked satellites is untouched (same reference)', () => {
    const ns = nodes();
    // c1 docks to nothing here — f1 has no satellites.
    const result = applySatelliteDocking(ns, new Map([['c1', 'c2']]));
    expect(result.find(n => n.id === 'f1')).toBe(ns[0]);
  });

  test('re-running with an unchanged docked set is identity-stable for the consumer (no new object churn)', () => {
    const ns = nodes();
    const satMap = new Map([['c1', 'f1']]);
    const once = applySatelliteDocking(ns, satMap);
    const twice = applySatelliteDocking(once, satMap);
    expect(twice.find(n => n.id === 'f1')).toBe(once.find(n => n.id === 'f1'));
  });

  test('two satellites of the same consumer fan out without overlapping', () => {
    const ns = nodes();
    const result = applySatelliteDocking(ns, new Map([['c1', 'f1'], ['c2', 'f1']]));
    const c1 = result.find(n => n.id === 'c1');
    const c2 = result.find(n => n.id === 'c2');
    expect(c1.position.x).not.toBe(c2.position.x);
    expect(Math.abs(c1.position.x - c2.position.x)).toBeGreaterThanOrEqual(SATELLITE_CHIP_WIDTH);
  });

  test('a satellite whose consumer is hidden is hidden too, not left floating', () => {
    const ns = [
      { id: 'f1', type: 'flow', position: { x: 300, y: 0 }, data: {}, hidden: true },
      { id: 'c1', type: 'constant', position: { x: 900, y: 900 }, data: {} },
    ];
    const result = applySatelliteDocking(ns, new Map([['c1', 'f1']]));
    expect(result.find(n => n.id === 'c1').hidden).toBe(true);
  });

  test.each([
    { visibleTypes: ['stock', 'constant'] },
    { hiddenElementIds: new Set(['f1']) },
  ])('consumer filters hide its satellite without changing membership or saved anchors: %j', options => {
    const ns = nodes();
    const before = structuredClone(ns);
    const result = applySatelliteDocking(ns, new Map([['c1', 'f1']]), options);
    expect(result.find(n => n.id === 'c1')).toMatchObject({ hidden: true, data: { undockedPosition: { x: 900, y: 900 } } });
    expect(ns).toEqual(before);
    expect(applySatelliteDocking(ns, new Map([['c1', 'f1']])).find(n => n.id === 'c1').hidden).not.toBe(true);
  });

  test.each([
    { visibleTypes: ['flow', 'auxiliary'] },
    { hiddenElementIds: new Set(['c1']) },
  ])('a chip that is not drawn does not count towards dockedChipCount, so links reach the consumer: %j', options => {
    const ns = nodes();
    const result = applySatelliteDocking(ns, new Map([['c1', 'f1']]), options);
    expect(result.find(n => n.id === 'f1').data.dockedChipCount || 0).toBe(0);
  });

  test('a hand-hidden chip leaves no gap in its siblings\' fan', () => {
    const ns = nodes();
    const sat = new Map([['c1', 'f1'], ['c2', 'f1']]);
    const solo = applySatelliteDocking(ns, new Map([['c2', 'f1']]));
    const result = applySatelliteDocking(ns, sat, { hiddenElementIds: new Set(['c1']) });
    expect(result.find(n => n.id === 'f1').data.dockedChipCount).toBe(1);
    expect(result.find(n => n.id === 'c2').position).toEqual(solo.find(n => n.id === 'c2').position);
  });

  test('a dangling consumer reference (id not in the node array) leaves the constant untouched rather than crashing', () => {
    const ns = nodes();
    expect(() => applySatelliteDocking(ns, new Map([['c1', 'nonexistent']]))).not.toThrow();
    const result = applySatelliteDocking(ns, new Map([['c1', 'nonexistent']]));
    expect(result.find(n => n.id === 'c1')).toBe(ns[1]);
  });

  test('a stale satellite id no longer present in the node array is skipped, not thrown', () => {
    const ns = nodes();
    expect(() => applySatelliteDocking(ns, new Map([['ghost-of-a-deleted-constant', 'f1']]))).not.toThrow();
  });
});

describe('classifySatelliteConstants — UK Power fixture (Ticket 2 acceptance criteria)', () => {
  test('exactly 33 constants dock, 4 stay full nodes', async () => {
    const raw = (await import('../fixtures/uk-power.json')).default;
    const { normalizeSubModels } = await import('../../src/engine/modelNormalize.js');
    const { backfillCausalLinks } = await import('../../src/ui/shared/equationCausalLinks.js');
    const model = normalizeSubModels(raw);
    model.causalLinks = backfillCausalLinks(model);
    const map = classifySatelliteConstants(model);
    expect(map.size).toBe(33);
    expect(model.constants.length - map.size).toBe(4);
    // The four "dial" switches — each driving multiple build-rate/gate
    // equations across the model, which is exactly why they stay full
    // nodes (2+ equation references).
    const fullNodeNames = model.constants.filter(c => !map.has(c.id)).map(c => c.name).sort();
    expect(fullNodeNames).toEqual([
      'electrification_mandates_active',
      'firm_capacity_priority',
      'nuclear_fraction_of_firm_investment',
      'renewables_subsidy_active',
    ]);
  });
});

describe('isDockedSatelliteEdge', () => {
  test('true for the canonical direction — a docked constant to its own consumer', () => {
    const satMap = new Map([['c1', 'f1']]);
    expect(isDockedSatelliteEdge('c1', 'f1', satMap)).toBe(true);
  });

  test('false for the reverse direction — a manually-drawn link is never suppressed', () => {
    const satMap = new Map([['c1', 'f1']]);
    expect(isDockedSatelliteEdge('f1', 'c1', satMap)).toBe(false);
  });

  test('false when the constant is not (or no longer) a satellite at all', () => {
    expect(isDockedSatelliteEdge('c1', 'f1', new Map())).toBe(false);
  });

  test('false when the edge touches a docked constant but not ITS OWN consumer', () => {
    const satMap = new Map([['c1', 'f1']]);
    expect(isDockedSatelliteEdge('c1', 'f2', satMap)).toBe(false);
  });
});
