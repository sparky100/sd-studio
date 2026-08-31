import React from 'react';
import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, act } from '@testing-library/react';

// Same controllable-fake pattern as ExecutePanel.baseline.test.jsx — a real
// Web Worker is unavailable in jsdom.
vi.mock('../../src/ui/execute/useSimulation.js', () => ({
  useSimulation: () => {
    const [status, setStatus] = React.useState('idle');
    const [result, setResult] = React.useState(null);
    return {
      status, result, error: null, cancel: () => {},
      run: () => {
        setStatus('running');
        setResult(null);
        setStatus('complete');
        setResult({ timeAxis: [0, 1], timeSeries: { s1: [10, 20] } });
      },
    };
  },
}));

// A single shared, externally-resolvable promise lets each test control
// exactly when the "save" settles, so the fixed code's actual behavior
// (nothing shown until createRun settles, then the right one of
// success/error — never both, never the wrong one) is what's under test.
let deferredResolve, deferredReject;
function resetDeferred() {
  return new Promise((resolve, reject) => { deferredResolve = resolve; deferredReject = reject; });
}
vi.mock('../../src/db/models.js', () => ({
  createRun: vi.fn(() => resetDeferred()),
  createScenario: vi.fn(() => Promise.resolve({})),
}));

// RunControls stays real (it's what renders the "✓ Run saved" / "⚠ Couldn't
// save run" text under test) — everything else heavy is stubbed out.
vi.mock('../../src/ui/execute/RunSettingsPanel.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/GoalsPanel.jsx', () => ({ default: () => null, evaluateGoals: () => [] }));
vi.mock('../../src/ui/execute/LiveParameterSliders.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsOverlayChart.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsPerVariableGrid.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsFlowReplay.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsMetricCards.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsTable.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsSection.jsx', () => ({ default: ({ children }) => <div>{children}</div> }));

const { default: ExecutePanel } = await import('../../src/ui/execute/ExecutePanel.jsx');
const { createRun } = await import('../../src/db/models.js');

afterEach(() => { cleanup(); createRun.mockClear(); });

function model() {
  return {
    id: 'm1', name: 'Test',
    stocks: [{ id: 's1', name: 'S' }], flows: [], auxiliaries: [], constants: [],
    experimentDefaults: { stopTime: 1, dt: 1, integrationMethod: 'euler', outputVariables: ['s1'] },
  };
}

// Regression (CR-16/UX-34): the run-record write used to report "✓ Run
// saved" the instant a run completed, regardless of whether the save to
// Run History actually succeeded.
describe('ExecutePanel — run-save status reflects the actual save outcome', () => {
  test('neither indicator shows while the save is still pending', async () => {
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    act(() => { screen.getByRole('button', { name: /Run & Save/ }).click(); });
    await waitFor(() => expect(createRun).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Run saved')).toBeNull();
    expect(screen.queryByText(/Couldn.t save run/)).toBeNull();
  });

  test('a successful save shows the success indicator', async () => {
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    act(() => { screen.getByRole('button', { name: /Run & Save/ }).click(); });
    await waitFor(() => expect(createRun).toHaveBeenCalledTimes(1));
    await act(async () => { deferredResolve({ error: null }); });
    await waitFor(() => expect(screen.getByText('Run saved')).toBeTruthy());
    expect(screen.queryByText(/Couldn.t save run/)).toBeNull();
  });

  test('a failed save shows the failure indicator, never the success text', async () => {
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    act(() => { screen.getByRole('button', { name: /Run & Save/ }).click(); });
    await waitFor(() => expect(createRun).toHaveBeenCalledTimes(1));
    await act(async () => { deferredResolve({ error: new Error('network error') }); });
    await waitFor(() => expect(screen.getByText(/Couldn.t save run/)).toBeTruthy());
    expect(screen.queryByText('Run saved')).toBeNull();
  });
});

// User report: "when I run the model it doesn't give me a chance to name
// it" — a plain Run & Save always auto-generates a label
// (`<model> — <date> — <seed>`) with no naming prompt anywhere in this
// path. lastSavedRun surfaces that generated name as an editable field in
// the toolbar (RunControls' "Saved as …" affordance) right after it saves.
describe('ExecutePanel — the saved run\'s name is surfaced as editable (lastSavedRun)', () => {
  test('a successful save with the inserted row surfaces the generated label as editable', async () => {
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    act(() => { screen.getByRole('button', { name: /Run & Save/ }).click(); });
    await waitFor(() => expect(createRun).toHaveBeenCalledTimes(1));
    await act(async () => { deferredResolve({ data: { id: 'run-123', run_label: 'Test — 01 Jan 2026 — 42' }, error: null }); });
    await waitFor(() => expect(screen.getByText('Saved as')).toBeTruthy());
    expect(screen.getByRole('textbox', { name: /Rename Test/ }).value).toBe('Test — 01 Jan 2026 — 42');
  });

  // Guards the defensive `if (data)` check — a save that succeeds but
  // resolves with no `data` (e.g. a test double, or any future caller that
  // doesn't shape its response exactly like Supabase's .select().single())
  // must still show the success flash without crashing on the naming
  // affordance being unavailable.
  test('a successful save with no returned data still shows success, just no rename affordance', async () => {
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    act(() => { screen.getByRole('button', { name: /Run & Save/ }).click(); });
    await waitFor(() => expect(createRun).toHaveBeenCalledTimes(1));
    await act(async () => { deferredResolve({ error: null }); });
    await waitFor(() => expect(screen.getByText('Run saved')).toBeTruthy());
    expect(screen.queryByText('Saved as')).toBeNull();
  });
});
