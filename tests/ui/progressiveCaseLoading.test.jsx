import { describe, test, expect, vi, afterEach, beforeAll, afterAll } from 'vitest';
import { render, screen, cleanup, act, renderHook } from '@testing-library/react';
import { useBatchSimulation } from '../../src/ui/execute/useBatchSimulation.js';

// The published case comparison draws the baseline as soon as it lands and
// adds each case as it finishes, sharing the runs between a few workers.

const okResult = (v) => ({ timeSeries: { s1: [v, v, v] }, timeAxis: [0, 1, 2], finalState: { s1: v }, meta: {}, warnings: [] });

// A stand-in Worker that records what it was sent and lets the test reply.
const workers = [];
class FakeWorker {
  constructor() { this.sent = []; this.terminated = false; workers.push(this); }
  postMessage(msg) { this.sent.push(msg); }
  terminate() { this.terminated = true; }
  reply(data) { this.onmessage({ data }); }
}

describe('useBatchSimulation — progressive and parallel', () => {
  const originalWorker = global.Worker;
  beforeAll(() => { global.Worker = FakeWorker; });
  afterAll(() => { global.Worker = originalWorker; });
  afterEach(() => { workers.length = 0; cleanup(); });

  const runs = [0, 1, 2, 3, 4].map(i => ({ label: `r${i}`, modelJson: {}, config: {} }));

  test('deals the runs round-robin, so the baseline is first in the first worker', () => {
    const { result } = renderHook(() => useBatchSimulation());
    act(() => result.current.run(runs, { workers: 2 }));
    expect(workers).toHaveLength(2);
    expect(workers[0].sent[0].runs.map(r => r.label)).toEqual(['r0', 'r2', 'r4']);
    expect(workers[1].sent[0].runs.map(r => r.label)).toEqual(['r1', 'r3']);
    expect(workers[0].sent[0].streamItems).toBe(true);
  });

  test('puts entries back in order and completes only when every worker is done', () => {
    const { result } = renderHook(() => useBatchSimulation());
    act(() => result.current.run(runs, { workers: 2, progressive: true }));
    act(() => workers[1].reply({ type: 'BATCH_ITEM', index: 0, entry: { label: 'r1', result: okResult(1) } }));
    expect(result.current.partial.map(e => e?.label ?? null)).toEqual([null, 'r1', null, null, null]);
    act(() => workers[0].reply({ type: 'BATCH_ITEM', index: 0, entry: { label: 'r0', result: okResult(0) } }));
    act(() => workers[0].reply({ type: 'BATCH_ITEM', index: 1, entry: { label: 'r2', result: okResult(2) } }));
    act(() => workers[0].reply({ type: 'BATCH_ITEM', index: 2, entry: { label: 'r4', result: okResult(4) } }));
    act(() => workers[0].reply({ type: 'BATCH_RESULT', results: null }));
    expect(result.current.status).toBe('running');
    act(() => workers[1].reply({ type: 'BATCH_ITEM', index: 1, entry: { label: 'r3', result: okResult(3) } }));
    act(() => workers[1].reply({ type: 'BATCH_RESULT', results: null }));
    expect(result.current.status).toBe('complete');
    expect(result.current.results.map(e => e.label)).toEqual(['r0', 'r1', 'r2', 'r3', 'r4']);
  });

  test('the default — one worker, not streamed — is unchanged', () => {
    const { result } = renderHook(() => useBatchSimulation());
    act(() => result.current.run(runs));
    expect(workers).toHaveLength(1);
    expect(workers[0].sent[0].streamItems).toBe(false);
    expect(result.current.partial).toBeNull();
    act(() => workers[0].reply({ type: 'BATCH_RESULT', results: runs.map(r => ({ label: r.label, result: okResult(0) })) }));
    expect(result.current.status).toBe('complete');
    expect(result.current.results).toHaveLength(5);
  });

  test('an error in one worker stops them all', () => {
    const { result } = renderHook(() => useBatchSimulation());
    act(() => result.current.run(runs, { workers: 3 }));
    act(() => workers[1].reply({ type: 'ERROR', message: 'boom' }));
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('boom');
    expect(workers.every(w => w.terminated)).toBe(true);
  });
});

describe('comparison helpers', async () => {
  const { comparisonWorkerCount, drawableResults } = await import('../../src/ui/published/PublishedCaseComparison.jsx');

  test('worker count leaves a core free and caps at four', () => {
    expect(comparisonWorkerCount(7, 2)).toBe(1);
    expect(comparisonWorkerCount(7, 4)).toBe(3);
    expect(comparisonWorkerCount(7, 16)).toBe(4);
    expect(comparisonWorkerCount(2, 16)).toBe(2);
    expect(comparisonWorkerCount(7, undefined)).toBe(1);
  });

  test('only the finished prefix is drawn, so a line never changes style', () => {
    const a = { label: 'Baseline' }, b = { label: 'One' }, c = { label: 'Two' };
    expect(drawableResults(null)).toBeNull();
    expect(drawableResults([null, b, c])).toBeNull();
    expect(drawableResults([a, null, c])).toEqual([a]);
    expect(drawableResults([a, b, null])).toEqual([a, b]);
  });
});

// The view itself, with the batch hook stood in for: the baseline is in,
// one case is still running.
const batchState = { current: null };
vi.mock('../../src/ui/execute/useBatchSimulation.js', async (orig) => {
  const real = await orig();
  return {
    useBatchSimulation: (...args) => (batchState.current ? batchState.current : real.useBatchSimulation(...args)),
  };
});
const { gridProps } = vi.hoisted(() => ({ gridProps: { current: null } }));
vi.mock('../../src/ui/execute/ResultsPerVariableGrid.jsx', () => ({
  default: (props) => { gridProps.current = props; return null; },
  ResultsGridToolbar: () => null,
}));

describe('PublishedCaseComparison — while the cases run', () => {
  afterEach(() => { batchState.current = null; gridProps.current = null; cleanup(); });
  const model = {
    stocks: [{ id: 's1', name: 'Capacity', units: 'GW', initialEquation: '10' }],
    flows: [], auxiliaries: [], constants: [],
    goals: [{ id: 'g1', variableId: 's1', label: 'Capacity', metric: 'final', operator: '>=', target: 20 }],
    experimentDefaults: { startTime: 0, stopTime: 2, dt: 1 },
  };
  const cases = [{ id: 'c1', name: 'High', overrides: {} }, { id: 'c2', name: 'Low', overrides: {} }];

  test('shows placeholders until the baseline is in', async () => {
    const { default: PublishedCaseComparison } = await import('../../src/ui/published/PublishedCaseComparison.jsx');
    batchState.current = { run: vi.fn(), status: 'running', results: null, partial: [null, null, null], progress: { done: 0, total: 3 }, error: null };
    render(<PublishedCaseComparison model={model} cases={cases} exposedOutputIds={new Set(['s1'])} config={{}} />);
    expect(screen.getAllByTestId('chart-placeholder').length).toBeGreaterThan(0);
    expect(gridProps.current).toBeNull();
  });

  test('draws the baseline and finished cases, holds the goals and the download', async () => {
    const { default: PublishedCaseComparison } = await import('../../src/ui/published/PublishedCaseComparison.jsx');
    const onBaselineResult = vi.fn();
    batchState.current = {
      run: vi.fn(), status: 'running', results: null,
      partial: [{ label: 'Baseline', result: okResult(10) }, { label: 'High', result: okResult(30) }, null],
      progress: { done: 2, total: 3 }, error: null,
    };
    render(<PublishedCaseComparison model={model} cases={cases} exposedOutputIds={new Set(['s1'])} config={{}} download={{ title: 'T' }} onBaselineResult={onBaselineResult} />);
    expect(gridProps.current).not.toBeNull();
    expect(gridProps.current.comparisonRuns.map(r => r.label)).toEqual(['High']);
    expect(screen.getByText(/1 still to come/)).toBeTruthy();
    expect(screen.queryByText('Goals')).toBeNull();
    expect(screen.queryByText('Download the comparison (PDF)')).toBeNull();
    expect(onBaselineResult).toHaveBeenCalledWith(okResult(10));
  });
});
