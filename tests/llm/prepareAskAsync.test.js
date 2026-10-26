import { test, expect, vi, afterEach } from 'vitest';
import { prepareAskAsync } from '../../src/llm/prepareAskAsync.js';
afterEach(() => vi.unstubAllGlobals());
test('cancelling context preparation terminates the worker and rejects promptly', async () => {
  let worker;
  vi.stubGlobal('Worker', class { constructor() { worker = this; } postMessage() {} terminate = vi.fn(); });
  const controller = new AbortController();
  const result = prepareAskAsync({}, 'question', controller.signal);
  controller.abort();
  await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  expect(worker.terminate).toHaveBeenCalledOnce();
});
test('worker context errors are surfaced and the worker is released', async () => {
  let worker;
  vi.stubGlobal('Worker', class { constructor() { worker = this; } postMessage() { queueMicrotask(() => this.onmessage({data:{error:'Unreadable model'}})); } terminate = vi.fn(); });
  await expect(prepareAskAsync({}, 'question', new AbortController().signal)).rejects.toThrow('Unreadable model');
  expect(worker.terminate).toHaveBeenCalledOnce();
});
