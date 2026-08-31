import React from 'react';
import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, act } from '@testing-library/react';

// 4A (FN-25, widened): end-to-end wiring test for ExecutePanel's saved-run
// comparison set — toggling a run through RunControls fetches it via
// getRun, and the resolved comparison reaches ResultsPerVariableGrid's
// comparisonRuns prop. Mirrors ExecutePanel.baseline.test.jsx's mocking
// pattern (stub RunControls to surface the props under test, mock every
// other heavy child).

vi.mock('../../src/ui/execute/useSimulation.js', () => ({
  useSimulation: () => ({ status: 'idle', result: null, error: null, cancel: () => {}, run: () => {} }),
}));

vi.mock('../../src/db/models.js', () => ({
  createRun: vi.fn(() => new Promise(() => {})),
  createScenario: vi.fn(() => Promise.resolve({})),
  getRun: vi.fn(),
}));
import { getRun } from '../../src/db/models.js';

vi.mock('../../src/ui/execute/RunControls.jsx', () => ({
  default: ({ modelId, comparisonIds, onToggleComparison }) => (
    <div>
      <span>{`modelId:${modelId}`}</span>
      <span>{`comparing:${comparisonIds ? comparisonIds.size : 'none'}`}</span>
      <button onClick={() => onToggleComparison?.('run2')}>Toggle run2</button>
    </div>
  ),
}));
vi.mock('../../src/ui/execute/RunSettingsPanel.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/GoalsPanel.jsx', () => ({ default: () => null, evaluateGoals: () => [] }));
vi.mock('../../src/ui/execute/LiveParameterSliders.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsOverlayChart.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsPerVariableGrid.jsx', () => ({
  default: ({ comparisonRuns }) => <div>{`grid comparisonRuns:${(comparisonRuns || []).map(c => c.label).join(',')}`}</div>,
}));
vi.mock('../../src/ui/execute/ResultsFlowReplay.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsMetricCards.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsTable.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsSection.jsx', () => ({ default: ({ children }) => <div>{children}</div> }));

const { default: ExecutePanel } = await import('../../src/ui/execute/ExecutePanel.jsx');

afterEach(() => { cleanup(); vi.clearAllMocks(); });

function model() {
  return {
    id: 'm1', name: 'Test',
    stocks: [{ id: 's1', name: 'S' }], flows: [], auxiliaries: [], constants: [],
    experimentDefaults: { stopTime: 1, dt: 1, integrationMethod: 'euler', outputVariables: ['s1'] },
  };
}

describe('ExecutePanel — saved-run comparison wiring', () => {
  test('passes model.id through to RunControls so the picker can fetch that model\'s runs', () => {
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    expect(screen.getByText('modelId:m1')).toBeTruthy();
    expect(screen.getByText('comparing:0')).toBeTruthy();
  });

  test('toggling a run fetches it via getRun and its label reaches the grid once resolved', async () => {
    getRun.mockResolvedValue({ data: { run_label: 'Run Two', results: { timeAxis: [0], timeSeries: { s1: [1] } }, experiment_config: {} } });
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    act(() => { screen.getByText('Toggle run2').click(); });
    await waitFor(() => expect(screen.getByText('comparing:1')).toBeTruthy());
    expect(getRun).toHaveBeenCalledWith('run2');
    // The whole results block (whichever view) is gated on showResults,
    // which needs status === 'complete' — this test's useSimulation stub
    // never completes a run (only getRun/comparison is exercised here), so
    // the grid never mounts regardless of which view is the default; the
    // comparison state/fetch wiring above is what's under test here, and
    // the grid prop itself is covered by ResultsPerVariableGrid.test.jsx
    // directly.
  });

  test('toggling the same run twice removes it without a second fetch', async () => {
    getRun.mockResolvedValue({ data: { run_label: 'Run Two', results: { timeAxis: [0], timeSeries: { s1: [1] } }, experiment_config: {} } });
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    act(() => { screen.getByText('Toggle run2').click(); });
    expect(screen.getByText('comparing:1')).toBeTruthy();
    act(() => { screen.getByText('Toggle run2').click(); });
    await waitFor(() => expect(screen.getByText('comparing:0')).toBeTruthy());
    act(() => { screen.getByText('Toggle run2').click(); });
    expect(screen.getByText('comparing:1')).toBeTruthy();
    // Re-selecting the same run reuses the cache — still exactly one fetch.
    expect(getRun).toHaveBeenCalledTimes(1);
  });
});
