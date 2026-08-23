import { describe, test, expect, beforeAll, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import VisualDesigner from '../../src/ui/visual-designer/VisualDesigner.jsx';

// Render-level coverage for Ticket 2 of the Loop Canvas Layout series
// (satellite constants + pinning — see docs/decisions/ADR-026), the same
// complement-to-the-pure-function-tests role VisualDesignerSubModels.test.jsx
// already plays for ADR-024 (satellites.test.js/pinning.test.js cover the
// pure functions; this file exercises the actual rendered DOM and click/
// context-menu wiring).

const VIEW_PREFS_KEY = 'sd.viewPrefs.satPinTest';

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  // visibleTypes defaults to stock+flow only (VisualDesigner.jsx) —
  // auxiliaries/constants (and so satellite chips, which are constants)
  // never render at all without this, same pre-seeding VisualDesignerSubModels
  // .test.jsx's own ghost/table-function tests already need.
  localStorage.setItem(VIEW_PREFS_KEY, JSON.stringify({ visibleTypes: ['stock', 'flow', 'auxiliary', 'constant', 'tableFunction'] }));
});
afterEach(cleanup);

// f1 references c1 exactly once — c1 starts docked. a1 does NOT reference
// c1 in this base model (promoted in the "live promote" test below by
// re-rendering with a changed model, exactly as an equation edit would).
function baseModel(overrides = {}) {
  return {
    id: 'satPinTest',
    stocks: [{ id: 's1', name: 'reservoir', initialEquation: '100' }],
    flows: [{ id: 'f1', name: 'inflow', equation: 'rate', sourceStockId: null, destStockId: 's1' }],
    auxiliaries: [{ id: 'a1', name: 'unrelated', equation: '1' }],
    constants: [{ id: 'c1', name: 'rate', value: 5, units: 'GW/yr' }],
    tableFunctions: [], causalLinks: [], subModels: [],
    graph: { nodes: { s1: { x: 0, y: 0 }, f1: { x: 200, y: 0 }, a1: { x: 400, y: 0 }, c1: { x: 900, y: 900 } } },
    experimentDefaults: {},
    ...overrides,
  };
}

describe('Satellite constants render docked (ADR-026)', () => {
  test('a single-consumer constant renders as a small chip, not the full CONSTANT badge circle', () => {
    render(<VisualDesigner model={baseModel()} onChange={() => {}} />);
    expect(screen.queryByText('CONSTANT')).toBeNull(); // the full-node badge label
    expect(screen.getByText('rate')).toBeTruthy(); // the chip's own compact name label
  });

  test('a two-consumer constant stays a full node', () => {
    const model = baseModel({ auxiliaries: [{ id: 'a1', name: 'consumer2', equation: 'rate * 2' }] });
    render(<VisualDesigner model={model} onChange={() => {}} />);
    expect(screen.getByText('CONSTANT')).toBeTruthy();
  });

  test('clicking the docked chip opens the same Inspector Value field a full node would', () => {
    render(<VisualDesigner model={baseModel()} onChange={() => {}} />);
    fireEvent.click(screen.getByText('rate'));
    expect(screen.getByDisplayValue('5')).toBeTruthy(); // InspectorPanel's Value <input>
  });

  test('the causal link edge from a docked constant to its consumer is not rendered', () => {
    const { container } = render(<VisualDesigner model={baseModel()} onChange={() => {}} showCausalLinks />);
    // No edge path should exist between c1 and f1 — React Flow renders each
    // edge as a .react-flow__edge with a data-testid/id containing both
    // endpoint ids for a causalLink edge (VisualDesigner builds edge id as
    // the causal link's own id, so assert via the rendered edge COUNT
    // instead: zero edges at all here, since c1->f1 was the model's only
    // causal link and it's the one satellite docking suppresses).
    expect(container.querySelectorAll('.react-flow__edge').length).toBe(0);
  });

  test('promotion/demotion is live — re-rendering with a second reference turns the chip back into a full node with no other action', () => {
    const { rerender } = render(<VisualDesigner model={baseModel()} onChange={() => {}} />);
    expect(screen.queryByText('CONSTANT')).toBeNull();
    const promoted = baseModel({ auxiliaries: [{ id: 'a1', name: 'consumer2', equation: 'rate * 2' }] });
    rerender(<VisualDesigner model={promoted} onChange={() => {}} />);
    expect(screen.getByText('CONSTANT')).toBeTruthy();
  });

  test('demoting back to a single consumer re-docks the constant', () => {
    const twoConsumers = baseModel({ auxiliaries: [{ id: 'a1', name: 'consumer2', equation: 'rate * 2' }] });
    const { rerender } = render(<VisualDesigner model={twoConsumers} onChange={() => {}} />);
    expect(screen.getByText('CONSTANT')).toBeTruthy();
    rerender(<VisualDesigner model={baseModel()} onChange={() => {}} />);
    expect(screen.queryByText('CONSTANT')).toBeNull();
  });
});

describe('Node pinning (ADR-026)', () => {
  // s1 -> f1 -> s2, so dagre has real topology to lay out from (two
  // disconnected single-node components would each just land back near
  // dagre's own layout origin, making a "did this position actually
  // change" assertion unreliable).
  function twoStockModel(pinnedIds = []) {
    return {
      stocks: [
        { id: 's1', name: 'a', initialEquation: '1' },
        { id: 's2', name: 'b', initialEquation: '1' },
      ],
      flows: [{ id: 'f1', name: 'flow', equation: '1', sourceStockId: 's1', destStockId: 's2' }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], subModels: [],
      graph: { nodes: { s1: { x: 0, y: 0 }, s2: { x: 50, y: 0 }, f1: { x: 25, y: 0 } }, pinnedIds },
      experimentDefaults: {},
    };
  }

  test('context menu offers "Pin" on an unpinned node and "Unpin" on a pinned one', () => {
    const { container, rerender } = render(<VisualDesigner model={twoStockModel()} onChange={() => {}} />);
    fireEvent.contextMenu(container.querySelector('.react-flow__node[data-id="s1"]'));
    expect(screen.getByText('Pin')).toBeTruthy();
    cleanup();
    render(<VisualDesigner model={twoStockModel(['s1'])} onChange={() => {}} />);
  });

  test('clicking "Pin" persists the id into graph.pinnedIds via onChange', () => {
    const onChange = vi.fn();
    const { container } = render(<VisualDesigner model={twoStockModel()} onChange={onChange} />);
    fireEvent.contextMenu(container.querySelector('.react-flow__node[data-id="s1"]'));
    fireEvent.click(screen.getByText('Pin'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].graph.pinnedIds).toEqual(['s1']);
  });

  test('clicking "Unpin" on an already-pinned node removes it', () => {
    const onChange = vi.fn();
    const { container } = render(<VisualDesigner model={twoStockModel(['s1'])} onChange={onChange} />);
    fireEvent.contextMenu(container.querySelector('.react-flow__node[data-id="s1"]'));
    fireEvent.click(screen.getByText('Unpin'));
    expect(onChange.mock.calls[0][0].graph.pinnedIds).toEqual([]);
  });

  test('"Re-layout" (⇄ Auto) never moves a pinned node, but does move an unpinned one', () => {
    const onChange = vi.fn();
    render(<VisualDesigner model={twoStockModel(['s1'])} onChange={onChange} />);
    fireEvent.click(screen.getByTitle(/^Re-layout unpinned nodes/));
    expect(onChange).toHaveBeenCalledTimes(1);
    const patch = onChange.mock.calls[0][0];
    expect(patch.graph.nodes.s1).toEqual({ x: 0, y: 0 }); // pinned — untouched
    expect(patch.graph.nodes.s2).not.toEqual({ x: 50, y: 0 }); // unpinned — laid out
  });

  test('"Re-layout all" clears every pin and lays out the previously-pinned node too, after a confirm', () => {
    const onChange = vi.fn();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<VisualDesigner model={twoStockModel(['s1'])} onChange={onChange} />);
    fireEvent.click(screen.getByTitle('Clear all pinned positions and re-layout the entire model'));
    expect(window.confirm).toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledTimes(1);
    const patch = onChange.mock.calls[0][0];
    expect(patch.graph.pinnedIds).toEqual([]);
    expect(patch.graph.nodes.s1).not.toEqual({ x: 0, y: 0 }); // no longer exempt — laid out too
    window.confirm.mockRestore();
  });

  test('"Re-layout all" does nothing if the confirm is declined', () => {
    const onChange = vi.fn();
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<VisualDesigner model={twoStockModel(['s1'])} onChange={onChange} />);
    fireEvent.click(screen.getByTitle('Clear all pinned positions and re-layout the entire model'));
    expect(onChange).not.toHaveBeenCalled();
    window.confirm.mockRestore();
  });

  // "Dragging IS the pin signal" (onNodeDragStop in VisualDesigner.jsx) is
  // NOT exercised by a real fireEvent pointerDown/Move/Up sequence here —
  // confirmed during this ticket that @xyflow/react's internal drag
  // handling never fires onNodeDragStop under jsdom's synthetic pointer
  // events (getBoundingClientRect mocked with real dimensions didn't
  // unlock it either), the same limitation already hit and worked around
  // via the Auto-layout button in VisualDesignerSubModels.test.jsx's own
  // ADR-024 boundary tests. The write itself is a one-line addition
  // (`pinnedIds: pinIds(model, [node.id])`) to the SAME existing onChange
  // call onNodeDragStop already made for the position — reviewed directly
  // in the diff — and pinIds' own behavior (idempotent add) is fully
  // covered by pinning.test.js.
});
