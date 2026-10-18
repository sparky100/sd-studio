import { describe, test, expect, beforeAll, afterEach } from 'vitest';
import { render, fireEvent, cleanup, screen, waitFor } from '@testing-library/react';
import VisualDesigner from '../../src/ui/visual-designer/VisualDesigner.jsx';
import { openViewMenu } from './viewMenuHelpers.js';

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.matchMedia = query => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
});
afterEach(() => { cleanup(); localStorage.clear(); });

const model = {
  id: 'm-hide',
  stocks: [
    { id: 's1', name: 'reservoir', units: '', initialEquation: '100' },
    { id: 's2', name: 'basin', units: '', initialEquation: '0' },
  ],
  flows: [{ id: 'f1', name: 'transfer', units: '', equation: 'reservoir * 0.1', sourceStockId: 's1', destStockId: 's2', biflow: false }],
  auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [],
  graph: { nodes: {}, edges: [] },
  experimentDefaults: {},
};

const node = (container, id) => container.querySelector(`.react-flow__node[data-id="${id}"]`);

function explorerRow(name) {
  if (!screen.queryByLabelText(`Open ${name} details`)) fireEvent.click(screen.getByTitle('Expand Variable Explorer'));
  return screen.getByLabelText(`Open ${name} details`);
}

function hideFromExplorer(name) {
  fireEvent.mouseEnter(explorerRow(name));
  fireEvent.click(screen.getByLabelText(`Hide ${name} from canvas`));
}

describe('Hiding single elements from the canvas', () => {
  test("the explorer's eye hides one element; its neighbour shows a badge that brings it back", async () => {
    const { container } = render(<VisualDesigner model={model} onChange={() => {}} />);
    await waitFor(() => expect(node(container, 's2')).toBeTruthy());

    hideFromExplorer('basin');
    await waitFor(() => expect(node(container, 's2')).toBeNull());
    expect(node(container, 's1')).toBeTruthy();
    // The hidden row stays in the explorer, dimmed, with its eye showing.
    expect(screen.getByLabelText('Show basin on canvas').getAttribute('aria-pressed')).toBe('true');

    // (Queried directly: React Flow keeps unmeasured nodes visibility:hidden
    // in jsdom, which role queries skip.)
    const badge = container.querySelector('[aria-label^="Linked to 1 hidden element: basin"]');
    expect(node(container, 'f1').contains(badge)).toBe(true);
    fireEvent.click(badge);
    await waitFor(() => expect(node(container, 's2')).toBeTruthy());
    expect(container.querySelector('[aria-label*="hidden element"]')).toBeNull();
  });

  test('right-click → Hide from canvas hides the node in Design', async () => {
    const { container } = render(<VisualDesigner model={model} onChange={() => {}} />);
    await waitFor(() => expect(node(container, 's1')).toBeTruthy());
    fireEvent.contextMenu(node(container, 's1'));
    fireEvent.click(screen.getByText('Hide from canvas'));
    await waitFor(() => expect(node(container, 's1')).toBeNull());
  });

  test('hidden elements are remembered per model and the View menu can show them all again', async () => {
    const first = render(<VisualDesigner model={model} onChange={() => {}} />);
    await waitFor(() => expect(node(first.container, 's2')).toBeTruthy());
    hideFromExplorer('basin');
    await waitFor(() => expect(node(first.container, 's2')).toBeNull());
    first.unmount();

    const { container } = render(<VisualDesigner model={model} onChange={() => {}} />);
    await waitFor(() => expect(node(container, 's1')).toBeTruthy());
    expect(node(container, 's2')).toBeNull();

    const menu = openViewMenu();
    expect(menu.getByText('1 hidden individually')).toBeTruthy();
    fireEvent.click(menu.getByRole('button', { name: 'Show all' }));
    await waitFor(() => expect(node(container, 's2')).toBeTruthy());
  });

  test('Design and the Run diagram keep separate hidden lists', async () => {
    const design = render(<VisualDesigner model={model} onChange={() => {}} />);
    await waitFor(() => expect(node(design.container, 's2')).toBeTruthy());
    hideFromExplorer('basin');
    await waitFor(() => expect(node(design.container, 's2')).toBeNull());
    design.unmount();

    const { container } = render(<VisualDesigner model={model} readOnly />);
    await waitFor(() => expect(node(container, 's2')).toBeTruthy());
  });
});
