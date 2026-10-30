import { useState, useRef, useEffect } from 'react';

// Runs N model/config variants in a Web Worker via the RUN_BATCH message
// type (src/engine/worker.js). Shared by SensitivityPanel and ScenarioPanel so
// both reuse one worker-lifecycle implementation instead of duplicating it.
//
// `run(runs, { progressive, workers })`:
//
//   progressive — each run's entry lands in `partial` (one slot per run,
//     null until that run finishes) as soon as it is done, so a caller can
//     draw the baseline while the cases are still running. Off by default:
//     a 300-run sweep has no use for 300 re-renders.
//   workers — how many workers to share the runs between (default 1). The
//     runs are dealt round-robin, so run 0 (the baseline, by convention)
//     is first in the first worker's queue and lands first. Each worker
//     has its own per-model cache (modelCache.js), so a worker validates
//     and sorts the model once for its share of the runs.
//
// `results` is the same order-preserving [{ label, result, error }] in
// every mode, set once when the whole batch is done.
export function useBatchSimulation() {
  const [status, setStatus] = useState('idle'); // 'idle' | 'running' | 'complete' | 'error'
  const [results, setResults] = useState(null); // [{ label, result, error }]
  const [partial, setPartial] = useState(null); // progressive only: [entry | null]
  const [progress, setProgress] = useState({ done: 0, total: 0, label: null });
  const [error, setError] = useState(null);
  const workersRef = useRef([]);
  const busyRef = useRef(false); // a batch is sent and not yet finished

  function terminateAll() {
    for (const w of workersRef.current) w.terminate();
    workersRef.current = [];
  }

  useEffect(() => terminateAll, []);

  // runs: [{ label, modelJson, config }]
  function run(runs, { progressive = false, workers = 1 } = {}) {
    // A batch still in flight is stopped, as before. Idle workers are kept
    // for the next batch, so their per-model caches survive.
    if (busyRef.current) terminateAll();
    busyRef.current = true;
    setStatus('running');
    setResults(null);
    setPartial(progressive ? new Array(runs.length).fill(null) : null);
    setError(null);
    setProgress({ done: 0, total: runs.length, label: null });

    const count = Math.max(1, Math.min(Math.floor(workers) || 1, runs.length));
    // The pool is this batch's size: surplus workers stop, missing ones start.
    while (workersRef.current.length > count) workersRef.current.pop().terminate();
    // Which runs each worker takes, by their index in `runs`.
    const shares = Array.from({ length: count }, () => []);
    runs.forEach((_, i) => shares[i % count].push(i));

    const collected = new Array(runs.length).fill(null);
    let done = 0;
    let finishedWorkers = 0;
    let failed = false;

    function fail(message) {
      if (failed) return;
      failed = true;
      busyRef.current = false;
      terminateAll();
      setError(message);
      setStatus('error');
    }

    shares.forEach((indices, k) => {
      let worker = workersRef.current[k];
      if (!worker) {
        worker = new Worker(new URL('../../engine/worker.js', import.meta.url), { type: 'module' });
        workersRef.current[k] = worker;
      }

      worker.onmessage = (e) => {
        if (failed) return;
        const msg = e.data;
        if (msg.type === 'BATCH_ITEM') {
          const index = indices[msg.index];
          collected[index] = msg.entry;
          if (progressive) setPartial(collected.slice());
        } else if (msg.type === 'BATCH_PROGRESS') {
          done += 1;
          setProgress({ done, total: runs.length, label: msg.label });
        } else if (msg.type === 'BATCH_RESULT') {
          // A streamed batch has already delivered every entry.
          if (msg.results) msg.results.forEach((entry, k) => { collected[indices[k]] = entry; });
          finishedWorkers += 1;
          if (finishedWorkers === count) {
            busyRef.current = false;
            setResults(collected.slice());
            setStatus('complete');
          }
        } else if (msg.type === 'ERROR') {
          fail(msg.message);
        }
      };

      worker.onerror = (e) => fail(e.message || 'Worker error');

      worker.postMessage({
        type: 'RUN_BATCH',
        runs: indices.map(i => runs[i]),
        // Streaming is only worth its extra messages when someone is
        // drawing results as they land, or when the entries have to be
        // put back in order from several workers anyway.
        streamItems: progressive || count > 1,
      });
    });
  }

  function cancel() {
    busyRef.current = false;
    terminateAll();
    setStatus('idle');
    setResults(null);
    setPartial(null);
    setError(null);
  }

  return { run, cancel, status, results, partial, progress, error };
}
