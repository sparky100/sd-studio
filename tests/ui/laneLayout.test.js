import { describe, test, expect } from 'vitest';
import { groupBySubModel, findStockFlowComponents, computeLaneOrder, computeSDAwareLayout, edgeCrossesLane } from '../../src/ui/visual-designer/laneLayout.js';

describe('groupBySubModel', () => {
  test('buckets every variable by its subModelId, ungrouped ones under null', () => {
    const model = {
      stocks: [{ id: 's1', subModelId: 'a' }, { id: 's2' }],
      flows: [{ id: 'f1', subModelId: 'a' }],
      auxiliaries: [{ id: 'x1', subModelId: 'b' }],
      constants: [{ id: 'c1', subModelId: 'a' }],
    };
    const groups = groupBySubModel(model);
    expect(groups.get('a').stocks.map(v => v.id)).toEqual(['s1']);
    expect(groups.get('a').flows.map(v => v.id)).toEqual(['f1']);
    expect(groups.get('a').constants.map(v => v.id)).toEqual(['c1']);
    expect(groups.get('b').auxiliaries.map(v => v.id)).toEqual(['x1']);
    expect(groups.get(null).stocks.map(v => v.id)).toEqual(['s2']);
  });

  test('an empty model produces an empty group map', () => {
    expect(groupBySubModel({}).size).toBe(0);
  });
});

describe('findStockFlowComponents — spine extraction', () => {
  test('a simple cloud->flow->stock->flow->cloud chain is one component', () => {
    const stocks = [{ id: 's1' }];
    const flows = [
      { id: 'f_in', sourceStockId: null, destStockId: 's1' },
      { id: 'f_out', sourceStockId: 's1', destStockId: null },
    ];
    const comps = findStockFlowComponents(stocks, flows);
    expect(comps.length).toBe(1);
    expect(comps[0].stocks.map(s => s.id)).toEqual(['s1']);
    expect(comps[0].flows.map(f => f.id).sort()).toEqual(['f_in', 'f_out']);
  });

  test('two disjoint stock-flow chains produce two components — the "multiple spines" case', () => {
    const stocks = [{ id: 's1' }, { id: 's2' }];
    const flows = [
      { id: 'f1', sourceStockId: null, destStockId: 's1' },
      { id: 'f2', sourceStockId: null, destStockId: 's2' },
    ];
    const comps = findStockFlowComponents(stocks, flows);
    expect(comps.length).toBe(2);
  });

  test('a flow bridging two stocks unions them into one component', () => {
    const stocks = [{ id: 's1' }, { id: 's2' }];
    const flows = [{ id: 'f1', sourceStockId: 's1', destStockId: 's2' }];
    const comps = findStockFlowComponents(stocks, flows);
    expect(comps.length).toBe(1);
    expect(comps[0].stocks.map(s => s.id).sort()).toEqual(['s1', 's2']);
  });

  test('a branching stock (two outflows) stays one component, not split', () => {
    const stocks = [{ id: 's1' }, { id: 's2' }, { id: 's3' }];
    const flows = [
      { id: 'f1', sourceStockId: 's1', destStockId: 's2' },
      { id: 'f2', sourceStockId: 's1', destStockId: 's3' },
    ];
    expect(findStockFlowComponents(stocks, flows).length).toBe(1);
  });

  test('component order is deterministic (first-appearance in the model array)', () => {
    const stocks = [{ id: 's_first' }, { id: 's_second' }];
    const flows = [{ id: 'f1', sourceStockId: null, destStockId: 's_first' }, { id: 'f2', sourceStockId: null, destStockId: 's_second' }];
    const comps = findStockFlowComponents(stocks, flows);
    expect(comps[0].stocks[0].id).toBe('s_first');
    expect(comps[1].stocks[0].id).toBe('s_second');
  });

  test('a flow with no source or dest stock (cloud-to-cloud) is its own singleton component', () => {
    const comps = findStockFlowComponents([], [{ id: 'f1', sourceStockId: null, destStockId: null }]);
    expect(comps.length).toBe(1);
    expect(comps[0].flows.map(f => f.id)).toEqual(['f1']);
  });

  test('empty input produces no components, never throws', () => {
    expect(findStockFlowComponents([], [])).toEqual([]);
  });
});

describe('computeLaneOrder — minimum linear arrangement', () => {
  test('a single lane has only one possible order', () => {
    expect(computeLaneOrder(['a'], new Map())).toEqual(['a']);
  });

  test('zero lanes returns empty, never throws', () => {
    expect(computeLaneOrder([], new Map())).toEqual([]);
  });

  test('the heaviest-connected pair ends up adjacent, discovered by search — not hardcoded', () => {
    // a-c is heavily connected; b is a light bystander. Any input order
    // should converge to a and c adjacent.
    const weights = new Map([['a|c', 10], ['a|b', 1], ['b|c', 1]]);
    const order = computeLaneOrder(['b', 'a', 'c'], weights);
    const ai = order.indexOf('a'), ci = order.indexOf('c');
    expect(Math.abs(ai - ci)).toBe(1);
  });

  test('with zero cross-lane weight, any order is equally valid — input order is kept', () => {
    expect(computeLaneOrder(['x', 'y', 'z'], new Map())).toEqual(['x', 'y', 'z']);
  });

  test('a lane count beyond the brute-force ceiling keeps the input order rather than searching', () => {
    const lanes = Array.from({ length: 9 }, (_, i) => `lane${i}`);
    expect(computeLaneOrder(lanes, new Map())).toEqual(lanes);
  });
});

describe('computeSDAwareLayout — integration', () => {
  function saasModel() {
    return {
      stocks: [
        { id: 's_cust', subModelId: 'sm_growth' },
        { id: 's_backlog', subModelId: 'sm_support' },
      ],
      flows: [
        { id: 'f_acq', sourceStockId: null, destStockId: 's_cust', subModelId: 'sm_growth' },
        { id: 'f_ticket', sourceStockId: null, destStockId: 's_backlog', subModelId: 'sm_support' },
      ],
      auxiliaries: [
        { id: 'a_rescap', equation: 'support_staff', subModelId: 'sm_support' },
      ],
      constants: [
        { id: 'c_staff', name: 'support_staff', subModelId: 'sm_support' },
      ],
      tableFunctions: [],
      causalLinks: [{ id: 'cl1', fromId: 'c_staff', toId: 'a_rescap' }],
      subModels: [{ id: 'sm_growth', name: 'Growth' }, { id: 'sm_support', name: 'Support' }],
    };
  }

  test('positions every stock/flow/auxiliary/constant, no NaN/undefined', () => {
    const positions = computeSDAwareLayout(saasModel());
    for (const id of ['s_cust', 's_backlog', 'f_acq', 'f_ticket', 'a_rescap', 'c_staff']) {
      expect(positions[id]).toBeDefined();
      expect(Number.isFinite(positions[id].x)).toBe(true);
      expect(Number.isFinite(positions[id].y)).toBe(true);
    }
  });

  test('two lanes are stacked with no vertical overlap', () => {
    const positions = computeSDAwareLayout(saasModel());
    // sm_growth (s_cust/f_acq) and sm_support (s_backlog/f_ticket/a_rescap/c_staff)
    // occupy disjoint Y bands once stacked.
    const growthYs = [positions.s_cust.y, positions.f_acq.y];
    const supportYs = [positions.s_backlog.y, positions.f_ticket.y];
    // One lane's members are all strictly below (or above) the other's.
    const growthMax = Math.max(...growthYs), growthMin = Math.min(...growthYs);
    const supportMax = Math.max(...supportYs), supportMin = Math.min(...supportYs);
    const disjoint = growthMax < supportMin || supportMax < growthMin;
    expect(disjoint).toBe(true);
  });

  test('an auxiliary fed by a stock/flow (the spine) lands ABOVE the spine, not on top of it', () => {
    const model = {
      stocks: [{ id: 's1', subModelId: 'sm' }],
      flows: [{ id: 'f1', sourceStockId: null, destStockId: 's1', subModelId: 'sm' }],
      auxiliaries: [{ id: 'a1', equation: 's1', subModelId: 'sm' }],
      constants: [], tableFunctions: [],
      causalLinks: [{ id: 'cl1', fromId: 's1', toId: 'a1' }],
      subModels: [{ id: 'sm', name: 'Lane' }],
    };
    const positions = computeSDAwareLayout(model);
    expect(positions.a1.y).toBeLessThan(positions.s1.y); // above == smaller y
  });

  test('a full-node constant sits outward of every auxiliary rank in its lane', () => {
    const model = {
      stocks: [{ id: 's1', subModelId: 'sm' }],
      flows: [{ id: 'f1', sourceStockId: null, destStockId: 's1', subModelId: 'sm' }],
      auxiliaries: [{ id: 'a1', equation: 's1', subModelId: 'sm' }],
      constants: [{ id: 'c1', subModelId: 'sm' }], // referenced by 2 equations -> stays full node
      tableFunctions: [],
      causalLinks: [{ id: 'cl1', fromId: 's1', toId: 'a1' }, { id: 'cl2', fromId: 'c1', toId: 'a1' }, { id: 'cl3', fromId: 'c1', toId: 'f1' }],
      subModels: [{ id: 'sm', name: 'Lane' }],
    };
    const positions = computeSDAwareLayout(model);
    expect(positions.c1.y).toBeLessThan(positions.a1.y);
  });

  test('a pinned node is excluded entirely — no entry in the returned positions', () => {
    const positions = computeSDAwareLayout(saasModel(), { pinnedIds: new Set(['s_cust']) });
    expect(positions.s_cust).toBeUndefined();
    expect(positions.f_acq).toBeDefined(); // its sibling spine member is unaffected
  });

  test('a satellite constant is excluded entirely — no entry in the returned positions', () => {
    const positions = computeSDAwareLayout(saasModel(), { satelliteByConstantId: new Map([['c_staff', 'a_rescap']]) });
    expect(positions.c_staff).toBeUndefined();
    expect(positions.a_rescap).toBeDefined();
  });

  test('a model with no sub-models at all still lays out (one implicit ungrouped lane)', () => {
    const model = {
      stocks: [{ id: 's1' }], flows: [{ id: 'f1', sourceStockId: null, destStockId: 's1' }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [],
    };
    const positions = computeSDAwareLayout(model);
    expect(positions.s1).toBeDefined();
    expect(positions.f1).toBeDefined();
  });

  test('is deterministic — the same model produces byte-identical positions on repeat calls', () => {
    const model = saasModel();
    expect(computeSDAwareLayout(model)).toEqual(computeSDAwareLayout(model));
  });

  test('onlySubModelId recomputes just that lane, anchored at its existing position — every other lane untouched', () => {
    const model = saasModel();
    const existingPositions = {
      s_cust: { x: 5000, y: 5000 }, f_acq: { x: 5200, y: 5000 },
      s_backlog: { x: 0, y: 0 }, f_ticket: { x: 200, y: 0 }, a_rescap: { x: 100, y: -90 }, c_staff: { x: 100, y: -180 },
    };
    const positions = computeSDAwareLayout(model, { onlySubModelId: 'sm_growth', existingPositions });
    // Only sm_growth's members appear in the result.
    expect(Object.keys(positions).sort()).toEqual(['f_acq', 's_cust']);
    // Re-anchored near where it already was (5000ish), not relocated to the origin.
    expect(positions.s_cust.x).toBeGreaterThan(4000);
    expect(positions.s_cust.y).toBeGreaterThan(4000);
  });

  test('onlySubModelId for a sub-model with no members returns an empty result, not a crash', () => {
    const model = saasModel();
    expect(computeSDAwareLayout(model, { onlySubModelId: 'sm_nonexistent' })).toEqual({});
  });

  test('a lane with every member pinned contributes nothing to the result (nothing new to place)', () => {
    const model = saasModel();
    const allSupportIds = ['s_backlog', 'f_ticket', 'a_rescap', 'c_staff'];
    const positions = computeSDAwareLayout(model, { pinnedIds: new Set(allSupportIds) });
    for (const id of allSupportIds) expect(positions[id]).toBeUndefined();
    expect(positions.s_cust).toBeDefined(); // the other lane is unaffected
  });
});

describe('edgeCrossesLane', () => {
  test('true when both ends have a real, different subModelId', () => {
    expect(edgeCrossesLane('sm_a', 'sm_b')).toBe(true);
  });

  test('false when both ends share the same subModelId', () => {
    expect(edgeCrossesLane('sm_a', 'sm_a')).toBe(false);
  });

  test('false when either end has no subModelId at all', () => {
    expect(edgeCrossesLane(null, 'sm_b')).toBe(false);
    expect(edgeCrossesLane('sm_a', null)).toBe(false);
    expect(edgeCrossesLane(undefined, undefined)).toBe(false);
  });
});
