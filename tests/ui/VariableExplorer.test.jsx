import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, fireEvent, cleanup, screen, within } from '@testing-library/react';
import VariableExplorer from '../../src/ui/visual-designer/VariableExplorer.jsx';

beforeAll(() => {
  window.matchMedia = query => ({
    matches: false,
    media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  });
});
afterEach(cleanup);

const baseProps = {
  model: {
    stocks: [{ id: 's1', name: 'reservoir', initialEquation: '100' }],
    flows: [],
    auxiliaries: [{ id: 'a1', name: 'birth_rate', equation: '0.1 * population' }],
    constants: [],
    tableFunctions: [],
  },
  visibleTypes: new Set(['stock', 'flow', 'auxiliary', 'constant', 'tableFunction']),
  onToggleType: () => {},
  collapsed: false,
  onCollapsedChange: () => {},
  isMobile: false,
  readOnly: false,
};

describe('VariableExplorer width', () => {
  test('panel width follows the width prop (px)', () => {
    const { container } = render(<VariableExplorer {...baseProps} width={320} />);
    expect(container.firstChild.style.width).toBe('320px');
  });

  test('defaults to 220px when no width prop is given', () => {
    const { container } = render(<VariableExplorer {...baseProps} />);
    expect(container.firstChild.style.width).toBe('220px');
  });

  test('mobile uses the viewport-relative min() cap, not a pixel width', () => {
    const { container } = render(<VariableExplorer {...baseProps} isMobile width={320} />);
    expect(container.firstChild.style.width).toBe('min(220px, 78vw)');
  });

  test('right-edge resize handle renders when onResizeStart is provided and fires it on pointer-down drag start', () => {
    // Pointer Events (not mouse-only) so the drag works on touch/tablet too
    // — the panel is pitched as "resizable (desktop/tablet)".
    const onResizeStart = vi.fn();
    const { container } = render(<VariableExplorer {...baseProps} onResizeStart={onResizeStart} />);
    const handle = container.querySelector('div[style*="col-resize"]');
    expect(handle).toBeTruthy();
    fireEvent.pointerDown(handle, { clientX: 100 });
    expect(onResizeStart).toHaveBeenCalledTimes(1);
  });

  test('a percent-flagged constant\'s title shows a percent, not the raw fraction', () => {
    const props = { ...baseProps, model: { ...baseProps.model, constants: [{ id: 'c1', name: 'discount', value: 0.25, displayAsPercent: true }] } };
    render(<VariableExplorer {...props} onSelect={vi.fn()} />);
    // Constants section starts collapsed — expand to reach the row.
    fireEvent.click(screen.getByText('Constants'));
    const row = screen.getByRole('button', { name: 'Open discount details' });
    expect(row.title).toBe('25%');
  });

  test('resize handle is keyboard-focusable (role="separator") and forwards key events to onResizeKeyDown', () => {
    const onResizeKeyDown = vi.fn();
    const { container } = render(<VariableExplorer {...baseProps} onResizeStart={vi.fn()} onResizeKeyDown={onResizeKeyDown} />);
    const handle = container.querySelector('[role="separator"]');
    expect(handle).toBeTruthy();
    expect(handle.tabIndex).toBe(0);
    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    expect(onResizeKeyDown).toHaveBeenCalledTimes(1);
  });

  test('no resize handle when onResizeStart is absent', () => {
    const { container } = render(<VariableExplorer {...baseProps} />);
    expect(container.querySelector('div[style*="col-resize"]')).toBeNull();
  });

  test('no resize handle on phones even when onResizeStart is passed', () => {
    const { container } = render(<VariableExplorer {...baseProps} isMobile onResizeStart={vi.fn()} />);
    expect(container.querySelector('div[style*="col-resize"]')).toBeNull();
  });
});

describe('VariableExplorer interaction', () => {
  test('clicking a variable row calls onSelect with id and kind', () => {
    const onSelect = vi.fn();
    render(<VariableExplorer {...baseProps} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: /Open reservoir details/ }));
    expect(onSelect).toHaveBeenCalledWith('s1', 'stock');
  });

  test('selected row is highlighted and auto-expands its section', () => {
    render(<VariableExplorer {...baseProps} selectedId="a1" selectedType="auxiliary" onSelect={vi.fn()} />);
    const auxRow = screen.getByRole('button', { name: /Open birth_rate details/ });
    // Selected rows get the accent color at low opacity (rgba or #06b6d422).
    expect(auxRow.style.background).not.toBe('transparent');
    expect(auxRow.style.background).not.toBe('');
    // The auxiliary section was collapsed by default; selection should expand it.
    expect(auxRow).toBeTruthy();
  });

  // Bug fix: dragging an existing row used to only carry its kind, giving
  // the drop handler no way to tell "place this exact variable" apart from
  // "create a new one" — VisualDesigner.jsx's onDrop always minted a brand-
  // new blank variable regardless. The payload must carry the row's own id.
  test('dragging a row puts a JSON {kind, id} payload on the drag event, not a bare kind string', () => {
    render(<VariableExplorer {...baseProps} onSelect={vi.fn()} />);
    const row = screen.getByRole('button', { name: /Open reservoir details/ });
    const setData = vi.fn();
    fireEvent.dragStart(row, { dataTransfer: { setData, effectAllowed: '' } });
    expect(setData).toHaveBeenCalledWith('text/plain', JSON.stringify({ kind: 'stock', id: 's1' }));
  });

  test('readOnly rows are not draggable at all (no onDragStart wired)', () => {
    render(<VariableExplorer {...baseProps} readOnly onSelect={vi.fn()} />);
    fireEvent.click(screen.getByText('Auxiliaries')); // section starts collapsed
    const row = screen.getByRole('button', { name: /Open birth_rate details/ });
    expect(row.getAttribute('draggable')).toBe('false');
  });

  test('hovering a row shows a tooltip with the full formula/value', () => {
    render(<VariableExplorer {...baseProps} onSelect={vi.fn()} />);
    // Expand the Calculations section so birth_rate is rendered.
    fireEvent.click(screen.getByText('Auxiliaries'));
    const row = screen.getByRole('button', { name: /Open birth_rate details/ });
    fireEvent.mouseEnter(row);
    expect(screen.getByTestId('formula-tooltip').textContent).toBe('0.1 * population');
    fireEvent.mouseLeave(row);
    expect(screen.queryByTestId('formula-tooltip')).toBeNull();
  });

  test('focus-on-canvas button centers the node and selects it', () => {
    const fitView = vi.fn();
    const { container } = render(
      <VariableExplorer
        {...baseProps}
        onSelect={vi.fn()}
        onFocusOnCanvas={(id, kind) => {
          fitView(id, kind);
        }}
      />,
    );
    const row = screen.getByRole('button', { name: /Open reservoir details/ });
    fireEvent.mouseEnter(row);
    const focusBtn = screen.getByRole('button', { name: /Focus reservoir on canvas/ });
    fireEvent.click(focusBtn);
    expect(fitView).toHaveBeenCalledWith('s1', 'stock');
    // The focus icon should not steal clicks from the row itself.
    expect(container.querySelector('[title="Focus on canvas"]')).toBeTruthy();
  });

  test('the section-header icon toggles canvas visibility when onToggleType is provided', () => {
    const onToggleType = vi.fn();
    const { container } = render(<VariableExplorer {...baseProps} onToggleType={onToggleType} />);
    fireEvent.click(container.querySelector('[title="Hide Auxiliaries on canvas"]'));
    expect(onToggleType).toHaveBeenCalledWith('auxiliary');
  });

  // Regression guard: VisualDesigner.jsx passes onToggleType={readOnly ?
  // null : toggleType} so calc/constant nodes can never be pulled onto the
  // Run-view canvas — the icon still renders there (READONLY_SECTIONS
  // includes auxiliary/constant), so it must degrade to an inert label
  // rather than throw when clicked with no handler.
  test('the section-header icon is inert (no crash, plain label) when onToggleType is absent (readOnly)', () => {
    const { container } = render(<VariableExplorer {...baseProps} readOnly onToggleType={null} />);
    const icon = container.querySelector('[title="Auxiliaries"]');
    expect(icon).toBeTruthy();
    expect(() => fireEvent.click(icon)).not.toThrow();
    expect(container.querySelector('[title="Hide Auxiliaries on canvas"]')).toBeNull();
    expect(container.querySelector('[title="Show Auxiliaries on canvas"]')).toBeNull();
  });
});

// Run/Flow replay (readOnly): a persistent value column replaces the
// hover-only tooltip Design mode uses — Design tried a column too and
// dropped it because full equations made it too wide, but readOnly rows
// are almost always short live replay numbers.
describe('VariableExplorer readOnly value column', () => {
  // readOnly now also lists stocks/flows (they get their own live-value
  // column too), so a bare getByTestId('variable-value') would match more
  // than one row -- scope into the row for the specific variable under
  // test by name, same convention the file's own "hover no longer shows
  // the old floating tooltip" test already uses.
  function rowFor(name) {
    return screen.getByText(name).closest('div');
  }

  test('shows the value without hovering, unlike Design mode', () => {
    render(<VariableExplorer {...baseProps} readOnly onToggleType={null} />);
    fireEvent.click(screen.getByText('Auxiliaries'));
    // No mouseEnter here -- the value must already be visible.
    expect(within(rowFor('birth_rate')).getByTestId('variable-value').textContent).toBe('0.1 * population');
  });

  test('prefers the live scrubValues number over the raw equation when both are available', () => {
    render(<VariableExplorer {...baseProps} readOnly onToggleType={null} scrubValues={{ a1: 4.2 }} />);
    fireEvent.click(screen.getByText('Auxiliaries'));
    expect(within(rowFor('birth_rate')).getByTestId('variable-value').textContent).toBe('4.2'); // 1 dp in 1-10 range
  });

  test('fractional live values below 1 are shown with 2 dp, not rounded to a hidden 0', () => {
    render(<VariableExplorer {...baseProps} readOnly onToggleType={null} scrubValues={{ a1: 0.4 }} />);
    fireEvent.click(screen.getByText('Auxiliaries'));
    expect(within(rowFor('birth_rate')).getByTestId('variable-value').textContent).toBe('0.40');
  });

  test('negative fractional live values are shown too (not swallowed by falsy 0)', () => {
    render(<VariableExplorer {...baseProps} readOnly onToggleType={null} scrubValues={{ a1: -0.25 }} />);
    fireEvent.click(screen.getByText('Auxiliaries'));
    expect(within(rowFor('birth_rate')).getByTestId('variable-value').textContent).toBe('-0.25');
  });

  test('a live value of exactly 0 renders as 0.00, never the placeholder dash', () => {
    render(<VariableExplorer {...baseProps} readOnly onToggleType={null} scrubValues={{ a1: 0 }} />);
    fireEvent.click(screen.getByText('Auxiliaries'));
    expect(within(rowFor('birth_rate')).getByTestId('variable-value').textContent).toBe('0.00');
  });

  test('shows an em dash placeholder, not a blank cell, when there is no value at all', () => {
    const props = { ...baseProps, model: { ...baseProps.model, auxiliaries: [{ id: 'a2', name: 'no_formula_yet', equation: '' }] } };
    render(<VariableExplorer {...props} readOnly onToggleType={null} />);
    fireEvent.click(screen.getByText('Auxiliaries'));
    expect(within(rowFor('no_formula_yet')).getByTestId('variable-value').textContent).toBe('—');
  });

  test('no persistent value column outside readOnly (Design mode) -- hover tooltip is unaffected', () => {
    render(<VariableExplorer {...baseProps} readOnly={false} onSelect={vi.fn()} />);
    fireEvent.click(screen.getByText('Auxiliaries'));
    // Not hovering: no floating tooltip, and no persistent value column either.
    expect(screen.queryByTestId('formula-tooltip')).toBeNull();
    expect(screen.queryByTestId('variable-value')).toBeNull();
  });

  test('readOnly hover no longer shows the old floating tooltip (redundant with the column)', () => {
    render(<VariableExplorer {...baseProps} readOnly onToggleType={null} />);
    fireEvent.click(screen.getByText('Auxiliaries'));
    const row = screen.getByText('birth_rate').closest('div');
    fireEvent.mouseEnter(row);
    expect(screen.queryByTestId('formula-tooltip')).toBeNull();
  });
});

// UX-14: three cryptic glyph-compound buttons (⇄ Auto / ⇄ Stocks+Flows /
// 📌⇄ All) replaced with one labelled "Layout" menu, same three handlers
// underneath.
describe('VariableExplorer — Layout menu (UX-14)', () => {
  afterEach(() => localStorage.removeItem('sd.hint.layoutPinning'));

  test('no Layout button at all when auto-layout is unavailable (e.g. readOnly)', () => {
    render(<VariableExplorer {...baseProps} hasAutoLayout={false} />);
    expect(screen.queryByTitle('Re-layout the canvas')).toBeNull();
  });

  test('opens a menu with all three operations, each wired to its own handler', () => {
    const onAutoLayout = vi.fn();
    const onAutoLayoutAmountsFlows = vi.fn();
    const onRelayoutAll = vi.fn();
    render(
      <VariableExplorer
        {...baseProps} hasAutoLayout
        onAutoLayout={onAutoLayout} onAutoLayoutAmountsFlows={onAutoLayoutAmountsFlows} onRelayoutAll={onRelayoutAll}
      />,
    );
    fireEvent.click(screen.getByTitle('Re-layout the canvas'));
    expect(screen.getByText('Tidy unpinned')).toBeTruthy();
    expect(screen.getByText('Tidy stocks & flows')).toBeTruthy();
    expect(screen.getByText('Reset all (includes pinned…)')).toBeTruthy();

    fireEvent.click(screen.getByText('Tidy stocks & flows'));
    expect(onAutoLayoutAmountsFlows).toHaveBeenCalledTimes(1);
    expect(onAutoLayout).not.toHaveBeenCalled();
    expect(onRelayoutAll).not.toHaveBeenCalled();
  });

  test('omits an item whose handler prop is absent', () => {
    render(<VariableExplorer {...baseProps} hasAutoLayout onAutoLayout={vi.fn()} />);
    fireEvent.click(screen.getByTitle('Re-layout the canvas'));
    expect(screen.getByText('Tidy unpinned')).toBeTruthy();
    expect(screen.queryByText('Tidy stocks & flows')).toBeNull();
    expect(screen.queryByText('Reset all (includes pinned…)')).toBeNull();
  });

  test('shows the pin-on-drag hint once, and it stays dismissed after being closed', () => {
    render(<VariableExplorer {...baseProps} hasAutoLayout onAutoLayout={vi.fn()} />);
    expect(screen.getByText(/Dragging a node pins it/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Dismiss hint'));
    expect(screen.queryByText(/Dragging a node pins it/)).toBeNull();

    cleanup();
    render(<VariableExplorer {...baseProps} hasAutoLayout onAutoLayout={vi.fn()} />);
    expect(screen.queryByText(/Dragging a node pins it/)).toBeNull();
  });
});
