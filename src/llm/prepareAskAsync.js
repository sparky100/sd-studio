import { prepareAsk } from './askContext.js';

// `run` is the last run ({ result, model, current }) or null.
export function prepareAskAsync(model, question, signal, run = null) {
  return new Promise((resolve, reject) => {
    let worker;
    const abort = () => { worker?.terminate(); reject(new DOMException('Cancelled', 'AbortError')); };
    if (signal.aborted) return abort();
    signal.addEventListener('abort', abort, { once: true });
    const finish = (error, result) => {
      signal.removeEventListener('abort', abort);
      worker?.terminate();
      if (signal.aborted) return;
      error ? reject(error) : resolve(result);
    };
    // Fallback supports environments without Workers; yield so status can paint.
    if (typeof Worker === 'undefined') {
      setTimeout(() => {
        if (signal.aborted) return;
        try { finish(null, prepareAsk(model, question, run)); } catch (e) { finish(e); }
      }, 0);
      return;
    }
    try {
      worker = new Worker(new URL('./askContext.worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => finish(data.error ? new Error(data.error) : null, data.result);
      worker.onerror = () => finish(new Error('Unable to prepare model context. Please retry.'));
      worker.postMessage({ model, question, run });
    } catch (error) { finish(error); }
  });
}
