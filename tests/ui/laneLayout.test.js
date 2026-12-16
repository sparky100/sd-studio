import { describe, test, expect } from 'vitest';
import { groupBySubModel, findStockFlowComponents, computeLaneOrder, heuristicLaneOrder, laneOrderCost, computeSDAwareLayout, edgeCrossesLane, computeStructureLaneLayout, rankLanes } from '../../src/ui/visual-designer/laneLayout.js';
import { SUBMODEL_PADDING, SUBMODEL_HEADER_HEIGHT, autoPosition } from '../../src/ui/visual-designer/nodeShapes.js';
import { chipRowExtent } from '../../src/ui/visual-designer/satellites.js';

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

  test('beyond the brute-force ceiling, a model with no cross-lane weight keeps the input order', () => {
    const lanes = Array.from({ length: 9 }, (_, i) => `lane${i}`);
    expect(computeLaneOrder(lanes, new Map())).toEqual(lanes);
  });
});

describe('computeLaneOrder — heuristic beyond 8 lanes', () => {
  // Deterministic pseudo-random weights (no Math.random), so every run
  // tests the same graphs.
  function seededWeights(lanes, seed, density = 0.35) {
    let state = seed;
    const next = () => { state = (state * 1103515245 + 12345) % 2147483648; return state / 2147483648; };
    const weights = new Map();
    for (let i = 0; i < lanes.length; i++) {
      for (let j = i + 1; j < lanes.length; j++) {
        if (next() < density) weights.set([lanes[i], lanes[j]].sort().join('|'), 1 + Math.floor(next() * 5));
      }
    }
    return weights;
  }
  const lanesOf = n => Array.from({ length: n }, (_, i) => `lane${String(i).padStart(2, '0')}`);

  test('recovers a chain declared in scrambled order', () => {
    // The ideal order is the chain c0-c1-...-c11; input order is scrambled.
    const chain = lanesOf(12);
    const weights = new Map(chain.slice(1).map((lane, i) => [[chain[i], lane].sort().join('|'), 3]));
    const scrambled = [0, 6, 2, 9, 4, 11, 1, 7, 3, 10, 5, 8].map(i => chain[i]);
    const order = computeLaneOrder(scrambled, weights);
    expect(laneOrderCost(order, weights)).toBe(laneOrderCost(chain, weights));
    expect(laneOrderCost(order, weights)).toBeLessThan(laneOrderCost(scrambled, weights));
  });

  // 25 graphs × the brute-force optimum each. ~2–3 s on an idle machine, so
  // the default 5 s limit made this the test that failed first whenever the
  // suite ran under load; the bound is raised rather than the check weakened.
  test('matches the brute-force optimum on graphs small enough to check exactly', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const n = 4 + (seed % 5); // 4-8 lanes, inside the brute-force range
      const lanes = lanesOf(n);
      const weights = seededWeights(lanes, seed);
      const exact = laneOrderCost(computeLaneOrder(lanes, weights), weights);
      expect(laneOrderCost(heuristicLaneOrder(lanes, weights), weights)).toBe(exact);
    }
  }, 30000);

  test('is never worse than the input order and always returns every lane once', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const lanes = lanesOf(9 + seed % 12);
      const weights = seededWeights(lanes, seed);
      const order = computeLaneOrder(lanes, weights);
      expect([...order].sort()).toEqual([...lanes].sort());
      expect(laneOrderCost(order, weights)).toBeLessThanOrEqual(laneOrderCost(lanes, weights));
    }
  });

  test('is deterministic: the same input always gives the same order', () => {
    const lanes = lanesOf(15);
    const weights = seededWeights(lanes, 7);
    expect(computeLaneOrder(lanes, weights)).toEqual(computeLaneOrder(lanes, weights));
  });

  test('stays fast on 30 lanes', () => {
    const lanes = lanesOf(30);
    const weights = seededWeights(lanes, 3, 0.2);
    const started = performance.now();
    computeLaneOrder(lanes, weights);
    expect(performance.now() - started).toBeLessThan(500);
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

describe('spacing amendments (ADR-030)', () => {
  function chainModel() {
    return {
      stocks: [{ id: 's1', subModelId: 'sm' }],
      flows: [{ id: 'f1', sourceStockId: null, destStockId: 's1', subModelId: 'sm' }],
      auxiliaries: [
        { id: 'a1', equation: 's1', subModelId: 'sm' },
        { id: 'a2', equation: 'a1', subModelId: 'sm' },
      ],
      constants: [], tableFunctions: [],
      causalLinks: [{ id: 'cl1', fromId: 's1', toId: 'a1' }, { id: 'cl2', fromId: 'a1', toId: 'a2' }],
      subModels: [{ id: 'sm', name: 'Lane' }],
    };
  }

  test('vertical clearance between successive aux rank bands is at least 60px (default 84px circles)', () => {
    const positions = computeSDAwareLayout(chainModel());
    const auxHeight = 84; // NODE_SHAPES.auxiliary diameter
    const spineTop = Math.min(positions.s1.y, positions.f1.y);
    // a1 (rank 1, fed by the spine) sits above the spine; a2 (rank 2, fed
    // by a1) sits above a1. Edge-to-edge clearance, not just center
    // distance — the old flat AUX_RANK_STEP left only ~26px here.
    expect(spineTop - (positions.a1.y + auxHeight)).toBeGreaterThanOrEqual(60);
    expect(positions.a1.y - (positions.a2.y + auxHeight)).toBeGreaterThanOrEqual(60);
  });

  test('table functions are positioned, rank alongside auxiliaries, and mixed-width horizontal clearance holds', () => {
    const model = {
      stocks: [{ id: 's1', subModelId: 'sm' }],
      flows: [{ id: 'f1', sourceStockId: null, destStockId: 's1', subModelId: 'sm' }],
      auxiliaries: [{ id: 'a1', equation: 's1', subModelId: 'sm' }],
      tableFunctions: [{ id: 'tf1', subModelId: 'sm' }],
      constants: [],
      causalLinks: [{ id: 'cl1', fromId: 's1', toId: 'a1' }, { id: 'cl2', fromId: 's1', toId: 'tf1' }],
      subModels: [{ id: 'sm', name: 'Lane' }],
    };
    const positions = computeSDAwareLayout(model);
    // Previously omitted from layoutOneLane entirely — this alone is the
    // regression fix; everything below only matters once it's positioned.
    expect(positions.tf1).toBeDefined();
    expect(Number.isFinite(positions.tf1.x)).toBe(true);
    expect(Number.isFinite(positions.tf1.y)).toBe(true);
    // Both a1 and tf1 are fed only by the spine, so both land at rank 1 —
    // same band, same y.
    expect(positions.tf1.y).toBe(positions.a1.y);
    // Edge-to-edge horizontal clearance for a 84px auxiliary next to a 76px
    // table function — the pre-fix half-width formula was only correct
    // when same-rank siblings shared one width.
    const auxWidth = 84, tfWidth = 76;
    const a1Left = positions.a1.x, a1Right = a1Left + auxWidth;
    const tfLeft = positions.tf1.x, tfRight = tfLeft + tfWidth;
    const gap = a1Left < tfLeft ? tfLeft - a1Right : a1Left - tfRight;
    expect(gap).toBeGreaterThanOrEqual(60);
  });

  test('a docked satellite chip row on a spine member is reserved — it pushes the next stacked lane down', () => {
    // hasConstant/dock control two INDEPENDENT things on purpose: whether
    // c1 exists as a model.constants row at all (if it does and isn't
    // excluded, it lays out as its own outer-rank free node and would
    // confound this comparison with an extra rank, not just a chip row),
    // and whether it's additionally excluded via satelliteByConstantId
    // (docked as a chip instead). The isolated "without" case has no c1 at
    // all; "withChip" has c1 present but docked, so its only effect on
    // layout is the chip-row reservation on its consumer, f1.
    function twoLaneModel(hasConstant) {
      return {
        stocks: [{ id: 's1', subModelId: 'top' }, { id: 's2', subModelId: 'bottom' }],
        flows: [
          { id: 'f1', sourceStockId: null, destStockId: 's1', subModelId: 'top' },
          { id: 'f2', sourceStockId: null, destStockId: 's2', subModelId: 'bottom' },
        ],
        auxiliaries: [], constants: hasConstant ? [{ id: 'c1', subModelId: 'top' }] : [], tableFunctions: [],
        causalLinks: [],
        subModels: [{ id: 'top', name: 'Top' }, { id: 'bottom', name: 'Bottom' }],
      };
    }
    // No cross-lane weight at all here (zero causal links/cross-lane pipes)
    // — computeLaneOrder's cost is 0 for every permutation, so ties never
    // beat the initial (input) order and 'top' stays stacked above
    // 'bottom', deterministically.
    const without = computeSDAwareLayout(twoLaneModel(false));
    const withChip = computeSDAwareLayout(twoLaneModel(true), { satelliteByConstantId: new Map([['c1', 'f1']]) });
    const dy = withChip.s2.y - without.s2.y;
    // f1 (an 88x64 flow, 2G3 -- was an 84px circle) is 'top' lane's bottom-bound-determining spine
    // member; docking one chip under it grows the lane's bounds by exactly
    // chipRowExtent(1).height, which is passed straight through to how far
    // 'bottom' is pushed down (its own internal layout is unaffected).
    expect(dy).toBeCloseTo(chipRowExtent(1).height, 5);
  });

  test('two real (sub-model-registered) lanes render with LANE_BORDER_GAP between their container borders', () => {
    const model = {
      stocks: [{ id: 's1', subModelId: 'top' }, { id: 's2', subModelId: 'bottom' }],
      flows: [
        { id: 'f1', sourceStockId: null, destStockId: 's1', subModelId: 'top' },
        { id: 'f2', sourceStockId: null, destStockId: 's2', subModelId: 'bottom' },
      ],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [],
      subModels: [{ id: 'top', name: 'Top' }, { id: 'bottom', name: 'Bottom' }],
    };
    const positions = computeSDAwareLayout(model);
    const topBottom = Math.max(positions.s1.y + 65, positions.f1.y + 76); // stock 65, flow 76 (measured Dec 2026)
    const bottomTop = Math.min(positions.s2.y, positions.f2.y);
    const memberGap = bottomTop - topBottom;
    // A container's own border sits SUBMODEL_PADDING outside its members'
    // bounds on the trailing edge, plus SUBMODEL_HEADER_HEIGHT further out
    // on the leading edge of whichever lane draws below — subtracting that
    // chrome back out of the raw member-bounds gap is what the rendered
    // border-to-border gap actually is (ADR-030); this is the number the
    // canvas needs to visibly read as "well separated", not memberGap
    // itself.
    const renderedBorderGap = memberGap - SUBMODEL_PADDING * 2 - SUBMODEL_HEADER_HEIGHT;
    expect(renderedBorderGap).toBeCloseTo(48, 5);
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

// The Stocks & flows diagram's tidy used to be one dagre pass over every
// stock and flow, ignoring sub-models, so their boxes overlapped.
describe('computeStructureLaneLayout', () => {
  const twoSubModels = {
    subModels: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }],
    stocks: [
      { id: 'a1', name: 'a1', subModelId: 'A' }, { id: 'a2', name: 'a2', subModelId: 'A' },
      { id: 'b1', name: 'b1', subModelId: 'B' }, { id: 'b2', name: 'b2', subModelId: 'B' },
    ],
    flows: [
      { id: 'fa', name: 'fa', subModelId: 'A', sourceStockId: 'a1', destStockId: 'a2' },
      { id: 'fb', name: 'fb', subModelId: 'B', sourceStockId: 'b1', destStockId: 'b2' },
    ],
    auxiliaries: [{ id: 'x', name: 'x', subModelId: 'A' }],
    constants: [{ id: 'c', name: 'c', subModelId: 'B' }],
    tableFunctions: [],
    causalLinks: [{ id: 'l1', fromId: 'a2', toId: 'fb' }, { id: 'l2', fromId: 'x', toId: 'fa' }],
    graph: { nodes: {} },
  };
  const yRange = (pos, ids) => [Math.min(...ids.map(id => pos[id].y)), Math.max(...ids.map(id => pos[id].y))];

  test('places only stocks and flows, each sub-model in its own band', () => {
    const pos = computeStructureLaneLayout(twoSubModels);
    expect(Object.keys(pos).sort()).toEqual(['a1', 'a2', 'b1', 'b2', 'fa', 'fb']);
    const [aTop, aBottom] = yRange(pos, ['a1', 'a2', 'fa']);
    const [bTop, bBottom] = yRange(pos, ['b1', 'b2', 'fb']);
    expect(aBottom < bTop || bBottom < aTop).toBe(true);
  });

  test('leaves pinned stocks and flows out', () => {
    const pos = computeStructureLaneLayout(twoSubModels, { pinnedIds: new Set(['a1']) });
    expect(pos.a1).toBeUndefined();
    expect(pos.a2).toBeDefined();
  });

  test('with a sub-model hidden, tidies the shown one in place and leaves the hidden one alone', () => {
    const existingPositions = { a1: { x: 1000, y: 2000 }, a2: { x: 1300, y: 2000 }, fa: { x: 1150, y: 2000 }, b1: { x: 0, y: 0 }, b2: { x: 9, y: 9 }, fb: { x: 5, y: 5 } };
    const pos = computeStructureLaneLayout(twoSubModels, { existingPositions, hiddenSubModelIds: new Set(['B']) });
    expect(Object.keys(pos).sort()).toEqual(['a1', 'a2', 'fa']);
    expect(Math.min(...['a1', 'a2', 'fa'].map(id => pos[id].x))).toBeGreaterThanOrEqual(1000 - 1);
    expect(Math.min(...['a1', 'a2', 'fa'].map(id => pos[id].y))).toBeGreaterThanOrEqual(2000 - 1);
  });

  test('onlySubModelId tidies just that lane in place, whether or not any sub-models are hidden', () => {
    const existingPositions = { a1: { x: 1000, y: 2000 }, a2: { x: 1300, y: 2000 }, fa: { x: 1150, y: 2000 }, b1: { x: 50, y: 60 }, b2: { x: 350, y: 60 }, fb: { x: 200, y: 60 } };
    // No hiddenSubModelIds at all — before the passthrough was added this
    // fell through to the whole-diagram tidy (lane B got laid out too).
    const pos = computeStructureLaneLayout(twoSubModels, { existingPositions, onlySubModelId: 'A' });
    expect(Object.keys(pos).sort()).toEqual(['a1', 'a2', 'fa']);
    expect(Math.min(...['a1', 'a2', 'fa'].map(id => pos[id].x))).toBeCloseTo(1000, 6);
    expect(Math.min(...['a1', 'a2', 'fa'].map(id => pos[id].y))).toBeCloseTo(2000, 6);
  });

  test('a whole tidy with nothing hidden keeps the drawn top-left — the model re-arranges instead of jumping to the origin', () => {
    // Lanes deliberately far apart: the tidy must pull them together (real
    // re-arrangement) while the overall top-left stays exactly where both
    // lanes currently render. stackLanesVertically's raw output starts at
    // its own origin, so without the anchor the min below would land near
    // (0, 0) and the whole diagram would visibly relocate.
    const existingPositions = {
      a1: { x: 7000, y: 6500 }, a2: { x: 7300, y: 6500 }, fa: { x: 7150, y: 6500 },
      b1: { x: 5000, y: 5000 }, b2: { x: 5300, y: 5000 }, fb: { x: 5150, y: 5000 },
    };
    const ids = Object.keys(existingPositions);
    const pos = computeStructureLaneLayout(twoSubModels, { existingPositions });
    expect(Object.keys(pos).sort()).toEqual(ids.slice().sort());
    const minAfter = { x: Math.min(...ids.map(id => pos[id].x)), y: Math.min(...ids.map(id => pos[id].y)) };
    expect(minAfter.x).toBeCloseTo(5000, 6);
    expect(minAfter.y).toBeCloseTo(5000, 6);
    // the far lane was pulled in — the anchor translates, it is not a no-op
    expect(pos.a1.y).toBeLessThan(6500 - 300);
  });
});

describe('a whole-model tidy in the Full diagram keeps the drawn top-left too', () => {
  test('two far-apart lanes stack next to each other without relocating the diagram', () => {
    const model = {
      stocks: [{ id: 's1', subModelId: 'top' }, { id: 's2', subModelId: 'bottom' }],
      flows: [
        { id: 'f1', sourceStockId: null, destStockId: 's1', subModelId: 'top' },
        { id: 'f2', sourceStockId: null, destStockId: 's2', subModelId: 'bottom' },
      ],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [],
      subModels: [{ id: 'top', name: 'Top' }, { id: 'bottom', name: 'Bottom' }],
    };
    const existingPositions = {
      s2: { x: 5000, y: 4000 }, f2: { x: 5200, y: 4000 },
      s1: { x: 9000, y: 7000 }, f1: { x: 9200, y: 7000 },
    };
    const ids = Object.keys(existingPositions);
    const pos = computeSDAwareLayout(model, { existingPositions });
    expect(Object.keys(pos).sort()).toEqual(ids.slice().sort());
    const minAfter = { x: Math.min(...ids.map(id => pos[id].x)), y: Math.min(...ids.map(id => pos[id].y)) };
    expect(minAfter.x).toBeCloseTo(5000, 6);
    expect(minAfter.y).toBeCloseTo(4000, 6);
    // the two lanes were 3000px apart and are now one stacked block
    expect(Math.abs(pos.s1.y - pos.s2.y)).toBeLessThan(1000);
  });

  test('a member missing from existingPositions anchors on the same fallback the build draws it at', () => {
    const model = {
      stocks: [{ id: 's1', subModelId: 'sm' }],
      flows: [{ id: 'f1', sourceStockId: null, destStockId: 's1', subModelId: 'sm' }],
      auxiliaries: [{ id: 'a1', equation: 's1', subModelId: 'sm' }],
      constants: [], tableFunctions: [],
      causalLinks: [{ id: 'cl1', fromId: 's1', toId: 'a1' }],
      subModels: [{ id: 'sm', name: 'Lane' }],
    };
    // a1 has no stored entry — it renders at autoPosition('auxiliary', 0)
    // on canvas, so the anchor has to include that fallback point too (a
    // stored-map-only anchor would aim at (800, 900) while the drawn box
    // starts further left/up, and the model would still jump).
    const existingPositions = { s1: { x: 800, y: 900 }, f1: { x: 1000, y: 900 } };
    const fallbackA1 = autoPosition('auxiliary', 0);
    const pos = computeSDAwareLayout(model, { existingPositions });
    const minAfter = { x: Math.min(pos.s1.x, pos.f1.x, pos.a1.x), y: Math.min(pos.s1.y, pos.f1.y, pos.a1.y) };
    expect(minAfter.x).toBeCloseTo(Math.min(800, 1000, fallbackA1.x), 6);
    expect(minAfter.y).toBeCloseTo(Math.min(900, 900, fallbackA1.y), 6);
  });
});


test('Stocks & flows tidy leaves the unassigned lane alone when Only hides it', () => {
  const m = {
    stocks: [{ id: 'selected', subModelId: 'A' }, { id: 'other', subModelId: 'B' }, { id: 'unassigned' }],
    flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [],
    subModels: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }],
    graph: { nodes: { selected: { x: 100, y: 200 }, other: { x: 900, y: 500 }, unassigned: { x: 1300, y: 800 } } },
  };
  const before = structuredClone(m);
  const positions = computeStructureLaneLayout(m, { hiddenSubModelIds: new Set(['B', null]), existingPositions: m.graph.nodes });
  expect(Object.keys(positions)).toEqual(['selected']);
  expect(m).toEqual(before);
});

describe('preferred sub-model order (layout hints, A1)', () => {
  // Lanes a, b, c. Only the a-c pair is connected, so the cheapest orders
  // put a and c next to each other, in either direction, and b can go at
  // either end at equal cost: that is the tie a preferred order decides.
  const weights = new Map([['a|c', 5]]);

  test('a preferred order breaks ties between equally cheap orders', () => {
    expect(computeLaneOrder(['a', 'b', 'c'], weights, ['b', 'a', 'c'])).toEqual(['b', 'a', 'c']);
    expect(computeLaneOrder(['a', 'b', 'c'], weights, ['c', 'a', 'b'])).toEqual(['c', 'a', 'b']);
  });

  test('a preferred order never makes the lanes cost more', () => {
    const order = computeLaneOrder(['a', 'b', 'c'], weights, ['c', 'b', 'a']);
    expect(laneOrderCost(order, weights)).toBe(laneOrderCost(computeLaneOrder(['a', 'b', 'c'], weights), weights));
  });

  test('without a preferred order the result is unchanged', () => {
    expect(computeLaneOrder(['a', 'b', 'c'], weights, null)).toEqual(computeLaneOrder(['a', 'b', 'c'], weights));
  });

  test('ids the preferred order does not name keep their input order at the end', () => {
    expect(computeLaneOrder(['a', 'b', 'c', 'x'], new Map(), ['x'])).toEqual(['x', 'a', 'b', 'c']);
  });

  test('above the brute-force limit, the preferred order seeds the heuristic and is never worse than it', () => {
    const lanes = Array.from({ length: 10 }, (_, i) => `L${i}`);
    const w = new Map([['L0|L9', 4], ['L2|L7', 3]]);
    const preferred = [...lanes].reverse();
    const order = computeLaneOrder(lanes, w, preferred);
    expect([...order].sort()).toEqual([...lanes].sort());
    expect(laneOrderCost(order, w)).toBeLessThanOrEqual(laneOrderCost(rankLanes(lanes, preferred), w));
    expect(computeLaneOrder(lanes, w, preferred)).toEqual(order);
  });
});
