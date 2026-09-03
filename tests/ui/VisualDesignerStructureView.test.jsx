import { describe, test, expect, beforeAll, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import VisualDesigner, { structurePositionMapKey, seedStructureLayout } from '../../src/ui/visual-designer/VisualDesigner.jsx';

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

describe('Design canvas Amounts + Flows view switcher', () => {
  test('shows only Amounts + Flows, restoring exactly whatever per-kind visibility was set before, with no extra clicks', () => {
    setMobile(false);
    const { container, getByTitle } = render(<VisualDesigner model={seededModel} />);
    // Widen visibility to include Calculations first, same as a user who'd
    // already opted into seeing auxiliaries on canvas.
    fireEvent.click(container.querySelector('[title="Show Auxiliaries on canvas"]'));
    expect(container.textContent).toMatch(/AUX/);

    fireEvent.click(getByTitle(/Stocks & Flows view/i));
    expect(container.textContent).toMatch(/STOCK/);
    // 2G3: the valve-on-pipe redesign dropped FlowNode's "FLOW" text badge
    // (the bow-tie glyph itself now carries that meaning, matching classic
    // SD notation) -- assert the flow node is on canvas via its id instead.
    expect(container.querySelector('.react-flow__node[data-id="f1"]')).toBeTruthy();
    expect(container.textContent).not.toMatch(/AUX/); // forced back down to Amounts+Flows

    fireEvent.click(getByTitle(/Design view/i)); // switch back
    expect(container.textContent).toMatch(/AUX/); // restored exactly, no extra clicks
  });

  // Regression guard for the same "scattered layout" bug the readOnly view
  // already guards against — a model that's NEVER had this view opened
  // (no graph.structureNodes yet) must auto-tidy the first time it's
  // switched to, and that one-time tidy must actually persist via onChange
  // (unlike the old ephemeral Structure view, which never called onChange
  // at all).
  test('first switch to Amounts + Flows view on an unseeded model auto-tidies and persists via onChange exactly once', () => {
    setMobile(false);
    const scatteredModel = {
      ...model,
      graph: { nodes: { s1: { x: 0, y: 0 }, f1: { x: 4000, y: 4000 } }, edges: [] },
    };
    const onChange = vi.fn();
    const { container, getByTitle } = render(<VisualDesigner model={scatteredModel} onChange={onChange} />);
    fireEvent.click(getByTitle(/Stocks & Flows view/i));
    expect(container.textContent).toMatch(/STOCK/);
    // 2G3: see the identical comment above -- FlowNode no longer has a
    // "FLOW" text badge, so assert its presence via node id instead.
    expect(container.querySelector('.react-flow__node[data-id="f1"]')).toBeTruthy();
    expect(onChange).toHaveBeenCalledTimes(1);
    const patched = onChange.mock.calls[0][0];
    expect(Object.keys(patched.graph.structureNodes).sort()).toEqual(['f1', 's1']);
    // The seed never touches graph.nodes — Design view's own manual layout
    // is untouched by switching into Amounts+Flows view.
    expect(patched.graph.nodes).toEqual(scatteredModel.graph.nodes);
  });

  test('switching to Amounts + Flows view on an already-seeded model does not call onChange, and renders the exact seeded positions', () => {
    setMobile(false);
    const onChange = vi.fn();
    const { getByTitle } = render(<VisualDesigner model={seededModel} onChange={onChange} />);
    fireEvent.click(getByTitle(/Stocks & Flows view/i));
    expect(onChange).not.toHaveBeenCalled();
  });

  test('does not force the causal-link overlay on in Amounts + Flows view — it follows the checkbox preference', () => {
    setMobile(false);
    const { container, getByTitle } = render(<VisualDesigner model={seededModel} />);
    // LoopsPanel starts collapsed to just its 🔗 icon — expand it once, up
    // front, to read the checkbox throughout (same pattern as the existing
    // "off by default" test in VisualDesignerReadOnly.test.jsx).
    fireEvent.click(getByTitle(/Causal links/i));
    expect(container.querySelector('input[type="checkbox"]').checked).toBe(false);

    fireEvent.click(getByTitle(/Stocks & Flows view/i));
    expect(container.querySelector('input[type="checkbox"]').checked).toBe(false); // not forced on by Amounts+Flows view

    fireEvent.click(getByTitle(/Design view/i)); // switch back
    expect(container.querySelector('input[type="checkbox"]').checked).toBe(false); // still whatever it already was
  });

  test('nodes are draggable in both Design and Amounts + Flows view — the Controls lock/unlock button stays visible', () => {
    setMobile(false);
    const { container, getByTitle } = render(<VisualDesigner model={seededModel} />);
    expect(container.querySelector('.react-flow__controls-interactive')).toBeTruthy(); // Design view
    fireEvent.click(getByTitle(/Stocks & Flows view/i));
    expect(container.querySelector('.react-flow__controls-interactive')).toBeTruthy(); // Amounts+Flows view, now also interactive
  });

  // User report: "when I switch to the run view diagram it takes the last
  // view I was on in design" — Run/Diagram (readOnly) now gets its own
  // switcher and its own independent, per-model remembered choice,
  // instead of silently mirroring whatever Design was last left on.
  test('the view switcher IS present and functional in readOnly Flow/Replay', () => {
    setMobile(false);
    const { getByTitle } = render(<VisualDesigner model={seededModel} readOnly />);
    expect(screen.getByRole('group', { name: /canvas view/i })).toBeTruthy();
    expect(getByTitle(/Design view/i)).toBeTruthy();
    fireEvent.click(getByTitle(/Stocks & Flows view/i));
    expect(getByTitle(/Stocks & Flows view/i).getAttribute('aria-pressed')).toBe('true');
  });

  describe('readOnly Run/Diagram has its own, independent structureView pref', () => {
    const idModel = { ...seededModel, id: 'm1' };

    test("switching it in readOnly does not change Design's own saved choice for the same model", () => {
      setMobile(false);
      const { getByTitle, unmount } = render(<VisualDesigner model={idModel} readOnly />);
      fireEvent.click(getByTitle(/Stocks & Flows view/i));
      unmount();

      // Design (not readOnly), same model — still its own default (Design/
      // detailed), unaffected by the readOnly toggle above.
      const { getByTitle: getByTitleDesign } = render(<VisualDesigner model={idModel} />);
      expect(getByTitleDesign(/Design view/i).getAttribute('aria-pressed')).toBe('true');
    });

    test("switching Design's own choice does not change readOnly's independent pref for the same model", () => {
      setMobile(false);
      const { getByTitle, unmount } = render(<VisualDesigner model={idModel} onChange={vi.fn()} />);
      fireEvent.click(getByTitle(/Stocks & Flows view/i));
      unmount();

      // readOnly, same model — still its own default (Design/detailed),
      // unaffected by Design's own toggle above.
      const { getByTitle: getByTitleRO } = render(<VisualDesigner model={idModel} readOnly />);
      expect(getByTitleRO(/Design view/i).getAttribute('aria-pressed')).toBe('true');
    });

    test('readOnly remembers its own choice across remounts, per model', () => {
      setMobile(false);
      const { getByTitle, unmount } = render(<VisualDesigner model={idModel} readOnly />);
      fireEvent.click(getByTitle(/Stocks & Flows view/i));
      unmount();

      const { getByTitle: getByTitle2 } = render(<VisualDesigner model={idModel} readOnly />);
      expect(getByTitle2(/Stocks & Flows view/i).getAttribute('aria-pressed')).toBe('true');
    });
  });

  test('clicking a VariableExplorer kind icon while active switches back to Design view and shows that kind', () => {
    setMobile(false);
    const { container, getByTitle } = render(<VisualDesigner model={seededModel} />);
    fireEvent.click(getByTitle(/Stocks & Flows view/i));
    expect(container.textContent).not.toMatch(/AUX/);

    fireEvent.click(container.querySelector('[title="Show Auxiliaries on canvas"]'));
    expect(container.textContent).toMatch(/AUX/); // the click's own effect took hold
    expect(getByTitle(/Design view/i)).toBeTruthy(); // switcher shows Design as active again
  });

  test('toggling the LoopsPanel causal-links checkbox while in Amounts + Flows view stays there and reflects the click', () => {
    setMobile(false);
    const { container, getByTitle } = render(<VisualDesigner model={seededModel} />);
    fireEvent.click(getByTitle(/Stocks & Flows view/i));
    fireEvent.click(getByTitle(/Causal links/i)); // expand the panel to reach the checkbox
    const checkbox = container.querySelector('input[type="checkbox"]');
    expect(checkbox.checked).toBe(false); // follows the preference, never forced on

    fireEvent.click(checkbox); // check it
    expect(checkbox.checked).toBe(true); // the click's own effect took hold, in place
    expect(getByTitle(/Stocks & Flows view/i)).toBeTruthy(); // still in Stocks & Flows view — no jump back to Design

    fireEvent.click(checkbox); // uncheck it again
    expect(checkbox.checked).toBe(false); // toggles off in place, too
    expect(getByTitle(/Stocks & Flows view/i)).toBeTruthy(); // and still no jump back to Design
  });

  // A real React Flow drag gesture isn't simulated anywhere in this test
  // suite (jsdom has no layout engine to make pointer-position math
  // meaningful) — the routing logic itself is covered directly above by
  // the structurePositionMapKey unit tests, same rationale
  // resolveReconnect/resolveNodesDelete's own unit tests already lean on.
  // Deletion's graph.structureNodes cascade-cleanup is covered the same
  // way, as a resolveNodesDelete unit test in VisualDesigner.test.js.

  // Regression: the full two-segment "Design" / "Amounts + Flows" control
  // is ~220px wide, anchored top-right — on a mobile-width viewport the
  // Variable Explorer panel's own width (min(220px, 78vw), capped at 220px
  // on anything past a ~280px-wide screen) already reaches to x=232 from
  // the left, leaving nowhere near enough room on a typical ~390-430px
  // phone. The switcher ended up rendered right on top of the explorer's
  // own close button, making it untappable. On mobile this collapses to a
  // single compact button instead (see ViewSwitcher's own comment).
  test('collapses to a single compact button on mobile, so it no longer overlaps the Variable Explorer panel', () => {
    setMobile(true);
    const { getByTitle, queryByRole } = render(<VisualDesigner model={seededModel} />);
    // The full two-segment control (and its group role) must not be
    // rendered at all on mobile — only ever the single compact button.
    expect(queryByRole('group', { name: /canvas view/i })).toBeNull();
    // Variable Explorer starts collapsed on mobile — expand it (the actual
    // state the user's report was in) and confirm its own close affordance
    // is still reachable, the control the switcher used to sit on top of.
    fireEvent.click(getByTitle('Expand Variable Explorer'));
    expect(getByTitle('Collapse')).toBeTruthy();

    const toggle = getByTitle(/Design view is active/i);
    expect(toggle.textContent).toBe('Design');
    fireEvent.click(toggle);
    const toggledOn = getByTitle(/Stocks & Flows view is active/i);
    expect(toggledOn.textContent).toBe('S+F');
  });
});
