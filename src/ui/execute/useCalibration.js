import { useState, useRef, useEffect } from 'react';

// 4D (FN-12): runs a calibration search in a Web Worker via the CALIBRATE
// message type (src/engine/worker.js). Mirrors useBatchSimulation.js's own
// worker-lifecycle shape, with one deliberate difference: cancel() here is
// COOPERATIVE (posts CANCEL_CALIBRATE and waits for the worker's own
// CALIBRATE_RESULT, which still carries the best point found so far) rather
// than a hard `worker.terminate()` — a long calibration run has a
// meaningful partial result worth keeping; useBatchSimulation's plain runs
// don't (there's nothing to report for a run that never finished).
export function useCalibration() {
  const [status, setStatus] = useState('idle'); // 'idle' | 'running' | 'complete' | 'cancelled' | 'error'
  const [outcome, setOutcome] = useState(null); // calibrateModel()'s return shape
  const [progress, setProgress] = useState({ evaluations: 0, total: 0, bestPayoff: Infinity });
  const [error, setError] = useState(null);
  const workerRef = useRef(null);

  useEffect(() => {
    return () => { if (workerRef.current) workerRef.current.terminate(); };
  }, []);

  // paramSpecs: [{ id, min, max }]. options: { maxEvaluations, restarts, seed }.
  function run(modelSnapshot, paramSpecs, config, options = {}) {
    if (workerRef.current) { workerRef.current.terminate(); workerRef.current = null; }
    setStatus('running');
    setOutcome(null);
    setError(null);
    setProgress({ evaluations: 0, total: options.maxEvaluations ?? 500, bestPayoff: Infinity });

    const worker = new Worker(new URL('../../engine/worker.js', import.meta.url), { type: 'module' });
    workerRef.current = worker;

    worker.onmessage = (e) => {
      if (e.data.type === 'CALIBRATE_PROGRESS') {
        setProgress({ evaluations: e.data.evaluations, total: e.data.total, bestPayoff: e.data.bestPayoff });
      } else if (e.data.type === 'CALIBRATE_RESULT') {
        setOutcome(e.data.outcome);
        setStatus(e.data.cancelled ? 'cancelled' : 'complete');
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

    worker.postMessage({
      type: 'CALIBRATE', modelSnapshot, config, paramSpecs,
      maxEvaluations: options.maxEvaluations, restarts: options.restarts, seed: options.seed,
    });
  }

  function cancel() {
    if (workerRef.current) workerRef.current.postMessage({ type: 'CANCEL_CALIBRATE' });
  }

  function reset() {
    if (workerRef.current) { workerRef.current.terminate(); workerRef.current = null; }
    setStatus('idle');
    setOutcome(null);
    setError(null);
  }

  return { run, cancel, reset, status, outcome, progress, error };
}
