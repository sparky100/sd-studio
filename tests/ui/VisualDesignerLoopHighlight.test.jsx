import { describe, test, expect, beforeAll, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import VisualDesigner from '../../src/ui/visual-designer/VisualDesigner.jsx';
import { detectLoops } from '../../src/engine/loops.js';

beforeAll(() => { global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }; });
afterEach(() => { cleanup(); localStorage.clear(); });

// pop -> births -> pop is a loop; c (a stock nobody links to) isn't in it.
const model = {
  id: 'hl1',
  stocks: [{ id: 'pop', name: 'pop', initialEquation: '100' }, { id: 'c', name: 'other', initialEquation: '1' }],
  flows: [{ id: 'births', name: 'births', equation: 'pop * 0.1', sourceStockId: null, destStockId: 'pop' }],
  auxiliaries: [], constants: [], tableFunctions: [],
  causalLinks: [{ id: 'cl1', fromId: 'pop', toId: 'births', polarity: '+' }],
  graph: { nodes: { pop: { x: 0, y: 0 }, births: { x: -200, y: 0 }, c: { x: 300, y: 200 } }, edges: [] },
  experimentDefaults: {},
};

describe('highlightLoopId', () => {
  test('fades everything outside the picked loop', () => {
    const loop = detectLoops(model).reinforcing[0];
    const { container } = render(<VisualDesigner model={model} readOnly highlightLoopId={loop.stableId} />);
    const node = id => container.querySelector(`.react-flow__node[data-id="${id}"]`);
    expect(node('c').style.opacity).toBe('0.15');
    expect(node('pop').style.opacity).not.toBe('0.15');
  });

  test('picking a loop only fades; it adds no colour or glow to the loop', () => {
    const loop = detectLoops(model).reinforcing[0];
    const { container } = render(<VisualDesigner model={model} readOnly highlightLoopId={loop.stableId} />);
    const node = id => container.querySelector(`.react-flow__node[data-id="${id}"]`);
    expect(node('pop').style.filter || '').not.toContain('drop-shadow');
    expect(node('births').style.filter || '').not.toContain('drop-shadow');
  });

  test('without it, nothing is faded', () => {
    const { container } = render(<VisualDesigner model={model} readOnly />);
    expect(container.querySelector('.react-flow__node[data-id="c"]').style.opacity).not.toBe('0.15');
    expect(container.querySelector('.react-flow__node[data-id="pop"]').style.filter || '').not.toContain('drop-shadow');
  });
});

describe('selecting a variable with ghosts', () => {
  test('rings the primary and its ghosts without dimming anything', async () => {
    localStorage.setItem('sd.viewPrefs.hl1', JSON.stringify({ visibleTypes: ['stock', 'flow', 'auxiliary', 'constant', 'tableFunction'], showCausalLinks: true }));
    const { fireEvent } = await import('@testing-library/react');
    const m = {
      ...model,
      auxiliaries: [{ id: 'k', name: 'k', equation: 'pop' }],
      graph: { ...model.graph, nodes: { ...model.graph.nodes, k: { x: 100, y: 300 } }, ghosts: [{ id: 'g1', variableId: 'k', x: 400, y: 300 }] },
    };
    const { container } = render(<VisualDesigner model={m} onChange={() => {}} />);
    const node = id => container.querySelector(`.react-flow__node[data-id="${id}"]`);
    fireEvent.click(node('k'));
    expect(node('k').style.filter).toContain('drop-shadow');
    expect(node('ghost:g1').style.filter).toContain('drop-shadow');
    expect(node('c').style.opacity).not.toBe('0.15');
    expect(node('c').style.filter || '').not.toContain('drop-shadow');
  });
});
