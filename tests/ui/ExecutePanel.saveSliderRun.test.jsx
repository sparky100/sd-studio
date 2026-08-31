import React from 'react';
import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, act, fireEvent } from '@testing-library/react';

// C: "Save this preview" used to save a slider run immediately, auto-naming
// it "Slider <time>"/"Slider <date>" — unhelpful, and unfixable after the
// fact (user report: "saving as Slide[r] isn't helpful - perhaps ask for
// name"). It now opens SaveSliderRunDialog first. Mirrors
// ExecutePanel.runSaved.test.jsx's mocking convention (controllable
// useSimulation fake, deferred createRun/createScenario, RunControls kept
// real so its actual button text is what's under test).

vi.mock('../../src/ui/execute/useSimulation.js', () => ({
  useSimulation: () => {
    const [status, setStatus] = React.useState('idle');
    const [result, setResult] = React.useState(null);
    return {
      status, result, error: null, cancel: () => {},
      run: () => {
        setStatus('running');
        setResult(null);
        Promise.resolve().then(() => {
          setStatus('complete');
          setResult({ timeAxis: [0, 1], timeSeries: { s1: [10, 20] } });
        });
      },
    };
  },
}));

vi.mock('../../src/db/models.js', () => ({
  createRun: vi.fn(() => Promise.resolve({})),
  createScenario: vi.fn(() => Promise.resolve({})),
}));
import { createRun, createScenario } from '../../src/db/models.js';

// Stubbed to a button that invokes onRunWithOverrides directly — same
// stub-a-heavy-child-to-a-minimal-button convention as
// ExecutePanel.comparison.test.jsx's RunControls stub.
vi.mock('../../src/ui/execute/LiveParameterSliders.jsx', () => ({
  default: ({ onRunWithOverrides }) => <button onClick={() => onRunWithOverrides({ c1: 0.5 })}>Trigger slider run</button>,
}));
// RunControls stays real (it renders "Save this preview", under test).
vi.mock('../../src/ui/execute/RunSettingsPanel.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/GoalsPanel.jsx', () => ({ default: () => null, evaluateGoals: () => [] }));
vi.mock('../../src/ui/execute/ResultsOverlayChart.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsPerVariableGrid.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsFlowReplay.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsMetricCards.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsTable.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsSection.jsx', () => ({ default: ({ children }) => <div>{children}</div> }));

const { default: ExecutePanel } = await import('../../src/ui/execute/ExecutePanel.jsx');

afterEach(() => { cleanup(); vi.clearAllMocks(); });

function model() {
  return {
    id: 'm1', name: 'Test',
    stocks: [{ id: 's1', name: 'S' }], flows: [], auxiliaries: [],
    constants: [{ id: 'c1', name: 'growth_rate', value: 0.1 }],
    experimentDefaults: { stopTime: 1, dt: 1, integrationMethod: 'euler', outputVariables: ['s1'] },
  };
}

async function triggerSliderRunAndOpenDialog() {
  render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
  act(() => { screen.getByText('Trigger slider run').click(); });
  await waitFor(() => expect(screen.getByText('Save this preview')).toBeTruthy());
  act(() => { screen.getByText('Save this preview').click(); });
}

describe('ExecutePanel — slider-preview save now asks for a name', () => {
  test('clicking "Save this preview" opens the dialog without saving yet', async () => {
    await triggerSliderRunAndOpenDialog();
    expect(screen.getByText('Name')).toBeTruthy(); // dialog field label
    expect(createScenario).not.toHaveBeenCalled();
    expect(createRun).not.toHaveBeenCalled();
  });

  test('the dialog\'s default name is derived from the override, never the bare word "Slider"', async () => {
    await triggerSliderRunAndOpenDialog();
    const input = screen.getByLabelText('Preview name');
    expect(input.value).toBe('growth_rate = 0.5');
    expect(input.value).not.toMatch(/^Slider/);
  });

  test('confirming with an edited name calls createScenario/createRun with that name, not the old auto-name', async () => {
    await triggerSliderRunAndOpenDialog();
    fireEvent.change(screen.getByLabelText('Preview name'), { target: { value: 'Aggressive growth' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(createScenario).toHaveBeenCalled());
    expect(createScenario).toHaveBeenCalledWith('m1', 'u1', 'Aggressive growth', { c1: 0.5 });
    expect(createRun).toHaveBeenCalled();
    const runRecord = createRun.mock.calls[0][0];
    expect(runRecord.run_label).toContain('Aggressive growth');
    expect(runRecord.run_label).not.toMatch(/^Slider/);
    expect(runRecord.experiment_config.sourceType).toBe('slider');
  });

  test('canceling the dialog calls neither createScenario nor createRun', async () => {
    await triggerSliderRunAndOpenDialog();
    fireEvent.click(screen.getByText('Cancel'));
    expect(createScenario).not.toHaveBeenCalled();
    expect(createRun).not.toHaveBeenCalled();
    expect(screen.queryByText('Name')).toBeNull(); // dialog closed
  });

  // Same lastSavedRun affordance as the plain Run & Save path
  // (ExecutePanel.runSaved.test.jsx) — a saved slider-preview run's name
  // (the one just confirmed via the dialog, not a re-derived auto-name)
  // is still further renameable from the toolbar afterwards.
  test('confirming the dialog surfaces the saved row\'s own label as editable', async () => {
    createRun.mockResolvedValueOnce({ data: { id: 'run-456', run_label: 'Aggressive growth — 01 Jan 2026 — 42' }, error: null });
    await triggerSliderRunAndOpenDialog();
    fireEvent.change(screen.getByLabelText('Preview name'), { target: { value: 'Aggressive growth' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(screen.getByText('Saved as')).toBeTruthy());
    expect(screen.getByRole('textbox', { name: /Rename Aggressive growth/ }).value).toBe('Aggressive growth — 01 Jan 2026 — 42');
  });
});
