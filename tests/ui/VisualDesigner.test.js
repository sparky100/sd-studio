import { describe, test, expect } from 'vitest';
import { buildGraphFromModel, computeSectorFiltered, computeScrubValues } from '../../src/ui/visual-designer/VisualDesigner.jsx';

const baseModel = {
  stocks: [
    { id: 's1', name: 'Population', units: 'people', initialEquation: '1000' },
    { id: 's2', name: 'Resources', units: 'units', initialEquation: '500' },
  ],
  flows: [
    { id: 'f1', name: 'growth', units: '', equation: '0.1*Population', sourceStockId: null, destStockId: 's1', biflow: false },
  ],
  auxiliaries: [{ id: 'a1', name: 'rate', units: '', equation: '0.1' }],
  constants: [], tableFunctions: [], causalLinks: [],
  graph: { nodes: {}, edges: [] },
  experimentDefaults: {},
};

describe('buildGraphFromModel', () => {
  test('2 stocks + 1 flow + 1 aux → 4 nodes', () => {
    const { nodes } = buildGraphFromModel(baseModel);
    expect(nodes.length).toBe(4);
  });

  test('stock without graph.nodes entry gets non-zero auto position', () => {
    const { nodes } = buildGraphFromModel(baseModel);
    const stockNode = nodes.find(n => n.id === 's1');
    expect(stockNode).toBeDefined();
    expect(typeof stockNode.position.x).toBe('number');
    expect(typeof stockNode.position.y).toBe('number');
    expect(stockNode.position.y).toBeGreaterThan(0);
  });

  test('node with graph.nodes entry uses stored position', () => {
    const modelWithPos = { ...baseModel, graph: { nodes: { s1: { x: 300, y: 150 } }, edges: [] } };
    const { nodes } = buildGraphFromModel(modelWithPos);
    const s1 = nodes.find(n => n.id === 's1');
    expect(s1.position.x).toBe(300);
    expect(s1.position.y).toBe(150);
  });
});

describe('computeSectorFiltered', () => {
  const model = {
    stocks: [{ id: 's1', name: 'S', sectorId: 'prod' }, { id: 's2', name: 'S2', sectorId: 'hr' }],
    flows: [{ id: 'f1', name: 'F', sectorId: 'prod' }],
    auxiliaries: [{ id: 'a1', name: 'A' }], // no sector
    constants: [],
  };

  test('no active sector filter → empty set (nothing dimmed)', () => {
    expect(computeSectorFiltered(model, null)).toEqual(new Set());
  });

  test('dims every variable NOT in the active sector, including unsectored ones', () => {
    const result = computeSectorFiltered(model, 'prod');
    expect(result).toEqual(new Set(['s2', 'a1']));
  });

  test('members of the active sector are never dimmed', () => {
    const result = computeSectorFiltered(model, 'prod');
    expect(result.has('s1')).toBe(false);
    expect(result.has('f1')).toBe(false);
  });
});

describe('computeScrubValues', () => {
  test('reads the value at the given index for each output', () => {
    const result = { timeSeries: { s1: [10, 20, 30], f1: [1, 2, 3] } };
    expect(computeScrubValues(result, 1)).toEqual({ s1: 20, f1: 2 });
  });

  test('no simulationResult returns an empty object', () => {
    expect(computeScrubValues(null, 0)).toEqual({});
  });

  test('skips subscripted (array) outputs rather than guessing a display value', () => {
    const result = { timeSeries: { s1: [10, 20], arr: [{ East: 1 }, { East: 2 }] } };
    expect(computeScrubValues(result, 1)).toEqual({ s1: 20 });
  });

  test('an out-of-range index yields no entry for that variable', () => {
    const result = { timeSeries: { s1: [10, 20] } };
    expect(computeScrubValues(result, 5)).toEqual({});
  });
});
