import { describe, test, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import VisualDesigner from '../../src/ui/visual-designer/VisualDesigner.jsx';

beforeAll(() => {
  // @xyflow/react measures nodes via ResizeObserver, which jsdom doesn't
  // implement — a no-op stub is enough for a render-only smoke test.
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
beforeEach(() => localStorage.clear()); // isolate each test's sd.viewPrefs.* entries
afterEach(cleanup);

function setMobile(isMobile) {
  window.matchMedia = query => ({
    matches: query.includes('max-width') ? isMobile : false,
    media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  });
}

const model = {
  id: 'model-1',
  stocks: [{ id: 's1', name: 'reservoir', units: '', initialEquation: '100' }],
  flows: [{ id: 'f1', name: 'outflow', units: '', equation: 'reservoir * rate', sourceStockId: 's1', destStockId: null, biflow: false }],
  auxiliaries: [{ id: 'a1', name: 'rate', units: '', equation: '0.1' }],
  constants: [{ id: 'c1', name: 'cap', units: '', value: 200 }],
  tableFunctions: [], causalLinks: [], graph: { nodes: {}, edges: [] },
  experimentDefaults: {},
};

describe('Per-model view preferences (causal links, visible kinds, Design/Amounts+Flows) persist across reopens', () => {
  test('turning on the causal-link overlay is remembered after unmounting and reopening the same model', () => {
    setMobile(false);
    const { getByTitle, container, unmount } = render(<VisualDesigner model={model} onChange={() => {}} />);
    fireEvent.click(getByTitle(/Causal links/i)); // expand the panel
    fireEvent.click(container.querySelector('input[type="checkbox"]')); // turn it on
    expect(container.querySelector('input[type="checkbox"]').checked).toBe(true);
    unmount();

    // Reopening: a fresh render of the same model.id, with no clicks at all.
    const reopened = render(<VisualDesigner model={model} onChange={() => {}} />);
    fireEvent.click(reopened.getByTitle(/Causal links/i)); // expand the panel again (its own collapsed state isn't persisted)
    expect(reopened.container.querySelector('input[type="checkbox"]').checked).toBe(true);
  });

  test('widening which kinds are shown is remembered after reopening', () => {
    setMobile(false);
    const { container, unmount } = render(<VisualDesigner model={model} onChange={() => {}} />);
    expect(container.textContent).not.toMatch(/CALC/); // default: hidden
    fireEvent.click(container.querySelector('[title="Show Calculations on canvas"]'));
    expect(container.textContent).toMatch(/CALC/);
    unmount();

    const reopened = render(<VisualDesigner model={model} onChange={() => {}} />);
    expect(reopened.container.textContent).toMatch(/CALC/); // still shown, no click needed
  });

  test('switching to Amounts + Flows view is remembered after reopening', () => {
    setMobile(false);
    const seededModel = { ...model, graph: { ...model.graph, structureNodes: { s1: { x: 10, y: 20 }, f1: { x: 210, y: 20 } } } };
    const { getByTitle, unmount } = render(<VisualDesigner model={seededModel} onChange={() => {}} />);
    fireEvent.click(getByTitle(/Amounts \+ Flows view/i));
    expect(getByTitle(/Design view/i)).toBeTruthy(); // switcher shows Amounts+Flows active (Design is the OTHER segment)
    unmount();

    // Reopening lands directly on Amounts+Flows -- no click, and no flash
    // of Design view first (the initial render's own useMemo, not just a
    // later effect, must already know to render Amounts+Flows).
    const reopened = render(<VisualDesigner model={seededModel} onChange={() => {}} />);
    expect(reopened.getByTitle(/Design view/i)).toBeTruthy(); // still active on first paint
    expect(reopened.container.textContent).not.toMatch(/CALC/); // Amounts+Flows kind filter already in effect
  });

  test('a model with no id at all never persists anything, and does not throw', () => {
    setMobile(false);
    const unsavedModel = { ...model, id: undefined };
    const { getByTitle, container, unmount } = render(<VisualDesigner model={unsavedModel} onChange={() => {}} />);
    fireEvent.click(getByTitle(/Causal links/i));
    expect(() => fireEvent.click(container.querySelector('input[type="checkbox"]'))).not.toThrow();
    unmount();
    expect(Object.keys(localStorage).some(k => k.startsWith('sd.viewPrefs.'))).toBe(false);

    // Reopening (same missing id) is unaffected -- always the plain defaults.
    const reopened = render(<VisualDesigner model={unsavedModel} onChange={() => {}} />);
    fireEvent.click(reopened.getByTitle(/Causal links/i));
    expect(reopened.container.querySelector('input[type="checkbox"]').checked).toBe(false);
  });

  test('two different models remember independent preferences -- opening model B never inherits model A\'s', () => {
    setMobile(false);
    const modelA = { ...model, id: 'model-A' };
    const modelB = { ...model, id: 'model-B' };
    const a = render(<VisualDesigner model={modelA} onChange={() => {}} />);
    fireEvent.click(a.container.querySelector('[title="Show Calculations on canvas"]'));
    expect(a.container.textContent).toMatch(/CALC/);
    a.unmount();

    const b = render(<VisualDesigner model={modelB} onChange={() => {}} />);
    expect(b.container.textContent).not.toMatch(/CALC/); // model B still on its own defaults
    b.unmount();

    // model A's preference is still there when reopened.
    const aAgain = render(<VisualDesigner model={modelA} onChange={() => {}} />);
    expect(aAgain.container.textContent).toMatch(/CALC/);
  });
});
