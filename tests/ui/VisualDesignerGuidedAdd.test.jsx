import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import VisualDesigner from '../../src/ui/visual-designer/VisualDesigner.jsx';

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  // Desktop width — NodePalette (and its "+ Add" button) only renders off-mobile.
  window.matchMedia = query => ({
    matches: false,
    media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  });
});
afterEach(cleanup);

const emptyModel = {
  stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [],
  annotations: [], causalLinks: [], graph: { nodes: {}, edges: {} }, experimentDefaults: {},
};

describe('Guided add from the palette', () => {
  test('opening the guided flow and picking a kind creates the matching variable', () => {
    const onChange = vi.fn();
    render(<VisualDesigner model={emptyModel} onChange={onChange} />);

    fireEvent.click(screen.getByTitle(/Add a variable \(guided\)/));
    fireEvent.click(screen.getByText('It builds up or drains over time'));

    expect(onChange).toHaveBeenCalledTimes(1);
    const updated = onChange.mock.calls[0][0];
    expect(updated.stocks).toHaveLength(1);
    expect(updated.stocks[0]).toMatchObject({ name: 'Amount 1', initialEquation: '0' });
    expect(updated.graph.nodes[updated.stocks[0].id]).toBeTruthy(); // auto-placed
    // The modal closes itself after choosing.
    expect(screen.queryByText('What kind of variable are you adding?')).toBeNull();
  });

  test('picking a kind from "Show all four types" routes through the same add path', () => {
    const onChange = vi.fn();
    render(<VisualDesigner model={emptyModel} onChange={onChange} />);

    fireEvent.click(screen.getByTitle(/Add a variable \(guided\)/));
    fireEvent.click(screen.getByText('Show all four types'));
    fireEvent.click(screen.getByText('Constant'));

    const updated = onChange.mock.calls[0][0];
    expect(updated.constants).toHaveLength(1);
    expect(updated.constants[0]).toMatchObject({ name: 'Constant 1', value: 1 });
  });

  test('cancelling the guided flow adds nothing', () => {
    const onChange = vi.fn();
    render(<VisualDesigner model={emptyModel} onChange={onChange} />);

    fireEvent.click(screen.getByTitle(/Add a variable \(guided\)/));
    fireEvent.keyDown(window, { key: 'Escape' });

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByText('What kind of variable are you adding?')).toBeNull();
  });

  test('clicking the Reinforcing Loop pattern adds two linked auxiliaries', () => {
    const onChange = vi.fn();
    render(<VisualDesigner model={emptyModel} onChange={onChange} />);

    fireEvent.click(screen.getByTitle(/Add Reinforcing Loop/));

    expect(onChange).toHaveBeenCalledTimes(1);
    const updated = onChange.mock.calls[0][0];
    expect(updated.auxiliaries).toHaveLength(2);
    expect(updated.causalLinks).toHaveLength(2);
    // Both links should be positive for a reinforcing loop.
    expect(updated.causalLinks.every(l => l.polarity === '+')).toBe(true);
    // The two auxiliaries should have distinct positions stored in graph.nodes.
    const ids = updated.auxiliaries.map(a => a.id);
    expect(updated.graph.nodes[ids[0]]).toBeTruthy();
    expect(updated.graph.nodes[ids[1]]).toBeTruthy();
    expect(updated.graph.nodes[ids[0]].x).not.toBe(updated.graph.nodes[ids[1]].x);
  });

  test('clicking the Balancing Loop pattern adds one positive and one negative link', () => {
    const onChange = vi.fn();
    render(<VisualDesigner model={emptyModel} onChange={onChange} />);

    fireEvent.click(screen.getByTitle(/Add Balancing Loop/));

    expect(onChange).toHaveBeenCalledTimes(1);
    const updated = onChange.mock.calls[0][0];
    expect(updated.auxiliaries).toHaveLength(2);
    expect(updated.causalLinks).toHaveLength(2);
    const polarities = updated.causalLinks.map(l => l.polarity);
    expect(polarities.filter(p => p === '+')).toHaveLength(1);
    expect(polarities.filter(p => p === '-')).toHaveLength(1);
  });
});
