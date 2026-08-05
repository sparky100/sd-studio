import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import VisualDesigner from '../../src/ui/visual-designer/VisualDesigner.jsx';

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  // Desktop width — the collapsible inspector sidebar only exists off-mobile.
  window.matchMedia = query => ({
    matches: false,
    media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  });
  // jsdom doesn't implement scrollIntoView; VariableExplorer calls it to
  // scroll the just-selected row into view.
  Element.prototype.scrollIntoView = () => {};
});
afterEach(cleanup);

const model = {
  stocks: [{ id: 's1', name: 'Amount 1', initialEquation: '0' }],
  flows: [], auxiliaries: [], constants: [], tableFunctions: [],
  annotations: [], causalLinks: [], graph: { nodes: { s1: { x: 100, y: 100 } }, edges: {} },
  experimentDefaults: {},
};

describe('Inspector auto-expand on selection', () => {
  test('collapsing the inspector, then selecting a node re-expands it', () => {
    const onChange = vi.fn();
    render(<VisualDesigner model={model} onChange={onChange} />);

    // Open by default.
    const openToggle = screen.getByLabelText('Collapse inspector');
    expect(openToggle.getAttribute('aria-expanded')).toBe('true');

    // Collapse it.
    fireEvent.click(openToggle);
    expect(screen.getByLabelText('Expand inspector').getAttribute('aria-expanded')).toBe('false');

    // Selecting a node (VariableExplorer row → onSelect) forces it open again.
    fireEvent.click(screen.getByLabelText('Open Amount 1 details'));
    expect(screen.getByLabelText('Collapse inspector').getAttribute('aria-expanded')).toBe('true');
  });

  test('selecting another node keeps the inspector open after a manual collapse', () => {
    const onChange = vi.fn();
    render(<VisualDesigner model={model} onChange={onChange} />);

    fireEvent.click(screen.getByLabelText('Collapse inspector'));
    fireEvent.click(screen.getByLabelText('Open Amount 1 details'));
    fireEvent.click(screen.getByLabelText('Open Amount 1 details'));

    expect(screen.getByLabelText('Collapse inspector').getAttribute('aria-expanded')).toBe('true');
  });
});
