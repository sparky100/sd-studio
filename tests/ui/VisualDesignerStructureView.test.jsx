import { describe, test, expect, beforeAll, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import VisualDesigner from '../../src/ui/visual-designer/VisualDesigner.jsx';

beforeAll(() => {
  // @xyflow/react measures nodes via ResizeObserver, which jsdom doesn't
  // implement — a no-op stub is enough for a render-only smoke test.
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(cleanup);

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

describe('Design canvas "Structure view" toggle', () => {
  test('shows only Amounts + Flows, restoring exactly whatever per-kind visibility was set before, with no extra clicks', () => {
    setMobile(false);
    const { container, getByTitle } = render(<VisualDesigner model={model} />);
    // Widen visibility to include Calculations first, same as a user who'd
    // already opted into seeing auxiliaries on canvas.
    fireEvent.click(container.querySelector('[title="Show Calculations on canvas"]'));
    expect(container.textContent).toMatch(/CALC/);

    fireEvent.click(getByTitle(/Structure view/i));
    expect(container.textContent).toMatch(/AMOUNT/);
    expect(container.textContent).toMatch(/FLOW/);
    expect(container.textContent).not.toMatch(/CALC/); // forced back down to Amounts+Flows

    fireEvent.click(getByTitle(/Structure view/i)); // toggle off
    expect(container.textContent).toMatch(/CALC/); // restored exactly, no extra clicks
  });

  // Regression guard for the same "scattered layout" bug the readOnly view
  // already guards against — a manual layout that scattered the stock/flow
  // backbone (as if last auto-laid-out alongside auxiliaries/constants that
  // are now hidden) must render tidily under Structure view too, and must
  // never write the recomputed positions back via onChange.
  test('auto-tidies a scattered stock/flow layout without ever persisting it via onChange', () => {
    setMobile(false);
    const scatteredModel = {
      ...model,
      graph: { nodes: { s1: { x: 0, y: 0 }, f1: { x: 4000, y: 4000 } }, edges: [] },
    };
    const onChange = vi.fn();
    const { container, getByTitle } = render(<VisualDesigner model={scatteredModel} onChange={onChange} />);
    fireEvent.click(getByTitle(/Structure view/i));
    expect(container.textContent).toMatch(/AMOUNT/);
    expect(container.textContent).toMatch(/FLOW/);
    expect(onChange).not.toHaveBeenCalled();
  });

  test('also turns on the causal-link overlay even if it was off, and reverts exactly when turned off', () => {
    setMobile(false);
    const { container, getByTitle } = render(<VisualDesigner model={model} />);
    // LoopsPanel starts collapsed to just its 🔗 icon — expand it once, up
    // front, to read the checkbox throughout (same pattern as the existing
    // "off by default" test in VisualDesignerReadOnly.test.jsx).
    fireEvent.click(getByTitle(/Causal links/i));
    expect(container.querySelector('input[type="checkbox"]').checked).toBe(false);

    fireEvent.click(getByTitle(/Structure view/i));
    expect(container.querySelector('input[type="checkbox"]').checked).toBe(true); // forced on

    fireEvent.click(getByTitle(/Structure view/i)); // toggle off
    expect(container.querySelector('input[type="checkbox"]').checked).toBe(false); // reverted to whatever it already was
  });

  // Same rationale/guard as the readOnly Controls test — React Flow's own
  // lock/unlock button can independently re-enable dragging regardless of
  // the nodesDraggable prop, so it must be hidden while Structure view is
  // active too, not just in readOnly.
  test('nodes are not draggable while active — the Controls lock/unlock button is hidden', () => {
    setMobile(false);
    const { container, getByTitle } = render(<VisualDesigner model={model} />);
    expect(container.querySelector('.react-flow__controls-interactive')).toBeTruthy(); // normal Design mode
    fireEvent.click(getByTitle(/Structure view/i));
    expect(container.querySelector('.react-flow__controls-interactive')).toBeNull();
  });

  test('toggling on and off never calls onChange', () => {
    setMobile(false);
    const onChange = vi.fn();
    const { getByTitle } = render(<VisualDesigner model={model} onChange={onChange} />);
    fireEvent.click(getByTitle(/Structure view/i));
    fireEvent.click(getByTitle(/Structure view/i));
    expect(onChange).not.toHaveBeenCalled();
  });

  test('the toggle is absent in readOnly Flow/Replay — that canvas already always shows this exact view', () => {
    setMobile(false);
    render(<VisualDesigner model={model} readOnly />);
    expect(screen.queryByTitle(/Structure view/i)).toBeNull();
  });

  test('clicking a VariableExplorer kind icon while active exits Structure view and shows that kind', () => {
    setMobile(false);
    const { container, getByTitle } = render(<VisualDesigner model={model} />);
    fireEvent.click(getByTitle(/Structure view/i));
    expect(container.textContent).not.toMatch(/CALC/);

    fireEvent.click(container.querySelector('[title="Show Calculations on canvas"]'));
    expect(container.textContent).toMatch(/CALC/); // the click's own effect took hold
    expect(getByTitle(/Structure view/i)).toBeTruthy(); // back to the inactive-state title
  });

  test('clicking the LoopsPanel causal-links checkbox while active exits Structure view and reflects the click', () => {
    setMobile(false);
    const { container, getByTitle } = render(<VisualDesigner model={model} />);
    fireEvent.click(getByTitle(/Structure view/i));
    fireEvent.click(getByTitle(/Causal links/i)); // expand the panel to reach the checkbox
    const checkbox = container.querySelector('input[type="checkbox"]');
    expect(checkbox.checked).toBe(true); // forced on by Structure view

    fireEvent.click(checkbox); // uncheck it
    expect(checkbox.checked).toBe(false); // the click's own effect took hold, not re-forced back on
    expect(getByTitle(/Structure view/i)).toBeTruthy(); // back to the inactive-state title
  });
});
