import { describe, test, expect, beforeAll, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import VisualDesigner, { structurePositionMapKey, seedStructureLayout } from '../../src/ui/visual-designer/VisualDesigner.jsx';
import { selectDiagram, currentDiagram, viewCheckbox, viewTrigger } from './viewMenuHelpers.js';

beforeAll(() => {
  // @xyflow/react measures nodes via ResizeObserver, which jsdom doesn't
  // implement — a no-op stub is enough for a render-only smoke test.
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => { cleanup(); localStorage.clear(); });

function setMobile(isMobile) {
  window.matchMedia = query => ({
    matches: query.includes('max-width') ? isMobile : false,
    media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  });
}

// One flow whose equation references a hidden auxiliary via an auto-synced
// causal link — enough to exercise both the stock/flow filter and the
// causal-link overlay without needing a full model. Mirrors the fixture in
// VisualDesignerReadOnly.test.jsx.
const model = {
  stocks: [{ id: 's1', name: 'reservoir', units: '', initialEquation: '100' }],
  flows: [{ id: 'f1', name: 'outflow', units: '', equation: 'reservoir * rate', sourceStockId: 's1', destStockId: null, biflow: false }],
  auxiliaries: [{ id: 'a1', name: 'rate', units: '', equation: '0.1' }],
  constants: [{ id: 'c1', name: 'cap', units: '', value: 200 }],
  tableFunctions: [], causalLinks: [{ id: 'cl1', fromId: 'a1', toId: 'f1', polarity: '+' }],
  graph: { nodes: {}, edges: [] },
  experimentDefaults: {},
};

// Same fixture, pre-seeded with an Amounts+Flows layout — used by tests
// that need to start from an already-seeded model rather than exercising
// the one-time seed itself.
const seededModel = {
  ...model,
  graph: { ...model.graph, structureNodes: { s1: { x: 10, y: 20 }, f1: { x: 210, y: 20 } } },
};

describe('structurePositionMapKey', () => {
  test('routes stock/flow drags to structureNodes only while Amounts+Flows view is active', () => {
    expect(structurePositionMapKey('stock', true)).toBe('structureNodes');
    expect(structurePositionMapKey('flow', true)).toBe('structureNodes');
    expect(structurePositionMapKey('stock', false)).toBe('nodes');
    expect(structurePositionMapKey('flow', false)).toBe('nodes');
  });

  test('every other kind always routes to nodes, even while active', () => {
    expect(structurePositionMapKey('auxiliary', true)).toBe('nodes');
    expect(structurePositionMapKey('constant', true)).toBe('nodes');
    expect(structurePositionMapKey('tableFunction', true)).toBe('nodes');
    expect(structurePositionMapKey('annotation', true)).toBe('nodes');
  });
});

describe('seedStructureLayout', () => {
  test('returns null when the model already has a structureNodes layout', () => {
    expect(seedStructureLayout(seededModel)).toBeNull();
  });

  test('returns null when the model has no stock or flow', () => {
    const empty = { stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], graph: {}, experimentDefaults: {} };
    expect(seedStructureLayout(empty)).toBeNull();
  });

  test('returns a position for every stock and flow on a fresh model', () => {
    const seeded = seedStructureLayout(model);
    expect(seeded).toBeTruthy();
    expect(Object.keys(seeded).sort()).toEqual(['f1', 's1']);
    expect(typeof seeded.s1.x).toBe('number');
    expect(typeof seeded.s1.y).toBe('number');
  });
});

// The Full / Stocks & flows diagram choice now lives in the canvas View menu
// (ViewMenu.jsx), alongside the kind checkboxes and overlays — see
// viewMenuHelpers.js for how these tests drive it.
describe('Design canvas Stocks & flows diagram (View menu)', () => {
  test('shows only stocks + flows, restoring exactly whatever per-kind visibility was set before, with no extra clicks', () => {
    setMobile(false);
    const { container } = render(<VisualDesigner model={seededModel} />);
    // Widen visibility to include Auxiliaries first, same as a user who'd
    // already opted into seeing them on canvas.
    fireEvent.click(viewCheckbox('Auxiliaries'));
    expect(container.textContent).toMatch(/AUX/);

    selectDiagram('Stocks & flows');
    expect(container.textContent).toMatch(/STOCK/);
    // 2G3: FlowNode has no "FLOW" text badge — assert via node id.
    expect(container.querySelector('.react-flow__node[data-id="f1"]')).toBeTruthy();
    expect(container.textContent).not.toMatch(/AUX/); // forced down to the backbone

    selectDiagram('Full'); // switch back
    expect(container.textContent).toMatch(/AUX/); // restored exactly, no extra clicks
  });

  // Regression guard for the "scattered layout" bug — a model that's NEVER
  // had this diagram opened (no graph.structureNodes yet) must auto-tidy the
  // first time, and that one-time tidy must persist via onChange.
  test('first switch to Stocks & flows on an unseeded model auto-tidies and persists via onChange exactly once', () => {
    setMobile(false);
    const scatteredModel = {
      ...model,
      graph: { nodes: { s1: { x: 0, y: 0 }, f1: { x: 4000, y: 4000 } }, edges: [] },
    };
    const onChange = vi.fn();
    const { container } = render(<VisualDesigner model={scatteredModel} onChange={onChange} />);
    selectDiagram('Stocks & flows');
    expect(container.textContent).toMatch(/STOCK/);
    expect(container.querySelector('.react-flow__node[data-id="f1"]')).toBeTruthy();
    expect(onChange).toHaveBeenCalledTimes(1);
    const patched = onChange.mock.calls[0][0];
    expect(Object.keys(patched.graph.structureNodes).sort()).toEqual(['f1', 's1']);
    // The seed never touches graph.nodes — the Full diagram's own layout is
    // untouched by switching into Stocks & flows.
    expect(patched.graph.nodes).toEqual(scatteredModel.graph.nodes);
  });

  test('switching to Stocks & flows on an already-seeded model does not call onChange', () => {
    setMobile(false);
    const onChange = vi.fn();
    render(<VisualDesigner model={seededModel} onChange={onChange} />);
    selectDiagram('Stocks & flows');
    expect(onChange).not.toHaveBeenCalled();
  });

  test('does not force the causal-link overlay on in Stocks & flows — it follows the View menu checkbox', () => {
    setMobile(false);
    render(<VisualDesigner model={seededModel} />);
    expect(viewCheckbox(/Causal links/).checked).toBe(false);
    selectDiagram('Stocks & flows');
    expect(viewCheckbox(/Causal links/).checked).toBe(false); // not forced on
    selectDiagram('Full');
    expect(viewCheckbox(/Causal links/).checked).toBe(false); // still whatever it already was
  });

  test('nodes are draggable in both diagrams — the Controls lock/unlock button stays visible', () => {
    setMobile(false);
    const { container } = render(<VisualDesigner model={seededModel} />);
    expect(container.querySelector('.react-flow__controls-interactive')).toBeTruthy();
    selectDiagram('Stocks & flows');
    expect(container.querySelector('.react-flow__controls-interactive')).toBeTruthy();
  });

  // User report: "when I switch to the run view diagram it takes the last
  // view I was on in design" — the readOnly Run diagram has the same View
  // menu and its own independent, per-model remembered settings.
  test('the View menu IS present and functional in readOnly Run', () => {
    setMobile(false);
    render(<VisualDesigner model={seededModel} readOnly />);
    expect(currentDiagram()).toBe('Full');
    selectDiagram('Stocks & flows');
    expect(currentDiagram()).toBe('Stocks & flows');
  });

  describe('readOnly Run has its own, independent view prefs', () => {
    const idModel = { ...seededModel, id: 'm1' };

    test("switching it in readOnly does not change Design's own saved choice for the same model", () => {
      setMobile(false);
      const { unmount } = render(<VisualDesigner model={idModel} readOnly />);
      selectDiagram('Stocks & flows');
      unmount();
      render(<VisualDesigner model={idModel} />);
      expect(currentDiagram()).toBe('Full');
    });

    test("switching Design's own choice does not change readOnly's independent pref for the same model", () => {
      setMobile(false);
      const { unmount } = render(<VisualDesigner model={idModel} onChange={vi.fn()} />);
      selectDiagram('Stocks & flows');
      unmount();
      render(<VisualDesigner model={idModel} readOnly />);
      expect(currentDiagram()).toBe('Full');
    });

    test('readOnly remembers its own choice across remounts, per model', () => {
      setMobile(false);
      const { unmount } = render(<VisualDesigner model={idModel} readOnly />);
      selectDiagram('Stocks & flows');
      unmount();
      render(<VisualDesigner model={idModel} readOnly />);
      expect(currentDiagram()).toBe('Stocks & flows');
    });

    test('causal links and loop labels are independent between Design and Run too', () => {
      setMobile(false);
      const { unmount } = render(<VisualDesigner model={idModel} />);
      fireEvent.click(viewCheckbox(/Causal links/));
      expect(viewCheckbox(/Causal links/).checked).toBe(true);
      unmount();
      render(<VisualDesigner model={idModel} readOnly />);
      expect(viewCheckbox(/Causal links/).checked).toBe(false);
    });
  });

  test('in Stocks & flows the kind checkboxes are disabled; Full keeps its own kind choices', () => {
    setMobile(false);
    const { container } = render(<VisualDesigner model={seededModel} />);
    fireEvent.click(viewCheckbox('Auxiliaries'));
    selectDiagram('Stocks & flows');
    expect(viewCheckbox('Auxiliaries').disabled).toBe(true);
    expect(container.textContent).not.toMatch(/AUX/);
    selectDiagram('Full');
    expect(viewCheckbox('Auxiliaries').checked).toBe(true);
    expect(container.textContent).toMatch(/AUX/);
  });

  test('toggling causal links while in Stocks & flows stays there and reflects the click', () => {
    setMobile(false);
    render(<VisualDesigner model={seededModel} />);
    selectDiagram('Stocks & flows');
    fireEvent.click(viewCheckbox(/Causal links/)); // on
    expect(viewCheckbox(/Causal links/).checked).toBe(true);
    expect(currentDiagram()).toBe('Stocks & flows'); // no jump back to Full
    fireEvent.click(viewCheckbox(/Causal links/)); // off
    expect(viewCheckbox(/Causal links/).checked).toBe(false);
    expect(currentDiagram()).toBe('Stocks & flows');
  });

  test('Stocks and Flows can never be hidden in the Full diagram', () => {
    setMobile(false);
    const { container } = render(<VisualDesigner model={seededModel} />);
    const stocks = viewCheckbox(/^Stocks/);
    expect(stocks.checked).toBe(true);
    expect(stocks.disabled).toBe(true);
    expect(container.textContent).toMatch(/STOCK/);
  });

  // On a phone the toolbar used to hold four buttons that wrapped into a
  // canvas-wide row and covered the Variable Explorer — now it's the single
  // View menu (plus Layout in Design), and the explorer stays usable.
  test('on mobile the toolbar is just View + Layout, and the explorer stays reachable', () => {
    setMobile(true);
    const { getByTitle, queryByRole } = render(<VisualDesigner model={seededModel} />);
    expect(queryByRole('group', { name: /canvas view/i })).toBeNull();
    expect(viewTrigger()).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Layout' })).toBeTruthy();
    fireEvent.click(getByTitle('Expand Variable Explorer'));
    expect(getByTitle('Collapse')).toBeTruthy();
  });
});
