import { useState, useRef, useEffect } from 'react';

// Runs one model at a time in a Web Worker. The worker is kept between runs,
// so its per-model caches (modelCache.js) survive, and a run of a model it
// has already seen skips that set-up. Starting a new worker on every run
// threw both away.
//
// A run still in flight is stopped when a new run starts, so a slider never
// waits behind a long run. Every run has an id, which the worker echoes back;
// a reply to an older run is ignored, so a result can never land for the
// wrong run.
export function useSimulation() {
  const [status, setStatus] = useState('idle'); // 'idle' | 'running' | 'complete' | 'error'
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  // { done, total, elapsedMs } from the worker's RUN_PROGRESS — only a run
  // long enough to report one has it; null otherwise.
  const [progress, setProgress] = useState(null);
  const workerRef = useRef(null);
  const runIdRef = useRef(0);
  const busyRef = useRef(false); // a run is sent and not yet answered

  function dropWorker() {
    if (workerRef.current) { workerRef.current.terminate(); workerRef.current = null; }
  }

  useEffect(() => {
    return () => dropWorker();
  }, []);

  function createWorker() {
    const worker = new Worker(new URL('../../engine/worker.js', import.meta.url), { type: 'module' });

    worker.onmessage = (e) => {
      if (e.data.id !== runIdRef.current) return;
      if (e.data.type === 'RUN_PROGRESS') {
        const { done, total, elapsedMs } = e.data;
        setProgress({ done, total, elapsedMs });
      } else if (e.data.type === 'RESULT') {
        busyRef.current = false;
        setResult(e.data.result);
        setStatus('complete');
      } else if (e.data.type === 'ERROR') {
        busyRef.current = false;
        setError(e.data.message);
        setStatus('error');
      }
    };

    worker.onerror = (e) => {
      // A worker that has failed is not reused.
      if (workerRef.current === worker) workerRef.current = null;
      busyRef.current = false;
      worker.terminate();
      setError(e.message || 'Worker error');
      setStatus('error');
    };

    return worker;
  }

  function run(modelSnapshot, config) {
    if (busyRef.current) dropWorker();
    const id = ++runIdRef.current;
    busyRef.current = true;
    setStatus('running');
    setResult(null);
    setError(null);
    setProgress(null);

    if (!workerRef.current) workerRef.current = createWorker();
    workerRef.current.postMessage({ type: 'RUN', id, modelSnapshot, config });
  }

  function cancel() {
    // Any reply still on its way to this run is ignored.
    runIdRef.current += 1;
    busyRef.current = false;
    dropWorker();
    setStatus('idle');
    setResult(null);
    setError(null);
    setProgress(null);
  }

  return { run, cancel, status, result, error, progress };
}
