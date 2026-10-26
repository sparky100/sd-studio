import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ViewMenu from '../../src/ui/visual-designer/panels/ViewMenu.jsx';
import LayoutMenu from '../../src/ui/visual-designer/panels/LayoutMenu.jsx';

afterEach(cleanup);

function props(overrides = {}) {
  return {
    structureView: false, onSelectFull: vi.fn(), onSelectStocksFlows: vi.fn(),
    visibleTypes: new Set(['stock', 'flow']), onToggleType: vi.fn(),
    showOverlays: true, showCausalLinks: false, onToggleCausalLinks: vi.fn(), causalLinkCount: 12,
    hasLoops: true, showLoopLabels: false, onToggleLoopLabels: vi.fn(),
    sectors: [], hiddenSubModelIds: new Set(), onToggleSubModelHidden: vi.fn(),
    flattenSubModels: false, onToggleFlattenSubModels: vi.fn(), onManageSubModels: null,
    ...overrides,
  };
}

function open(p) {
  render(<ViewMenu {...p} />);
  fireEvent.click(screen.getByRole('button', { name: /^View:/ }));
}

describe('ViewMenu', () => {
  test('the trigger names the current diagram', () => {
    render(<ViewMenu {...props({ structureView: true })} />);
    expect(screen.getByRole('button', { name: 'View: Stocks & flows' })).toBeTruthy();
  });

  test('switching diagram calls the matching handler', () => {
    const p = props();
    open(p);
    fireEvent.click(screen.getByRole('button', { name: 'Stocks & flows' }));
    expect(p.onSelectStocksFlows).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Full' }));
    expect(p.onSelectFull).toHaveBeenCalledTimes(1);
  });

  test('Stocks and Flows are always shown — checked and locked', () => {
    open(props());
    for (const name of ['Stocks', 'Flows']) {
      const box = screen.getByLabelText(new RegExp(`^${name}`));
      expect(box.checked).toBe(true);
      expect(box.disabled).toBe(true);
    }
  });

  test('other kinds toggle through onToggleType in the Full diagram', () => {
    const p = props();
    open(p);
    const aux = screen.getByLabelText('Auxiliaries');
    expect(aux.checked).toBe(false);
    expect(aux.disabled).toBe(false);
    fireEvent.click(aux);
    expect(p.onToggleType).toHaveBeenCalledWith('auxiliary');
  });

  test('in Stocks & flows the kind checkboxes are disabled, with an explanation', () => {
    open(props({ structureView: true, visibleTypes: new Set(['stock', 'flow', 'auxiliary']) }));
    const aux = screen.getByLabelText('Auxiliaries');
    expect(aux.disabled).toBe(true);
    expect(aux.checked).toBe(false); // not drawn in this diagram, whatever Full has
    expect(screen.getByText(/shows only stocks and flows/)).toBeTruthy();
  });

  test('overlays: causal links (with count) and loop labels toggle', () => {
    const p = props();
    open(p);
    expect(screen.getByText('12')).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Causal links/));
    expect(p.onToggleCausalLinks).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByLabelText(/Loop labels/));
    expect(p.onToggleLoopLabels).toHaveBeenCalledWith(true);
  });

  test('no overlay section when there is nothing to overlay; no loop row without loops', () => {
    open(props({ showOverlays: false }));
    expect(screen.queryByLabelText(/Causal links/)).toBeNull();
    cleanup();
    open(props({ hasLoops: false }));
    expect(screen.getByLabelText(/Causal links/)).toBeTruthy();
    expect(screen.queryByLabelText(/Loop labels/)).toBeNull();
  });

  test('sub-models section lists each sub-model plus Flatten, only when there are sub-models', () => {
    open(props());
    expect(screen.queryByText('Flatten sub-models')).toBeNull();
    cleanup();
    const p = props({ sectors: [{ id: 'sm1', name: 'Supply', color: '#f00' }], hiddenSubModelIds: new Set(['sm1']), onManageSubModels: vi.fn() });
    open(p);
    const supply = screen.getByLabelText('Supply');
    expect(supply.checked).toBe(false);
    fireEvent.click(supply);
    expect(p.onToggleSubModelHidden).toHaveBeenCalledWith('sm1');
    fireEvent.click(screen.getByLabelText('Flatten sub-models'));
    expect(p.onToggleFlattenSubModels).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByText('Manage sub-models…'));
    expect(p.onManageSubModels).toHaveBeenCalledTimes(1);
  });

  test('each sub-model row has a fold button that toggles its collapsed state', () => {
    const p = props({
      sectors: [{ id: 'sm1', name: 'Supply', color: '#f00' }],
      collapsedSubModelIds: new Set(), onToggleSubModelCollapsed: vi.fn(),
    });
    open(p);
    const fold = screen.getByRole('button', { name: 'Collapse Supply' });
    expect(fold.textContent).toBe('▾');
    fireEvent.click(fold);
    expect(p.onToggleSubModelCollapsed).toHaveBeenCalledWith('sm1');
  });

  test('a collapsed sub-model\'s fold button reads Expand', () => {
    const p = props({
      sectors: [{ id: 'sm1', name: 'Supply', color: '#f00' }],
      collapsedSubModelIds: new Set(['sm1']), onToggleSubModelCollapsed: vi.fn(),
    });
    open(p);
    expect(screen.getByRole('button', { name: 'Expand Supply' }).textContent).toBe('▸');
  });

  test('Collapse all / Expand all run their handlers and only show when both are given', () => {
    const p = props({
      sectors: [{ id: 'sm1', name: 'Supply', color: '#f00' }],
      collapsedSubModelIds: new Set(), onToggleSubModelCollapsed: vi.fn(),
      onCollapseAllSubModels: vi.fn(), onExpandAllSubModels: vi.fn(),
    });
    open(p);
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
    expect(p.onCollapseAllSubModels).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
    expect(p.onExpandAllSubModels).toHaveBeenCalledTimes(1);

    // Without the pair of handlers (the current props() default), the bulk
    // buttons are not rendered at all.
    cleanup();
    open(props({ sectors: [{ id: 'sm1', name: 'Supply', color: '#f00' }] }));
    expect(screen.queryByRole('button', { name: 'Collapse all' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Expand all' })).toBeNull();
  });

  test('Flatten disables the fold buttons, with a tooltip explaining why', () => {
    const p = props({
      sectors: [{ id: 'sm1', name: 'Supply', color: '#f00' }],
      flattenSubModels: true, collapsedSubModelIds: new Set(), onToggleSubModelCollapsed: vi.fn(),
      onCollapseAllSubModels: vi.fn(), onExpandAllSubModels: vi.fn(),
    });
    open(p);
    expect(screen.getByRole('button', { name: 'Collapse Supply' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Collapse all' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Expand all' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Collapse Supply' }));
    expect(p.onToggleSubModelCollapsed).not.toHaveBeenCalled();
  });
});

describe('LayoutMenu', () => {
  test('renders nothing with no items', () => {
    const { container } = render(<LayoutMenu items={[]} />);
    expect(container.innerHTML).toBe('');
  });

  test('opens a menu and runs the chosen action once, then closes', () => {
    const tidy = vi.fn();
    const reset = vi.fn();
    render(<LayoutMenu items={[{ label: 'Tidy unpinned', onClick: tidy }, { label: 'Reset all', onClick: reset, danger: true }]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Layout' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Tidy unpinned' }));
    expect(tidy).toHaveBeenCalledTimes(1);
    expect(reset).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

test('sub-model section owns Show all and Only, without a duplicate Views list', () => {
  const p = props({ sectors: [{ id: 'a', name: 'Supply' }, { id: 'b', name: 'Demand' }], onApplyViewPreset: vi.fn() });
  open(p);
  expect(screen.queryByText('Views')).toBeNull();
  fireEvent.click(screen.getByLabelText('Show only Supply'));
  expect(p.onApplyViewPreset).toHaveBeenCalledWith('oneSubModel', 'a');
  fireEvent.click(screen.getByText('Show all'));
  expect(p.onApplyViewPreset).toHaveBeenCalledWith('everything');
});
