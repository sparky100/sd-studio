import React from 'react';
import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, act } from '@testing-library/react';

// 4C (FN-14): the causes-strip modal — ExecutePanel owns traceRootId and
// renders CausesStripPanel as an overlay once a Trace click fires.

vi.mock('../../src/ui/execute/useSimulation.js', () => ({
  useSimulation: () => {
    const [status, setStatus] = React.useState('idle');
    const [result, setResult] = React.useState(null);
    return {
      status, result, error: null, cancel: () => {},
      run: () => { setStatus('running'); setResult(null); setStatus('complete'); setResult({ timeAxis: [0, 1], timeSeries: { s1: [10, 20] } }); },
    };
  },
}));
vi.mock('../../src/db/models.js', () => ({
  createRun: vi.fn(() => new Promise(() => {})),
  createScenario: vi.fn(() => Promise.resolve({})),
  getRun: vi.fn(),
}));
vi.mock('../../src/ui/execute/RunControls.jsx', () => ({
  default: ({ onRun }) => (
    <div>
      <button onClick={onRun}>Run</button>
    </div>
  ),
}));
vi.mock('../../src/ui/execute/RunSettingsPanel.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/GoalsPanel.jsx', () => ({ default: () => null, evaluateGoals: () => [] }));
vi.mock('../../src/ui/execute/LiveParameterSliders.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsOverlayChart.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsPerVariableGrid.jsx', () => ({
  default: ({ onTraceVariable }) => <button onClick={() => onTraceVariable('s1')}>Trace s1</button>,
}));
vi.mock('../../src/ui/execute/ResultsFlowReplay.jsx', () => ({ default: () => <div>FLOW_REPLAY</div> }));
vi.mock('../../src/ui/execute/ResultsMetricCards.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsTable.jsx', () => ({ default: () => null }));
vi.mock('../../src/ui/execute/ResultsSection.jsx', () => ({ default: ({ children }) => <div>{children}</div> }));
vi.mock('../../src/ui/execute/CausesStripPanel.jsx', () => ({
  default: ({ rootId, onClose }) => (
    <div>
      {`CAUSES_STRIP:${rootId}`}
      <button onClick={onClose}>Close strip</button>
    </div>
  ),
}));

const { default: ExecutePanel } = await import('../../src/ui/execute/ExecutePanel.jsx');

afterEach(cleanup);

function model() {
  return {
    id: 'm1', name: 'Test',
    stocks: [{ id: 's1', name: 'S' }], flows: [], auxiliaries: [], constants: [],
    experimentDefaults: { stopTime: 1, dt: 1, integrationMethod: 'euler', outputVariables: ['s1'] },
  };
}

describe('ExecutePanel — causes-strip modal (4C)', () => {
  test('does not render the strip until a Trace click fires', async () => {
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    expect(screen.queryByText(/CAUSES_STRIP/)).toBeNull();
  });

  test('clicking Trace opens the strip rooted on that variable, and Close dismisses it', async () => {
    render(<ExecutePanel model={model()} userId="u1" onResult={() => {}} onChange={() => {}} />);
    act(() => { screen.getByText('Run').click(); });
    // Per variable is the default view now, so the grid (and its Trace
    // button) is already showing once the run completes — no view switch
    // needed first, unlike when Flow was the default.
    await waitFor(() => expect(screen.getByText('Trace s1')).toBeTruthy());
    act(() => { screen.getByText('Trace s1').click(); });
    expect(screen.getByText('CAUSES_STRIP:s1')).toBeTruthy();
    act(() => { screen.getByText('Close strip').click(); });
    expect(screen.queryByText(/CAUSES_STRIP/)).toBeNull();
  });
});
