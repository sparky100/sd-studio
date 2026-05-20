import { describe, test, expect } from 'vitest';
import { buildGraphFromModel } from '../../src/ui/visual-designer/VisualDesigner.jsx';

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
