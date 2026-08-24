import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

// Mock the worker-backed hook — this file tests the panel's own logic
// (variable selection, cap, the run→matrix pipeline), not the worker
// plumbing itself (covered by batchRun.test.js / extremeConditions4E.test.js
// at the engine level).
const mockRun = vi.fn();
let mockState = { status: 'idle', results: null, progress: { done: 0, total: 0 }, error: null };
vi.mock('../../src/ui/execute/useBatchSimulation.js', () => ({
  useBatchSimulation: () => ({ run: mockRun, cancel: vi.fn(), ...mockState }),
}));

const { default: RealityChecksPanel } = await import('../../src/ui/execute/RealityChecksPanel.jsx');

afterEach(() => { cleanup(); vi.clearAllMocks(); mockState = { status: 'idle', results: null, progress: { done: 0, total: 0 }, error: null }; });

function model(extra = {}) {
  return {
    stocks: [], flows: [],
    auxiliaries: [{ id: 'y', name: 'y', units: '', equation: 'k' }],
    constants: [{ id: 'k', name: 'K', units: '', value: 5, min: null, max: null }],
    tableFunctions: [], causalLinks: [], goals: [], evidence: [], backingLinks: [], referenceModes: [],
    subscriptRanges: [],
    experimentDefaults: {},
    ...extra,
  };
}

describe('RealityChecksPanel — parameter selection', () => {
  test('lists every overridable constant, pre-selected', () => {
    render(<RealityChecksPanel model={model()} />);
    const cb = screen.getByLabelText('K');
    expect(cb.checked).toBe(true);
  });

  test('unchecking a variable is reflected in the selected count', () => {
    render(<RealityChecksPanel model={model()} />);
    expect(screen.getByText(/1 of 1 parameters/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('K'));
    expect(screen.getByText(/0 of 1 parameters/)).toBeTruthy();
  });

  test('Run battery is disabled once every variable is deselected', () => {
    render(<RealityChecksPanel model={model()} />);
    fireEvent.click(screen.getByLabelText('K'));
    expect(screen.getByText('▶ Run battery').disabled).toBe(true);
  });

  test('no constants in the model shows a guidance message, not an empty table', () => {
    render(<RealityChecksPanel model={model({ constants: [] })} />);
    expect(screen.getByText(/No constants to stress-test/)).toBeTruthy();
  });
});

describe('RealityChecksPanel — running the battery', () => {
  test('clicking Run battery calls the batch hook with 2 runs (zero + extreme) for one selected constant', () => {
    render(<RealityChecksPanel model={model()} />);
    fireEvent.click(screen.getByText('▶ Run battery'));
    expect(mockRun).toHaveBeenCalledTimes(1);
    const runs = mockRun.mock.calls[0][0];
    expect(runs.length).toBe(2);
    expect(runs[0].modelJson.constants[0].value).toBe(0);
    expect(runs[1].modelJson.constants[0].value).toBe(50); // 10x the constant's value of 5, no saved max
  });

  test('a completed battery renders a matrix row per case, flagging an errored case', () => {
    mockState = {
      status: 'complete',
      results: [
        { label: 'K = 0 (zero)', error: 'Division by zero' },
        { label: 'K = 50 (extreme)', result: { timeSeries: { y: [50, 50] }, timeAxis: [0, 1], warnings: [] } },
      ],
      progress: { done: 2, total: 2 }, error: null,
    };
    render(<RealityChecksPanel model={model()} />);
    fireEvent.click(screen.getByText('▶ Run battery'));

    expect(screen.getByText('K = 0 (zero)')).toBeTruthy();
    expect(screen.getByText('K = 50 (extreme)')).toBeTruthy();
    expect(screen.getByText(/One or more cases flagged a structural issue/)).toBeTruthy();
  });

  test('a fully clean battery reports no issues found', () => {
    mockState = {
      status: 'complete',
      results: [
        { label: 'K = 0 (zero)', result: { timeSeries: { y: [0, 0] }, timeAxis: [0, 1], warnings: [] } },
        { label: 'K = 50 (extreme)', result: { timeSeries: { y: [50, 50] }, timeAxis: [0, 1], warnings: [] } },
      ],
      progress: { done: 2, total: 2 }, error: null,
    };
    render(<RealityChecksPanel model={model()} />);
    fireEvent.click(screen.getByText('▶ Run battery'));
    expect(screen.getByText(/No structural issues found/)).toBeTruthy();
  });

  test('clicking a row expands its detail (warnings and/or failed goals)', () => {
    mockState = {
      status: 'complete',
      results: [
        { label: 'K = 0 (zero)', result: { timeSeries: { y: [0, 0] }, timeAxis: [0, 1], warnings: ["Stock 'S' clamped at zero (nonNegative)"] } },
        { label: 'K = 50 (extreme)', result: { timeSeries: { y: [50, 50] }, timeAxis: [0, 1], warnings: [] } },
      ],
      progress: { done: 2, total: 2 }, error: null,
    };
    render(<RealityChecksPanel model={model()} />);
    fireEvent.click(screen.getByText('▶ Run battery'));
    fireEvent.click(screen.getByText('K = 0 (zero)'));
    expect(screen.getByText(/clamped at zero/)).toBeTruthy();
  });

  test('a battery run that flags a failed always/never goal surfaces it in the expanded row', () => {
    mockState = {
      status: 'complete',
      results: [
        { label: 'K = 0 (zero)', result: { timeSeries: { y: [0, 0] }, timeAxis: [0, 1], warnings: [] } },
        { label: 'K = 50 (extreme)', result: { timeSeries: { y: [50, 50] }, timeAxis: [0, 1], warnings: [] } },
      ],
      progress: { done: 2, total: 2 }, error: null,
    };
    const goals = [{ id: 'g1', label: 'y stays low', variableId: 'y', metric: 'always', operator: '<', target: 10 }];
    render(<RealityChecksPanel model={model({ goals })} />);
    fireEvent.click(screen.getByText('▶ Run battery'));
    fireEvent.click(screen.getByText('K = 50 (extreme)'));
    expect(screen.getByText(/first violated at t=0/)).toBeTruthy();
  });

  test('the run failing outright shows an error banner, not a crash', () => {
    mockState = { status: 'error', results: null, progress: { done: 0, total: 0 }, error: 'worker crashed' };
    render(<RealityChecksPanel model={model()} />);
    fireEvent.click(screen.getByText('▶ Run battery'));
    expect(screen.getByText(/Battery failed to run: worker crashed/)).toBeTruthy();
  });
});
