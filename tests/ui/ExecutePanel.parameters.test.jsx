import React from 'react';
import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';

// New "Parameters" section (user report: "for a saved run I should be able
// to see the parameters settings" -> mirrored into the live Run tab too)
// and sub-model grouping. Mirrors ExecutePanel.baseline.test.jsx's mocking
// pattern (stub the heavy simulation hook, mock every other heavy child)
// but deliberately leaves ResultsSection/ResultsSubGroup/
// ResultsParametersSection REAL, since those are exactly what's under test
// here.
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
          setResult({ timeAxis: [0, 1], timeSeries: { s1: [10, 20], s2: [1, 2] } });
        });
      },
    };
  },
}));

vi.mock('../../src/db/models.js', () => ({
  createRun: vi.fn(() => new Promise(() => {})),
  createScenario: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../../src/ui/execute/RunControls.jsx', () => ({
  default: ({ onRun }) => <button onClick={onRun}>Run</button>,
}));
vi.mock('../../src/ui/execute/RunSettingsPanel.jsx', () => ({
  default: ({ revealSection }) => <div>{`SETTINGS${revealSection ? ' REVEAL' : ''}`}</div>,
}));
vi.mock('../../src/ui/execute/GoalsPanel.jsx', () => ({
  default: () => <div>GOALS_EDITOR</div>,
  evaluateGoals: () => [],
}));
vi.mock('../../src/ui/execute/LiveParameterSliders.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsOverlayChart.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsPerVariableGrid.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsFlowReplay.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsTable.jsx', () => ({ default: () => null }));

const { default: ExecutePanel } = await import('../../src/ui/execute/ExecutePanel.jsx');

afterEach(cleanup);

function model(overrides = {}) {
  return {
    id: 'm1', name: 'Test',
    stocks: [{ id: 's1', name: 'S', initialEquation: '50' }], flows: [], auxiliaries: [],
    constants: [{ id: 'c1', name: 'Growth Rate', value: 0.1 }],
    experimentDefaults: { stopTime: 1, dt: 1, integrationMethod: 'euler', outputVariables: ['s1'] },
    ...overrides,
  };
}

describe('ExecutePanel — At a glance is the setup entry point', () => {
  test('Edit goals opens the editor in place, and Done editing closes it — even before a run', () => {
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    expect(screen.getByTestId('results-at-a-glance')).toBeTruthy();
    expect(screen.queryByText('GOALS_EDITOR')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit goals' }));
    expect(screen.getByText('GOALS_EDITOR')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done editing' }));
    expect(screen.queryByText('GOALS_EDITOR')).toBeNull();
  });

  test('Choose headline figures opens Settings and reveals the Headline figures group', () => {
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    expect(screen.queryByText('SETTINGS')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Choose headline figures' }));
    expect(screen.getByText('SETTINGS REVEAL')).toBeTruthy();
  });
});

describe('ExecutePanel — Parameters section', () => {
  test('shows the model\'s current parameter values once results are showing', async () => {
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    act(() => { screen.getByText('Run').click(); });
    // Parameters starts collapsed now — expand it to reach its rows.
    await screen.findByText('Parameters');
    act(() => { screen.getByText('Parameters').click(); });
    await screen.findByText('Growth Rate');
    expect(screen.getByText('0.10')).toBeTruthy(); // formatDisplayNumber: 2dp below magnitude 1
    expect(screen.getByText('50')).toBeTruthy(); // the stock's own initial value
  });

  test('no results yet -> no Parameters section rendered at all', () => {
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    expect(screen.queryByText('Growth Rate')).toBeNull();
  });

  test('groups Parameters by sub-model when the model uses them, plus an Ungrouped bucket', async () => {
    const grouped = model({
      subModels: [{ id: 'sm1', name: 'Core' }],
      stocks: [
        { id: 's1', name: 'S', initialEquation: '50', subModelId: 'sm1' },
        { id: 's2', name: 'S2', initialEquation: '5' }, // ungrouped — separates Metrics into 2 groups too
      ],
      constants: [
        { id: 'c1', name: 'Growth Rate', value: 0.1, subModelId: 'sm1' },
        { id: 'c2', name: 'Other', value: 1 }, // ungrouped
      ],
      experimentDefaults: { stopTime: 1, dt: 1, integrationMethod: 'euler', outputVariables: ['s1', 's2'] },
    });
    render(<ExecutePanel model={grouped} userId="u1" onResult={() => {}} onChange={() => {}} />);
    act(() => { screen.getByText('Run').click(); });
    // Parameters starts collapsed — expand it to reach the group headings.
    await screen.findByText('Parameters');
    act(() => { screen.getByText('Parameters').click(); });
    await screen.findByText('Growth Rate');
    // The Parameters section groups under "Core" and the ungrouped bucket.
    expect(screen.getAllByText('Core').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Ungrouped').length).toBeGreaterThanOrEqual(1);
  });

  test('a model with no sub-models shows no group headers at all (no regression)', async () => {
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    act(() => { screen.getByText('Run').click(); });
    await screen.findByText('Parameters');
    act(() => { screen.getByText('Parameters').click(); });
    await screen.findByText('Growth Rate');
    expect(screen.queryByText('Ungrouped')).toBeNull();
  });
});
