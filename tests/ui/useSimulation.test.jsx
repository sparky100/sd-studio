import { describe, test, expect, vi, afterEach } from 'vitest';
import { cleanup, renderHook, act } from '@testing-library/react';
import { useSimulation } from '../../src/ui/execute/useSimulation.js';

// A stand-in Worker that records what it was sent and lets the test reply.
const workers = [];
class FakeWorker {
  constructor() { this.sent = []; this.terminated = false; workers.push(this); }
  postMessage(msg) { this.sent.push(msg); }
  terminate() { this.terminated = true; }
  reply(data) { this.onmessage({ data }); }
}

const result = (v) => ({ timeAxis: [0], timeSeries: { s: [v] }, finalState: { s: v } });

describe('useSimulation — one worker kept between runs', () => {
  afterEach(() => { workers.length = 0; cleanup(); vi.unstubAllGlobals(); });

  test('the second run reuses the worker the first run started', () => {
    vi.stubGlobal('Worker', FakeWorker);
    const { result: hook } = renderHook(() => useSimulation());
    act(() => hook.current.run({ id: 'a' }, {}));
    act(() => workers[0].reply({ type: 'RESULT', id: 1, result: result(1) }));
    expect(hook.current.status).toBe('complete');
    act(() => hook.current.run({ id: 'b' }, {}));
    expect(workers).toHaveLength(1);
    expect(workers[0].terminated).toBe(false);
    expect(workers[0].sent[1]).toMatchObject({ type: 'RUN', id: 2 });
    act(() => workers[0].reply({ type: 'RESULT', id: 2, result: result(2) }));
    expect(hook.current.result).toEqual(result(2));
  });

  test('a reply to an older run is ignored', () => {
    vi.stubGlobal('Worker', FakeWorker);
    const { result: hook } = renderHook(() => useSimulation());
    act(() => hook.current.run({ id: 'a' }, {}));
    const first = workers[0];
    act(() => hook.current.run({ id: 'b' }, {}));
    // The run in flight was stopped, so its worker is replaced.
    expect(first.terminated).toBe(true);
    act(() => first.reply({ type: 'RESULT', id: 1, result: result(1) }));
    expect(hook.current.status).toBe('running');
    expect(hook.current.result).toBeNull();
  });

  test('cancel stops the worker, and the next run starts a new one', () => {
    vi.stubGlobal('Worker', FakeWorker);
    const { result: hook } = renderHook(() => useSimulation());
    act(() => hook.current.run({ id: 'a' }, {}));
    act(() => workers[0].reply({ type: 'RESULT', id: 1, result: result(1) }));
    act(() => hook.current.cancel());
    expect(workers[0].terminated).toBe(true);
    expect(hook.current.status).toBe('idle');
    act(() => hook.current.run({ id: 'b' }, {}));
    expect(workers).toHaveLength(2);
  });

  test('a worker error stops that worker and reports the error', () => {
    vi.stubGlobal('Worker', FakeWorker);
    const { result: hook } = renderHook(() => useSimulation());
    act(() => hook.current.run({ id: 'a' }, {}));
    act(() => workers[0].onerror({ message: 'boom' }));
    expect(workers[0].terminated).toBe(true);
    expect(hook.current.status).toBe('error');
    expect(hook.current.error).toBe('boom');
    act(() => hook.current.run({ id: 'b' }, {}));
    expect(workers).toHaveLength(2);
  });
});
