import { useState, useRef, useEffect } from 'react';

export function useSimulation() {
  const [status, setStatus] = useState('idle'); // 'idle' | 'running' | 'complete' | 'error'
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  // { done, total, elapsedMs } from the worker's RUN_PROGRESS — only a run
  // long enough to report one has it; null otherwise.
  const [progress, setProgress] = useState(null);
  const workerRef = useRef(null);

  useEffect(() => {
    return () => { if (workerRef.current) workerRef.current.terminate(); };
  }, []);

  function run(modelSnapshot, config) {
    if (workerRef.current) { workerRef.current.terminate(); workerRef.current = null; }
    setStatus('running');
    setResult(null);
    setError(null);
    setProgress(null);

    const worker = new Worker(new URL('../../engine/worker.js', import.meta.url), { type: 'module' });
    workerRef.current = worker;

    worker.onmessage = (e) => {
      if (e.data.type === 'RUN_PROGRESS') {
        const { done, total, elapsedMs } = e.data;
        setProgress({ done, total, elapsedMs });
      } else if (e.data.type === 'RESULT') {
        setResult(e.data.result);
        setStatus('complete');
        worker.terminate();
        workerRef.current = null;
      } else if (e.data.type === 'ERROR') {
        setError(e.data.message);
        setStatus('error');
        worker.terminate();
        workerRef.current = null;
      }
    };

    worker.onerror = (e) => {
      setError(e.message || 'Worker error');
      setStatus('error');
      worker.terminate();
      workerRef.current = null;
    };

    worker.postMessage({ type: 'RUN', modelSnapshot, config });
  }

  function cancel() {
    if (workerRef.current) { workerRef.current.terminate(); workerRef.current = null; }
    setStatus('idle');
    setResult(null);
    setError(null);
    setProgress(null);
  }

  return { run, cancel, status, result, error, progress };
}
