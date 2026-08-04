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

  test('selects and deletes runs', async () => {
    getRuns.mockResolvedValue({ data: [makeRun()] });
    deleteRun.mockResolvedValue({});
    window.confirm = vi.fn(() => true);
    render(<HistoryPanel modelId="m1" model={modelSnapshot} />);
    await screen.findByText('Test run');
    fireEvent.click(screen.getByRole('checkbox', { name: /Select all/i }));
    fireEvent.click(screen.getByText(/Delete 1 selected/));
    expect(deleteRun).toHaveBeenCalledWith('run1');
  });

  test('shows empty state when there are no runs', async () => {
    getRuns.mockResolvedValue({ data: [] });
    render(<HistoryPanel modelId="m1" model={modelSnapshot} />);
    await screen.findByText(/No runs yet/);
  });
});
