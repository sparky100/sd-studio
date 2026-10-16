import { describe, test, expect, beforeAll, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import VisualDesigner from '../../src/ui/visual-designer/VisualDesigner.jsx';

beforeAll(() => { global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }; });
afterEach(() => { cleanup(); localStorage.clear(); });

const model = {
  id: 'sub1',
  stocks: [
    { id: 's1', name: 'reserves', initialEquation: '100', subscripts: ['region'] },
    { id: 's2', name: 'inventory', initialEquation: '1400' },
  ],
  flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [],
  subscriptRanges: [{ id: 'region', name: 'Region', elements: ['NA', 'EU'] }],
  graph: { nodes: { s1: { x: 0, y: 0 }, s2: { x: 300, y: 0 } }, edges: [] },
  experimentDefaults: {},
};
const result = { timeAxis: [0, 1], timeSeries: { s1: [{ NA: 62, EU: 623 }, { NA: 60, EU: 600 }], s2: [1400, 1332] } };

describe('Run canvas values for subscripted variables', () => {
  test('a subscripted stock shows its live range across elements, a scalar one its number', () => {
    const { container } = render(<VisualDesigner model={model} readOnly simulationResult={result} scrubIndex={0} />);
    const badge = id => container.querySelector(`.react-flow__node[data-id="${id}"] [data-testid="node-value"]`);
    expect(badge('s1').textContent).toBe('62–623');
    expect(badge('s1').getAttribute('title')).toBe('NA: 62\nEU: 623');
    expect(badge('s2').textContent).toBe('1400');
  });
});
