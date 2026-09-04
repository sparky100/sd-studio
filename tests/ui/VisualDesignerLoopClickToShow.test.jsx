import { describe, test, expect, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import VisualDesigner from '../../src/ui/visual-designer/VisualDesigner.jsx';

// User report: "can a click on a loop show it in the diagram". Clicking a
// Loops-list row or a Patterns card used to only (at most) open the
// Inspector -- hovering was the only thing that highlighted the loop's
// own nodes on canvas, and only for as long as the mouse stayed put.

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
  cleanup();
  // showCausalLinks (toggled on below) persists to localStorage keyed by
  // model.id -- clear between tests/describe.each iterations so one run
  // doesn't leak its opt-in state into the next.
  try { localStorage.clear(); } catch { /* ignore */ }
});

function setMobile(isMobile) {
  window.matchMedia = query => ({
    matches: query.includes('max-width') ? isMobile : false,
    media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  });
}

// Two independent outflows off the same stock -- each forms its own
// "outflow balancing feedback" loop with s1 (engine/loops.js's
// auto-detected case, no explicit causalLinks needed), and since both
// loops touch s1 they also trigger a "Shifting the Burden" pattern hint
// (src/engine/archetypes.js) -- enough to exercise both the Loops list
// and the Patterns section in one fixture.
const model = {
  stocks: [{ id: 's1', name: 'reservoir', units: '', initialEquation: '100' }],
  flows: [
    { id: 'f1', name: 'outflow_a', units: '', equation: 'reservoir * 0.1', sourceStockId: 's1', destStockId: null, biflow: false },
    { id: 'f2', name: 'outflow_b', units: '', equation: 'reservoir * 0.2', sourceStockId: 's1', destStockId: null, biflow: false },
  ],
  auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [],
  graph: { nodes: { s1: { x: 0, y: 0 }, f1: { x: 200, y: 0 }, f2: { x: 200, y: 300 } } },
  experimentDefaults: {},
};

function findNode(container, id) {
  return container.querySelector(`.react-flow__node[data-id="${id}"]`);
}

describe.each([['Design', false], ['readOnly (Run/Diagram)', true]])('Loops panel click-to-show — %s', (_label, readOnly) => {
  test('clicking a loop row highlights its member nodes, and the highlight persists after the mouse leaves', () => {
    setMobile(false);
    const { container, getByTitle } = render(<VisualDesigner model={model} onChange={() => {}} readOnly={readOnly} />);
    fireEvent.click(getByTitle(/Causal links/i)); // expand the collapsed panel
    fireEvent.click(screen.getByRole('checkbox', { name: /Causal links/i })); // opt in -- off by default -- the Loops list itself is already open by default once this is on

    const f1Node = findNode(container, 'f1');
    const f2Node = findNode(container, 'f2');
    expect(f1Node.style.filter).toBe('');

    // Two balancing loops share the stock (reservoir <-> outflow_a,
    // reservoir <-> outflow_b) -- this one's f1's own.
    const loopRow = screen.getByText('B: reservoir → outflow_a');
    fireEvent.mouseEnter(loopRow);
    expect(f1Node.style.filter).toBe('brightness(0.7)');

    fireEvent.click(loopRow);
    fireEvent.mouseLeave(loopRow);
    // Hover alone would have cleared the highlight on mouseleave -- the
    // click made it stick.
    expect(f1Node.style.filter).toBe('brightness(0.7)');
    // The OTHER loop's own flow is unaffected.
    expect(f2Node.style.filter).toBe('');
  });

  test('clicking a pattern card highlights every loop it references, and clicking empty canvas clears it', () => {
    setMobile(false);
    const { container, getByTitle } = render(<VisualDesigner model={model} onChange={() => {}} readOnly={readOnly} />);
    fireEvent.click(getByTitle(/Causal links/i)); // expand the collapsed panel
    fireEvent.click(screen.getByRole('checkbox', { name: /Causal links/i })); // opt in -- off by default
    fireEvent.click(screen.getByText(/^Patterns /));

    const f1Node = findNode(container, 'f1');
    const f2Node = findNode(container, 'f2');
    expect(f1Node.style.filter).toBe('');
    expect(f2Node.style.filter).toBe('');

    fireEvent.click(screen.getByText('Shifting the Burden'));
    // Both loops referenced by this pattern -- both flows highlighted.
    expect(f1Node.style.filter).toBe('brightness(0.7)');
    expect(f2Node.style.filter).toBe('brightness(0.7)');

    fireEvent.click(container.querySelector('.react-flow__pane'));
    expect(f1Node.style.filter).toBe('');
    expect(f2Node.style.filter).toBe('');
  });
});
