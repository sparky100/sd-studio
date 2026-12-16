import React from 'react';
import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, act, fireEvent } from '@testing-library/react';

// The run's snapshot is what the engine would simulate; capture it.
const runs = [];
vi.mock('../../src/ui/execute/useSimulation.js', () => ({
  useSimulation: () => {
    const [status, setStatus] = React.useState('idle');
    const [result, setResult] = React.useState(null);
    return {
      status, result, error: null, cancel: () => {},
      run: (snapshot) => {
        runs.push(snapshot);
        setStatus('complete');
        setResult({ timeAxis: [0, 1], timeSeries: { s1: [10, 20] } });
      },
    };
  },
}));

vi.mock('../../src/db/models.js', () => ({
  createRun: vi.fn(() => Promise.resolve({ data: { id: 'r1' }, error: null })),
  createScenario: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../../src/ui/execute/RunSettingsPanel.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/GoalsPanel.jsx', () => ({ default: () => null, evaluateGoals: () => [] }));
vi.mock('../../src/ui/execute/LiveParameterSliders.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsOverlayChart.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsPerVariableGrid.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsFlowReplay.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsTable.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsSection.jsx', () => ({ default: ({ children }) => <div>{children}</div> }));

const { default: ExecutePanel } = await import('../../src/ui/execute/ExecutePanel.jsx');
const { createRun } = await import('../../src/db/models.js');

afterEach(() => { cleanup(); createRun.mockClear(); runs.length = 0; });

function model() {
  return {
    id: 'm1', name: 'Test',
    stocks: [{ id: 's1', name: 'S', initialValue: 10 }], flows: [], auxiliaries: [],
    constants: [{ id: 'c1', name: 'growth', value: 0.1 }, { id: 'c2', name: 'cap', value: 5 }],
    experimentDefaults: { stopTime: 1, dt: 1, integrationMethod: 'euler', outputVariables: ['s1'] },
  };
}

const SCENARIOS = [
  { id: 'sc1', name: 'Fast growth', overrides: { c1: 0.3 } },
  { id: 'sc2', name: 'Low cap', overrides: { c2: 2 } },
];

// The panel with its scenario choice held as ExecuteShell holds it.
function Harness({ initial = null, onResult = () => {} }) {
  const [scenarioId, setScenarioId] = React.useState(initial);
  return (
    <ExecutePanel
      model={model()} userId="u1" onResult={onResult} onChange={() => {}}
      scenarios={SCENARIOS} scenarioId={scenarioId} onScenarioChange={setScenarioId}
    />
  );
}

describe('ExecutePanel — run a saved scenario instead of the base model', () => {
  test('the picker offers Base model and every scenario, and defaults to Base', () => {
    render(<Harness />);
    const picker = screen.getByLabelText('Scenario to run');
    expect(picker.value).toBe('');
    expect([...picker.options].map(o => o.textContent)).toEqual(['Base model', 'Fast growth', 'Low cap']);
  });

  test('no scenarios, no picker', () => {
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    expect(screen.queryByLabelText('Scenario to run')).toBeNull();
  });

  test('Run & Save on the base model runs the model as it is', async () => {
    render(<Harness />);
    act(() => { screen.getByRole('button', { name: /Run & Save/ }).click(); });
    await waitFor(() => expect(createRun).toHaveBeenCalledTimes(1));
    expect(runs[0].constants.find(c => c.id === 'c1').value).toBe(0.1);
    const record = createRun.mock.calls[0][0];
    expect(record.run_label).toMatch(/^Test — /);
    expect(record.experiment_config.sourceType).toBeUndefined();
    expect(screen.queryByTestId('scenario-run-note')).toBeNull();
  });

  test('choosing a scenario runs the model with its values, saved and named as that scenario', async () => {
    const onResult = vi.fn();
    render(<Harness onResult={onResult} />);
    fireEvent.change(screen.getByLabelText('Scenario to run'), { target: { value: 'sc1' } });
    act(() => { screen.getByRole('button', { name: /Run & Save/ }).click(); });
    await waitFor(() => expect(createRun).toHaveBeenCalledTimes(1));

    expect(runs[0].constants.find(c => c.id === 'c1').value).toBe(0.3);
    expect(runs[0].constants.find(c => c.id === 'c2').value).toBe(5);

    const record = createRun.mock.calls[0][0];
    expect(record.run_label).toMatch(/^Test · Fast growth — /);
    expect(record.experiment_config).toMatchObject({ sourceType: 'scenario', scenarioId: 'sc1', scenarioName: 'Fast growth' });
    expect(record.model_snapshot.constants.find(c => c.id === 'c1').value).toBe(0.3);

    expect(onResult).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ scenarioName: 'Fast growth', sliderRun: false }));
    expect(screen.getByTestId('scenario-run-note').textContent).toMatch(/Showing scenario "Fast growth": the base model with 1 value changed/);
  });

  test('the Run button says which scenario it will run', () => {
    render(<Harness initial="sc2" />);
    expect(screen.getByRole('button', { name: /Run & Save/ }).title).toMatch(/scenario "Low cap"/);
  });

  test('switching back to Base model runs the base model again', async () => {
    render(<Harness initial="sc1" />);
    fireEvent.change(screen.getByLabelText('Scenario to run'), { target: { value: '' } });
    act(() => { screen.getByRole('button', { name: /Run & Save/ }).click(); });
    await waitFor(() => expect(createRun).toHaveBeenCalledTimes(1));
    expect(runs[0].constants.find(c => c.id === 'c1').value).toBe(0.1);
  });
});
