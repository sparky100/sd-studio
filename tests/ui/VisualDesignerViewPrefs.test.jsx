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
    expect(container.textContent).not.toMatch(/AUX/); // default: hidden
    fireEvent.click(container.querySelector('[title="Show Auxiliaries on canvas"]'));
    expect(container.textContent).toMatch(/AUX/);
    unmount();

    const reopened = render(<VisualDesigner model={model} onChange={() => {}} />);
    expect(reopened.container.textContent).toMatch(/AUX/); // still shown, no click needed
  });

  test('switching to Amounts + Flows view is remembered after reopening', () => {
    setMobile(false);
    const seededModel = { ...model, graph: { ...model.graph, structureNodes: { s1: { x: 10, y: 20 }, f1: { x: 210, y: 20 } } } };
    const { getByTitle, unmount } = render(<VisualDesigner model={seededModel} onChange={() => {}} />);
    fireEvent.click(getByTitle(/Stocks & Flows view/i));
    expect(getByTitle(/Design view/i)).toBeTruthy(); // switcher shows Amounts+Flows active (Design is the OTHER segment)
    unmount();

    // Reopening lands directly on Amounts+Flows -- no click, and no flash
    // of Design view first (the initial render's own useMemo, not just a
    // later effect, must already know to render Amounts+Flows).
    const reopened = render(<VisualDesigner model={seededModel} onChange={() => {}} />);
    expect(reopened.getByTitle(/Design view/i)).toBeTruthy(); // still active on first paint
    expect(reopened.container.textContent).not.toMatch(/AUX/); // Amounts+Flows kind filter already in effect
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
    fireEvent.click(a.container.querySelector('[title="Show Auxiliaries on canvas"]'));
    expect(a.container.textContent).toMatch(/AUX/);
    a.unmount();

    const b = render(<VisualDesigner model={modelB} onChange={() => {}} />);
    expect(b.container.textContent).not.toMatch(/AUX/); // model B still on its own defaults
    b.unmount();

    // model A's preference is still there when reopened.
    const aAgain = render(<VisualDesigner model={modelA} onChange={() => {}} />);
    expect(aAgain.container.textContent).toMatch(/AUX/);
  });
});

// 2G4 (ADR-031/UX-05): sd.pref.loopLabels -- unlike the four per-model
// sd.viewPrefs.* entries above, this is a single global preference (same
// convention as GuidedAddFlow.jsx's SHOW_ALL_KINDS_KEY), so these tests
// don't need distinct model.ids the way "two different models" above does.
describe('Loop-label overlay toggle (sd.pref.loopLabels) persists across reopens', () => {
  const loopModel = {
    ...model,
    auxiliaries: [{ id: 'a1', name: 'rate', units: '', equation: '0.1' }, { id: 'a2', name: 'adjustment', units: '', equation: '0.1' }],
    causalLinks: [
      { id: 'cl1', fromId: 'a1', toId: 'a2', polarity: '+' },
      { id: 'cl2', fromId: 'a2', toId: 'a1', polarity: '+' },
    ],
  };

  test('defaults off', () => {
    setMobile(false);
    const { getByTitle, getByLabelText } = render(<VisualDesigner model={loopModel} onChange={() => {}} />);
    fireEvent.click(getByTitle(/Causal links/i)); // expand the panel
    expect(getByLabelText('Loop labels (R/B) on canvas').checked).toBe(false);
  });

  test('turning it on is remembered after unmounting and reopening', () => {
    setMobile(false);
    const { getByTitle, getByLabelText, unmount } = render(<VisualDesigner model={loopModel} onChange={() => {}} />);
    fireEvent.click(getByTitle(/Causal links/i));
    fireEvent.click(getByLabelText('Loop labels (R/B) on canvas'));
    expect(getByLabelText('Loop labels (R/B) on canvas').checked).toBe(true);
    unmount();

    const reopened = render(<VisualDesigner model={loopModel} onChange={() => {}} />);
    fireEvent.click(reopened.getByTitle(/Causal links/i));
    expect(reopened.getByLabelText('Loop labels (R/B) on canvas').checked).toBe(true);
  });

  test('once on, renders an R1 chip on canvas for the detected reinforcing loop', () => {
    setMobile(false);
    const { getByTitle, getByLabelText, container } = render(<VisualDesigner model={loopModel} onChange={() => {}} />);
    fireEvent.click(getByTitle(/Causal links/i));
    fireEvent.click(getByLabelText('Loop labels (R/B) on canvas'));
    expect(container.querySelector('.react-flow__node[data-id^="loop-label-"]')).toBeTruthy();
    expect(container.textContent).toMatch(/R1/);
  });
});
