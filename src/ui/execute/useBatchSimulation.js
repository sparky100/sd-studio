import { useState, useRef, useEffect } from 'react';

// Runs N model/config variants in a single Web Worker via the RUN_BATCH message
// type (src/engine/worker.js). Shared by SensitivityPanel and ScenarioPanel so
// both reuse one worker-lifecycle implementation instead of duplicating it.
export function useBatchSimulation() {
  const [status, setStatus] = useState('idle'); // 'idle' | 'running' | 'complete' | 'error'
  const [results, setResults] = useState(null); // [{ label, result, error }]
  const [progress, setProgress] = useState({ done: 0, total: 0, label: null });
  const [error, setError] = useState(null);
  const workerRef = useRef(null);

  useEffect(() => {
    return () => { if (workerRef.current) workerRef.current.terminate(); };
  }, []);

  // runs: [{ label, modelJson, config }]
  function run(runs) {
    if (workerRef.current) { workerRef.current.terminate(); workerRef.current = null; }
    setStatus('running');
    setResults(null);
    setError(null);
    setProgress({ done: 0, total: runs.length, label: null });

    const worker = new Worker(new URL('../../engine/worker.js', import.meta.url), { type: 'module' });
    workerRef.current = worker;

    worker.onmessage = (e) => {
      if (e.data.type === 'BATCH_PROGRESS') {
        setProgress({ done: e.data.done, total: e.data.total, label: e.data.label });
      } else if (e.data.type === 'BATCH_RESULT') {
        setResults(e.data.results);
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

    worker.postMessage({ type: 'RUN_BATCH', runs });
  }

  function cancel() {
    if (workerRef.current) { workerRef.current.terminate(); workerRef.current = null; }
    setStatus('idle');
    setResults(null);
    setError(null);
  }

  return { run, cancel, status, results, progress, error };
}
