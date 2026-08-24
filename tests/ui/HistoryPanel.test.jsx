import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import HistoryPanel from '../../src/ui/execute/HistoryPanel.jsx';

vi.mock('../../src/db/models.js', () => ({
  getRuns: vi.fn(),
  deleteRun: vi.fn(),
}));
import { getRuns, deleteRun } from '../../src/db/models.js';

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const modelSnapshot = {
  stocks: [{ id: 's1', name: 'reservoir', units: '', initialEquation: '100' }],
  flows: [], auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [],
  graph: { nodes: {}, edges: [] },
  experimentDefaults: { outputVariables: ['s1'] },
};

function makeRun(overrides) {
  return {
    id: 'run1', run_label: 'Test run', run_at: new Date().toISOString(),
    engine_version: '0.1.0', base_seed: 42,
    experiment_config: { integrationMethod: 'rk4', dt: 0.25, stopTime: 2 },
    ...overrides,
  };
}

describe('HistoryPanel list view', () => {
  test('renders runs and calls onSelectRun when View is clicked', async () => {
    const run = makeRun();
    getRuns.mockResolvedValue({ data: [run] });
    const onSelectRun = vi.fn();
    render(<HistoryPanel modelId="m1" model={modelSnapshot} onSelectRun={onSelectRun} />);
    await screen.findByText('Test run');
    fireEvent.click(screen.getByText('View'));
    expect(onSelectRun).toHaveBeenCalledWith('run1');
  });

  test('filters runs by label, seed, or method', async () => {
    getRuns.mockResolvedValue({ data: [makeRun(), makeRun({ id: 'run2', run_label: 'Other run', base_seed: 99 })] });
    render(<HistoryPanel modelId="m1" model={modelSnapshot} />);
    await screen.findByText('Test run');
    expect(screen.getByText('Other run')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/Filter by label/), { target: { value: 'Other' } });
    expect(screen.queryByText('Test run')).toBeNull();
    expect(screen.getByText('Other run')).toBeTruthy();
  });

  // Regression (UX-26): run deletion used to go through a native
  // window.confirm — now the same styled ConfirmDialog shell as variable
  // and model deletes.
  test('selects and deletes runs, via a styled confirm dialog', async () => {
    getRuns.mockResolvedValue({ data: [makeRun()] });
    deleteRun.mockResolvedValue({});
    render(<HistoryPanel modelId="m1" model={modelSnapshot} />);
    await screen.findByText('Test run');
    fireEvent.click(screen.getByRole('checkbox', { name: /Select all/i }));
    fireEvent.click(screen.getByText(/Delete 1 selected/));
    expect(deleteRun).not.toHaveBeenCalled();
    expect(screen.getByText('Delete run records?')).toBeTruthy();
    fireEvent.click(screen.getByText('Delete'));
    expect(deleteRun).toHaveBeenCalledWith('run1');
  });

  test('cancelling the confirm dialog deletes nothing', async () => {
    getRuns.mockResolvedValue({ data: [makeRun()] });
    render(<HistoryPanel modelId="m1" model={modelSnapshot} />);
    await screen.findByText('Test run');
    fireEvent.click(screen.getByRole('checkbox', { name: /Select all/i }));
    fireEvent.click(screen.getByText(/Delete 1 selected/));
    fireEvent.click(screen.getByText('Cancel'));
    expect(deleteRun).not.toHaveBeenCalled();
    expect(screen.getByText('Test run')).toBeTruthy();
  });

  test('shows empty state when there are no runs', async () => {
    getRuns.mockResolvedValue({ data: [] });
    render(<HistoryPanel modelId="m1" model={modelSnapshot} />);
    await screen.findByText(/No runs yet/);
  });
});

// 4A (FN-25, widened): the row-level "Compare" affordance is opt-in via
// props — omitted entirely (as every test above does) when the caller
// doesn't wire comparisonIds/onToggleCompare, so HistoryPanel used
// standalone is unaffected.
describe('HistoryPanel — Compare affordance', () => {
  test('no Compare button renders when comparisonIds/onToggleCompare are omitted', async () => {
    getRuns.mockResolvedValue({ data: [makeRun()] });
    render(<HistoryPanel modelId="m1" model={modelSnapshot} />);
    await screen.findByText('Test run');
    expect(screen.queryByText('Compare')).toBeNull();
  });

  test('clicking Compare calls onToggleCompare with the run id', async () => {
    getRuns.mockResolvedValue({ data: [makeRun()] });
    const onToggleCompare = vi.fn();
    render(<HistoryPanel modelId="m1" model={modelSnapshot} comparisonIds={new Set()} onToggleCompare={onToggleCompare} />);
    await screen.findByText('Test run');
    fireEvent.click(screen.getByText('Compare'));
    expect(onToggleCompare).toHaveBeenCalledWith('run1');
  });

  test('a run already in the comparison set shows the active "Comparing ✓" state', async () => {
    getRuns.mockResolvedValue({ data: [makeRun()] });
    render(<HistoryPanel modelId="m1" model={modelSnapshot} comparisonIds={new Set(['run1'])} onToggleCompare={vi.fn()} />);
    await screen.findByText('Test run');
    expect(screen.getByText('Comparing ✓')).toBeTruthy();
    expect(screen.queryByText('Compare')).toBeNull();
  });
});
