import { useCallback, useEffect, useRef, useState } from 'react';
import { runFullLoopAnalysis } from '../../engine/fullLoopAnalysis.js';

// Run → Dominance's full loop analysis (ADR-040): started on request, never
// with a run — it re-runs the model, so it costs about as much as a run
// plus the scoring. Worked out in a Web Worker (directly where there is no
// Worker, as in tests) and kept per run, so leaving the tab and coming back
// doesn't lose it.
//
// Returns { status: 'idle'|'running'|'done'|'error', progress, dominance,
// run, error, start, cancel }.

const cache = new WeakMap(); // result -> { dominance, run }

// The run settings of the result being analysed, so the special run
// reproduces it (its own seed included).
export function fullAnalysisConfig(model, result) {
  const ed = model?.experimentDefaults || {};
  const m = result?.meta || {};
  return {
    stopTime: m.stopTime ?? ed.stopTime,
    dt: m.dt ?? ed.dt,
    startTime: m.startTime ?? ed.startTime ?? 0,
    integrationMethod: m.integrationMethod ?? ed.integrationMethod,
    warmupPeriod: m.warmupPeriod ?? ed.warmupPeriod ?? 0,
    seed: m.seed ?? ed.seed ?? 42,
    stochasticTerms: !!ed.stochasticTerms,
    timeUnit: ed.timeUnit,
    startDate: ed.startDate,
  };
}

export function useFullLoopAnalysis(model, result) {
  const idle = { status: 'idle', progress: null, dominance: null, run: null, error: null };
  const [state, setState] = useState(() => {
    const hit = result ? cache.get(result) : null;
    return hit ? { ...idle, status: 'done', ...hit } : idle;
  });
  const workerRef = useRef(null);

  useEffect(() => {
    const hit = result ? cache.get(result) : null;
    setState(hit ? { ...idle, status: 'done', ...hit } : idle);
    return () => { workerRef.current?.terminate(); workerRef.current = null; };
  }, [result]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = useCallback(() => {
    if (!result || !model) return;
    const config = fullAnalysisConfig(model, result);
    setState({ ...idle, status: 'running', progress: { phase: 'running', done: 0, total: 1 } });
    if (typeof Worker === 'undefined') {
      try {
        const out = runFullLoopAnalysis(model, config);
        const value = { dominance: out.dominance, run: out.run };
        cache.set(result, value);
        setState({ ...idle, status: 'done', ...value });
      } catch (e) {
        setState({ ...idle, status: 'error', error: e.message });
      }
      return;
    }
    const worker = new Worker(new URL('../../engine/worker.js', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    worker.onmessage = (e) => {
      const msg = e.data;
      if (msg.type === 'FULL_LOOP_ANALYSIS_PROGRESS') {
        setState(s => (s.status === 'running' ? { ...s, progress: { phase: msg.phase, done: msg.done, total: msg.total } } : s));
        return;
      }
      worker.terminate();
      workerRef.current = null;
      if (msg.type === 'FULL_LOOP_ANALYSIS_RESULT') {
        const value = { dominance: msg.dominance, run: msg.run };
        cache.set(result, value);
        setState({ ...idle, status: 'done', ...value });
      } else {
        setState({ ...idle, status: 'error', error: msg.message || 'The analysis stopped.' });
      }
    };
    worker.onerror = (e) => { worker.terminate(); workerRef.current = null; setState({ ...idle, status: 'error', error: e.message || 'The analysis stopped.' }); };
    worker.postMessage({ type: 'FULL_LOOP_ANALYSIS', modelSnapshot: model, config });
  }, [model, result]); // eslint-disable-line react-hooks/exhaustive-deps

  const cancel = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    setState(idle);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return { ...state, start, cancel };
}
