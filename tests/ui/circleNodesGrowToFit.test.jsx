import { describe, test, expect, beforeAll, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import VisualDesigner from '../../src/ui/visual-designer/VisualDesigner.jsx';

beforeAll(() => {
  // @xyflow/react measures nodes via ResizeObserver, which jsdom doesn't
  // implement — a no-op stub is enough for a render-only smoke test.
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(cleanup);

// One of each circle-shaped kind, each carrying a long enough name that,
// before this fix, would overflow past its fixed-diameter circle. Flow is
// visible by default (visibleTypes starts as {stock, flow}); auxiliary,
// constant, and tableFunction need widening via VariableExplorer's kind
// icons first (see showAllKinds below), same as any other test exercising
// their canvas rendering.
const LONG_NAME = 'Adequacy of the Ecosystem to Support Continued Growth';
const model = {
  stocks: [{ id: 's1', name: 'reservoir', units: '', initialEquation: '100' }],
  flows: [{ id: 'f1', name: LONG_NAME, units: '', equation: '0.1', sourceStockId: 's1', destStockId: null, biflow: false }],
  auxiliaries: [{ id: 'a1', name: LONG_NAME, units: '', equation: '0.1' }],
  constants: [{ id: 'c1', name: LONG_NAME, units: '', value: 200 }],
  tableFunctions: [{ id: 'tf1', name: LONG_NAME, units: '', points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }],
  causalLinks: [], graph: { nodes: {}, edges: [] },
  experimentDefaults: {},
};

function showAllKinds(container) {
  fireEvent.click(container.querySelector('[title="Show Calculations on canvas"]'));
  fireEvent.click(container.querySelector('[title="Show Constants on canvas"]'));
  fireEvent.click(container.querySelector('[title="Show Lookup Curves on canvas"]'));
}

function circleWrapper(container, nodeId) {
  // The outer, borderRadius:'50%' div is the node's own top-level element
  // (the first/only child React Flow itself wraps around it inside
  // .react-flow__node) -- data-id is React Flow's own attribute on that
  // wrapper, so the circle div is its first element child.
  return container.querySelector(`.react-flow__node[data-id="${nodeId}"] > div`);
}

describe('Circle-shaped nodes grow to fit a long name instead of overflowing', () => {
  test('each kind sets minHeight (not a fixed height) on its circle, so a long wrapped name grows the box instead of overflowing it', () => {
    const { container } = render(<VisualDesigner model={model} />);
    showAllKinds(container);
    const expectations = [
      { id: 'f1', diameter: '84px' },  // flow
      { id: 'a1', diameter: '84px' },  // auxiliary
      { id: 'c1', diameter: '76px' },  // constant
      { id: 'tf1', diameter: '76px' }, // tableFunction
    ];
    for (const { id, diameter } of expectations) {
      const el = circleWrapper(container, id);
      expect(el).toBeTruthy();
      expect(el.style.minHeight).toBe(diameter);
      expect(el.style.height).toBe(''); // not a fixed height -- would prevent growth
    }
  });

  test('each kind still renders its full (long) name in the DOM, not silently dropped', () => {
    const { container, getAllByText } = render(<VisualDesigner model={model} />);
    showAllKinds(container);
    // getAllByText, not getByText -- all four nodes share the exact same
    // LONG_NAME text, so there are at least 4 matches (VariableExplorer's
    // own list row for each also shows it once widened into view, so the
    // exact count depends on incidental panel structure, not what this
    // test actually checks -- that the name isn't truncated/dropped).
    expect(getAllByText(LONG_NAME).length).toBeGreaterThanOrEqual(4);
  });

  test('a pathologically long name (150+ chars) still renders without throwing', () => {
    const pathological = 'A'.repeat(160);
    const longModel = { ...model, auxiliaries: [{ id: 'a1', name: pathological, units: '', equation: '0.1' }] };
    expect(() => {
      const { container } = render(<VisualDesigner model={longModel} />);
      showAllKinds(container);
    }).not.toThrow();
  });
});
