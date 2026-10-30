import { describe, test, expect, afterEach, afterAll } from 'vitest';
import { cleanup, renderHook, act } from '@testing-library/react';
import { useBatchSimulation } from '../../src/ui/execute/useBatchSimulation.js';

// A stand-in Worker that records what it was sent and lets the test reply.
const workers = [];
class FakeWorker {
  constructor() { this.sent = []; this.terminated = false; workers.push(this); }
  postMessage(msg) { this.sent.push(msg); }
  terminate() { this.terminated = true; }
  reply(data) { this.onmessage({ data }); }
}

const runs = [0, 1, 2, 3].map(i => ({ label: `r${i}`, modelJson: {}, config: {} }));

describe('useBatchSimulation — workers kept between batches', () => {
  const originalWorker = global.Worker;
  global.Worker = FakeWorker;
  afterEach(() => { workers.length = 0; cleanup(); });
  afterAll(() => { global.Worker = originalWorker; });

  test('a second batch reuses the workers the first batch started', () => {
    const { result } = renderHook(() => useBatchSimulation());
    act(() => result.current.run(runs, { workers: 2 }));
    act(() => workers[0].reply({ type: 'BATCH_RESULT', results: null }));
    act(() => workers[1].reply({ type: 'BATCH_RESULT', results: null }));
    expect(result.current.status).toBe('complete');
    expect(workers).toHaveLength(2);
    expect(workers.some(w => w.terminated)).toBe(false);

    act(() => result.current.run(runs, { workers: 2 }));
    expect(workers).toHaveLength(2);
    expect(workers[0].sent[1]).toMatchObject({ type: 'RUN_BATCH' });
    expect(workers[1].sent[1]).toMatchObject({ type: 'RUN_BATCH' });
  });

  test('cancel stops the kept workers', () => {
    const { result } = renderHook(() => useBatchSimulation());
    act(() => result.current.run(runs, { workers: 2 }));
    act(() => workers[0].reply({ type: 'BATCH_RESULT', results: null }));
    act(() => workers[1].reply({ type: 'BATCH_RESULT', results: null }));
    act(() => result.current.cancel());
    expect(workers.every(w => w.terminated)).toBe(true);
  });

  test('a batch that is still running is stopped by the next batch', () => {
    const { result } = renderHook(() => useBatchSimulation());
    act(() => result.current.run(runs, { workers: 1 }));
    act(() => result.current.run(runs, { workers: 1 }));
    expect(workers[0].terminated).toBe(true);
    expect(workers).toHaveLength(2);
  });
});

