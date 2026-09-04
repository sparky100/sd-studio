import { describe, test, expect, beforeAll, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import VisualDesigner from '../../src/ui/visual-designer/VisualDesigner.jsx';

beforeAll(() => {
  // @xyflow/react measures nodes via ResizeObserver, which jsdom doesn't
  // implement — a no-op stub is enough for a render-only smoke test.
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  // VariableExplorer scrolls a newly-selected row into view — jsdom
  // doesn't implement scrollIntoView at all.
  Element.prototype.scrollIntoView = () => {};
});
afterEach(cleanup);

function setMobile(isMobile) {
  window.matchMedia = query => ({
    matches: query.includes('max-width') ? isMobile : false,
    media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  });
}

// One flow whose equation references a hidden auxiliary via an
// auto-synced causal link — enough to exercise the hidden-dependency
// badge without needing a full model.
const model = {
  stocks: [{ id: 's1', name: 'reservoir', units: '', initialEquation: '100' }],
  flows: [{ id: 'f1', name: 'outflow', units: '', equation: 'reservoir * rate', sourceStockId: 's1', destStockId: null, biflow: false }],
  auxiliaries: [{ id: 'a1', name: 'rate', units: '', equation: '0.1' }],
  constants: [{ id: 'c1', name: 'cap', units: '', value: 200 }],
  tableFunctions: [], causalLinks: [{ id: 'cl1', fromId: 'a1', toId: 'f1', polarity: '+' }],
  graph: { nodes: {}, edges: [] },
  experimentDefaults: {},
};

describe('Flow/Replay (readOnly) diagram defaults', () => {
  test('canvas shows only the stock/flow backbone, not auxiliary/constant nodes', () => {
    setMobile(false);
    const { container } = render(<VisualDesigner model={model} readOnly />);
    expect(container.textContent).toMatch(/STOCK/); // stock badge
    expect(container.textContent).not.toMatch(/CALC/); // auxiliary badge — hidden by default
  });

  test('auxiliaries/constants are surfaced in a collapsible panel instead', () => {
    setMobile(false);
    render(<VisualDesigner model={model} readOnly />);
    // NODE_LABELS: auxiliary.plural === 'Calculations', constant.plural === 'Constants'
    expect(screen.getAllByText(/^Auxiliaries$/i).length + screen.getAllByText(/^Constants$/i).length).toBeGreaterThan(0);
  });

  // Regression: the Calculations/Constants section-header icon used to
  // toggle that kind onto the canvas even in readOnly (VisualDesigner.jsx
  // passed onToggleType unconditionally) -- clicking it in Run view could
  // pull calc/constant nodes onto the canvas, undoing the tidy stock/flow-
  // only layout. It must now be an inert label there, not a canvas toggle.
  test('the Calculations section icon cannot pull auxiliary nodes onto the canvas', () => {
    setMobile(false);
    const { container } = render(<VisualDesigner model={model} readOnly />);
    const icon = container.querySelector('[title="Auxiliaries"]');
    expect(icon).toBeTruthy(); // inert label, not "Show Calculations on canvas"
    expect(container.querySelector('[title="Show Auxiliaries on canvas"]')).toBeNull();
    expect(() => fireEvent.click(icon)).not.toThrow();
    expect(container.textContent).not.toMatch(/CALC/); // still no auxiliary node on canvas
  });

  test('the flow fed by a hidden auxiliary shows a hidden-dependency badge', () => {
    setMobile(false);
    render(<VisualDesigner model={model} readOnly />);
    expect(screen.getByTitle(/Fed by 1 hidden variable.*rate/)).toBeTruthy();
  });

  test('clicking the badge focuses the node and narrows the panel to just that dependency', () => {
    setMobile(false);
    render(<VisualDesigner model={model} readOnly />);
    fireEvent.click(screen.getByTitle(/Fed by 1 hidden variable/));
    expect(screen.getByTitle('Clear focus')).toBeTruthy();
    // The Constants section has no items among this node's dependencies, so
    // the whole section disappears from the panel (not just its rows) —
    // note focus mode separately keeps the *canvas* node dimmed-but-present
    // (existing behavior, unrelated to the panel), so this checks the panel
    // section header rather than absence of "cap" anywhere in the document.
    expect(screen.queryByText(/^Constants$/)).toBeNull();
    // getAllByText, not getByText — the canvas's own (dimmed-but-present)
    // AuxiliaryNode label is a second match for "rate" alongside the panel row.
    expect(screen.getAllByText('rate').length).toBeGreaterThan(0);
  });

  test('the causal-link toggle (🔗) is available in readOnly, unlike before', () => {
    setMobile(false);
    render(<VisualDesigner model={model} readOnly />);
    expect(screen.getByTitle(/Causal links/i)).toBeTruthy();
  });

  test('tapping empty canvas clears focus — no need to hunt for the panel button on mobile', () => {
    setMobile(false);
    const { container } = render(<VisualDesigner model={model} readOnly />);
    fireEvent.click(screen.getByTitle(/Fed by 1 hidden variable/));
    expect(screen.getByTitle('Clear focus')).toBeTruthy();
    fireEvent.click(container.querySelector('.react-flow__pane'));
    expect(screen.queryByTitle('Clear focus')).toBeNull();
  });

  // Regression: the zoom Controls' own lock/unlock button toggles React
  // Flow's internal interactivity state independently of this component's
  // readOnly prop — left visible (the default), a viewer of a "read-only"
  // Flow/Replay could click it and start dragging nodes or drawing new
  // causal links in a view that's supposed to be look-only.
  test('the Controls lock/unlock (interactivity toggle) button is hidden in readOnly mode', () => {
    setMobile(false);
    const { container } = render(<VisualDesigner model={model} readOnly />);
    expect(container.querySelector('.react-flow__controls-interactive')).toBeNull();
  });

  test('the Controls lock/unlock button IS shown in normal (non-readOnly) Design mode', () => {
    setMobile(false);
    const { container } = render(<VisualDesigner model={model} />);
    expect(container.querySelector('.react-flow__controls-interactive')).toBeTruthy();
  });

  // Regression guard for the "scattered stock/flow layout" bug, now
  // reinterpreted for the persisted Amounts+Flows view: when the saved
  // structureView pref is on but the model has NEVER had that view opened
  // in Design mode (no graph.structureNodes at all), readOnly has no
  // onChange to seed one through -- it must fall back to the exact same
  // ephemeral relayout as Design's own first Amounts+Flows switch (never
  // persisted, never calling onChange), same as when graph.nodes itself
  // used to be scattered under the old always-relayout behavior.
  test('readOnly falls back to ephemeral relayout when structureNodes is absent under the structureView pref, never calling onChange', () => {
    setMobile(false);
    // readOnly's structureView pref lives in its own key, separate from
    // Design's sd.viewPrefs.<id> — see VisualDesigner.jsx's
    // runStructureViewKey (Run/Diagram no longer mirrors whatever Design
    // was last left on).
    localStorage.setItem('sd.runStructureView.readOnlyFallback', 'true');
    const scatteredModel = {
      ...model,
      id: 'readOnlyFallback',
      graph: { nodes: { s1: { x: 0, y: 0 }, f1: { x: 4000, y: 4000 } }, edges: [] },
    };
    const onChange = vi.fn();
    render(<VisualDesigner model={scatteredModel} readOnly onChange={onChange} />);
    expect(onChange).not.toHaveBeenCalled();
    localStorage.removeItem('sd.runStructureView.readOnlyFallback');
  });

  // Once Amounts+Flows view HAS been seeded (via Design mode, on some prior
  // visit) and the structureView pref is on, readOnly renders those exact
  // persisted positions rather than recomputing a fresh relayout -- proves
  // the two canvases genuinely share one layout, not just the same
  // ephemeral fallback by coincidence. (Without the pref, readOnly mirrors
  // Design view instead and reads graph.nodes, never structureNodes.)
  test('readOnly renders the persisted graph.structureNodes positions exactly under the structureView pref, not a fresh relayout', () => {
    setMobile(false);
    localStorage.setItem('sd.runStructureView.readOnlySeeded', 'true');
    const seededModel = {
      ...model,
      id: 'readOnlySeeded',
      graph: { nodes: {}, structureNodes: { s1: { x: 50, y: 60 }, f1: { x: 300, y: 60 } } },
    };
    const { container } = render(<VisualDesigner model={seededModel} readOnly />);
    const stockNode = container.querySelector('.react-flow__node[data-id="s1"]');
    const flowNode = container.querySelector('.react-flow__node[data-id="f1"]');
    expect(stockNode.style.transform).toContain('translate(50px,60px)');
    expect(flowNode.style.transform).toContain('translate(300px,60px)');
    localStorage.removeItem('sd.runStructureView.readOnlySeeded');
  });

  // The counterpart to the two above: without the structureView pref,
  // readOnly mirrors Design view -- stocks/flows render from graph.nodes,
  // never the structureNodes map that Design would only use in Amounts +
  // Flows mode.
  test('readOnly without the structureView pref renders the Design layout from graph.nodes, not structureNodes', () => {
    setMobile(false);
    const designModel = {
      ...model,
      id: 'readOnlyDesignLayout',
      graph: { nodes: { s1: { x: 12, y: 34 }, f1: { x: 212, y: 34 } }, structureNodes: { s1: { x: 900, y: 900 }, f1: { x: 1100, y: 900 } } },
    };
    const { container } = render(<VisualDesigner model={designModel} readOnly />);
    const stockNode = container.querySelector('.react-flow__node[data-id="s1"]');
    const flowNode = container.querySelector('.react-flow__node[data-id="f1"]');
    expect(stockNode.style.transform).toContain('translate(12px,34px)');
    expect(flowNode.style.transform).toContain('translate(212px,34px)');
  });
});

describe('Design view causal-links default', () => {
  test('off by default on both phone and desktop widths (opt-in via the 🔗 toggle)', () => {
    for (const isMobile of [true, false]) {
      setMobile(isMobile);
      const { getByTitle, container, unmount } = render(<VisualDesigner model={model} />);
      // LoopsPanel starts collapsed to just its 🔗 icon — expand it to read the checkbox.
      fireEvent.click(getByTitle(/Causal links/i));
      expect(container.querySelector('input[type="checkbox"]').checked).toBe(false);
      unmount();
    }
  });

  // The Run/Replay canvas shares the per-model view prefs with Design, so
  // it should reflect the user's actual causal-link setting — never forced
  // on just because the model was last viewed in Amounts+Flows (Structure)
  // view in Design. Regression for the old `structureView || showCausalLinks`
  // override, which made the checkbox read checked and clickable-but-useless
  // whenever the structureView pref was true.
  test('readOnly Flow/Replay follows the shared causal-links pref, not a forced-on Structure-view override', () => {
    setMobile(false);
    localStorage.setItem('sd.viewPrefs.structurePrefTest', JSON.stringify({ structureView: true, showCausalLinks: false, visibleTypes: ['stock', 'flow'] }));
    // structureView itself now lives in its own readOnly-only key (see
    // runStructureViewKey) — set it too, so this still genuinely exercises
    // "Structure view active in readOnly" while showCausalLinks stays shared.
    localStorage.setItem('sd.runStructureView.structurePrefTest', 'true');
    const withId = { ...model, id: 'structurePrefTest' };
    const { getByTitle, container } = render(<VisualDesigner model={withId} readOnly />);
    fireEvent.click(getByTitle(/Causal links/i)); // expand the panel
    expect(container.querySelector('input[type="checkbox"]').checked).toBe(false); // not forced on
    expect(container.querySelectorAll('.react-flow__edge-causalLink').length).toBe(0);
    localStorage.removeItem('sd.viewPrefs.structurePrefTest');
    localStorage.removeItem('sd.runStructureView.structurePrefTest');
  });
});

// Regression: the replay time badge (Run > Diagram) had a fixed width but
// no whiteSpace:nowrap, so a digit count that changed as `t` scrubbed (or
// a date suffix that only sometimes fit) could wrap onto a second line,
// growing/shrinking the pill's height every few frames — reported as "the
// sim time is distracting as its size keeps changing".
describe('Flow/Replay time badge — stays a fixed size regardless of content length', () => {
  test('never wraps onto a second line, even with long content the fixed width cannot fit', () => {
    setMobile(false);
    render(<VisualDesigner model={model} readOnly replayTimeBadge="t = 6.75 · a very long date string that would otherwise wrap" />);
    const badge = screen.getByText(/^t = 6\.75/);
    expect(badge.style.whiteSpace).toBe('nowrap');
    expect(badge.style.width).toBe('110px');
  });

  test('short and long content render at the exact same box size', () => {
    setMobile(false);
    const { container, rerender } = render(<VisualDesigner model={model} readOnly replayTimeBadge="t = 6.75" />);
    const shortWidth = container.querySelector('[style*="tabular-nums"]').style.width;
    rerender(<VisualDesigner model={model} readOnly replayTimeBadge="t = 100.123 · Jan 2030" />);
    const longWidth = container.querySelector('[style*="tabular-nums"]').style.width;
    expect(shortWidth).toBe(longWidth);
  });
});

// User report: "if a user clicks on an object on the canvas that has an
// associated diagram just show that ... clicking on the canvas clears the
// select" (ResultsFlowReplay.jsx's tile-grid filter rides these two new
// callback props) — and "if a user clicks on an object in the node
// explorer - zoom to and centre that object on the canvas".
describe('Canvas click notifies the parent (onCanvasNodeSelect / onCanvasPaneClear)', () => {
  test('a plain node click fires onCanvasNodeSelect with the resolved variable id and kind', () => {
    setMobile(false);
    const onCanvasNodeSelect = vi.fn();
    const { container } = render(<VisualDesigner model={model} readOnly onCanvasNodeSelect={onCanvasNodeSelect} />);
    fireEvent.click(container.querySelector('.react-flow__node[data-id="s1"]'));
    expect(onCanvasNodeSelect).toHaveBeenCalledWith('s1', 'stock');
  });

  test('clicking a flow\'s cloud fires onCanvasNodeSelect with the FLOW id, not the cloud id', () => {
    setMobile(false);
    const onCanvasNodeSelect = vi.fn();
    const { container } = render(<VisualDesigner model={model} readOnly onCanvasNodeSelect={onCanvasNodeSelect} />);
    const cloud = container.querySelector('.react-flow__node[data-id^="cloud-"]');
    expect(cloud).toBeTruthy();
    fireEvent.click(cloud);
    expect(onCanvasNodeSelect).toHaveBeenCalledWith('f1', 'flow');
  });

  test('onCanvasPaneClear fires on an empty-canvas (pane) click', () => {
    setMobile(false);
    const onCanvasPaneClear = vi.fn();
    const { container } = render(<VisualDesigner model={model} readOnly onCanvasPaneClear={onCanvasPaneClear} />);
    fireEvent.click(container.querySelector('.react-flow__pane'));
    expect(onCanvasPaneClear).toHaveBeenCalledTimes(1);
  });

  test('neither callback is required — a plain click still works with no props passed', () => {
    setMobile(false);
    const { container } = render(<VisualDesigner model={model} readOnly />);
    expect(() => {
      fireEvent.click(container.querySelector('.react-flow__node[data-id="s1"]'));
      fireEvent.click(container.querySelector('.react-flow__pane'));
    }).not.toThrow();
  });
});

describe('readOnly Variable Explorer row click pans/zooms the canvas to center that node', () => {
  // "rate" is the fixture's one auxiliary. Auxiliaries aren't drawn on the
  // readOnly canvas by default (this file's own first test above), so
  // there's no canvas node to assert a .selected class on here -- the
  // row's own isSelected highlight (VariableExplorer.jsx) is the
  // observable proof that select()/focusOnCanvas actually ran, same level
  // this file's sibling VariableExplorer.test.jsx already asserts
  // callbacks at.
  test('clicking a row highlights it (was previously inert in readOnly)', () => {
    setMobile(false);
    const { getByText, getByRole } = render(<VisualDesigner model={model} readOnly />);
    fireEvent.click(getByText('Auxiliaries')); // sections start collapsed — expand to reach the row
    const row = getByRole('button', { name: 'Open rate details' });
    expect(row.style.background).toBe('transparent');
    fireEvent.click(row);
    expect(row.style.background).not.toBe('transparent');
  });

  test('the hover-reveal "Focus on canvas" icon does the same thing', () => {
    setMobile(false);
    const { getByText, getByRole } = render(<VisualDesigner model={model} readOnly />);
    fireEvent.click(getByText('Auxiliaries'));
    const row = getByRole('button', { name: 'Open rate details' });
    fireEvent.mouseEnter(row);
    fireEvent.click(getByRole('button', { name: 'Focus rate on canvas' }));
    expect(row.style.background).not.toBe('transparent');
  });
});

// User report: "let's show stock and flows too so we can use this to
// centre a node". Stocks/flows start expanded (same as Design mode), so
// no click-to-expand step is needed to reach them, unlike Auxiliaries/
// Constants above.
describe('readOnly Variable Explorer also lists stocks and flows', () => {
  test('Stocks and Flows sections render, with their rows reachable without expanding', () => {
    setMobile(false);
    const { getByText, getByRole } = render(<VisualDesigner model={model} readOnly />);
    expect(getByText('Stocks')).toBeTruthy();
    expect(getByText('Flows')).toBeTruthy();
    expect(getByRole('button', { name: 'Open reservoir details' })).toBeTruthy();
    expect(getByRole('button', { name: 'Open outflow details' })).toBeTruthy();
  });

  test('clicking a stock row highlights it, same as an auxiliary row', () => {
    setMobile(false);
    const { getByRole } = render(<VisualDesigner model={model} readOnly />);
    const row = getByRole('button', { name: 'Open reservoir details' });
    expect(row.style.background).toBe('transparent');
    fireEvent.click(row);
    expect(row.style.background).not.toBe('transparent');
  });
});

// User report: "if i select a[n] auxiliary in the variable inspector [while]
// on the stocks and flows view [it does] not adjust the view — as the node
// isn't on the canvas". Stocks & Flows (structure) view hides every
// auxiliary/constant entirely, so centering used to silently no-op.
describe('selecting a hidden-in-this-view node switches back to Design view', () => {
  const modelId = 'structureViewAuxFocusTest';

  beforeAll(() => {
    // visibleTypes already includes 'auxiliary' (as if the user had shown
    // it from Design mode before ever switching to Stocks & Flows) --
    // isolates this test to the structureView-forces-it-off case the
    // report describes, not the separate (pre-existing, unrelated)
    // visibleTypes-defaults-to-stock+flow-only limitation.
    localStorage.setItem(`sd.viewPrefs.${modelId}`, JSON.stringify({ structureView: false, showCausalLinks: false, visibleTypes: ['stock', 'flow', 'auxiliary'] }));
    localStorage.setItem(`sd.runStructureView.${modelId}`, 'true');
  });
  afterEach(() => {
    localStorage.setItem(`sd.viewPrefs.${modelId}`, JSON.stringify({ structureView: false, showCausalLinks: false, visibleTypes: ['stock', 'flow', 'auxiliary'] }));
    localStorage.setItem(`sd.runStructureView.${modelId}`, 'true');
  });

  test('selecting an auxiliary while Stocks & Flows view is active switches to Design view and centers it', () => {
    setMobile(false);
    const withId = { ...model, id: modelId };
    const { container, getByText, getByRole } = render(<VisualDesigner model={withId} readOnly />);

    // Starts in Stocks & Flows view: the auxiliary has no canvas node at all.
    expect(getByRole('button', { name: 'Stocks & Flows' }).getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('.react-flow__node[data-id="a1"]')).toBeNull();

    fireEvent.click(getByText('Auxiliaries'));
    const row = getByRole('button', { name: 'Open rate details' });
    fireEvent.click(row);

    expect(getByRole('button', { name: 'Design' }).getAttribute('aria-pressed')).toBe('true');
    // The node now genuinely exists on canvas (fitView had something to
    // find, rather than silently no-op'ing) -- React Flow's own .selected
    // class is driven by an actual canvas-node click, not this row click,
    // so (as with the plain aux-row test above) the row's own highlight is
    // the right proxy for "select()/focusOnCanvas ran".
    expect(container.querySelector('.react-flow__node[data-id="a1"]')).toBeTruthy();
    expect(row.style.background).not.toBe('transparent');
  });

  test('selecting a stock (already visible in Stocks & Flows view) does not switch views', () => {
    setMobile(false);
    const withId = { ...model, id: modelId };
    const { getByRole } = render(<VisualDesigner model={withId} readOnly />);
    fireEvent.click(getByRole('button', { name: 'Open reservoir details' }));
    expect(getByRole('button', { name: 'Stocks & Flows' }).getAttribute('aria-pressed')).toBe('true');
  });
});
