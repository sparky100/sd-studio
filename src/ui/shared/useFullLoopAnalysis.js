import { useCallback, useEffect, useRef, useState } from 'react';
import { runFullLoopAnalysis } from '../../engine/fullLoopAnalysis.js';

// Run → Dominance's full loop analysis (ADR-040): started on request, never
// with a run — it re-runs the model, so it costs about as much as a run
// plus the scoring. Worked out in a Web Worker (directly where there is no
// Worker, as in tests) and kept per run, so leaving the tab and coming back
// doesn't lose it.
//
// `target` (a variable id, or null for the whole model) ranks loops for one
// output; each target is its own analysis, kept separately.
//
// Returns { status: 'idle'|'running'|'done'|'error', progress, dominance,
// run, error, target, start(target), cancel }.

const cache = new WeakMap(); // result -> Map(target key -> { dominance, run })
const keyOf = target => target || '';
function cachedFor(result, target) {
  return result ? cache.get(result)?.get(keyOf(target)) || null : null;
}
// The whole-model full analysis already run for this result, or null —
// so AI Insights explains the same loops the Dominance page shows.
export function fullLoopDominanceFor(result) {
  return cachedFor(result, null)?.dominance || null;
}
function remember(result, target, value) {
  if (!cache.has(result)) cache.set(result, new Map());
  cache.get(result).set(keyOf(target), value);
}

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
  const idle = { status: 'idle', progress: null, dominance: null, run: null, error: null, target: null };
  const [state, setState] = useState(() => {
    const hit = cachedFor(result, null);
    return hit ? { ...idle, status: 'done', ...hit } : idle;
  });
  const workerRef = useRef(null);

  useEffect(() => {
    const hit = cachedFor(result, null);
    setState(hit ? { ...idle, status: 'done', ...hit } : idle);
    return () => { workerRef.current?.terminate(); workerRef.current = null; };
  }, [result]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = useCallback((target = null) => {
    if (!result || !model) return;
    workerRef.current?.terminate();
    workerRef.current = null;
    const hit = cachedFor(result, target);
    if (hit) { setState({ ...idle, status: 'done', target, ...hit }); return; }
    const config = fullAnalysisConfig(model, result);
    setState({ ...idle, status: 'running', target, progress: { phase: 'running', done: 0, total: 1 } });
    if (typeof Worker === 'undefined') {
      try {
        const out = runFullLoopAnalysis(model, config, { target });
        const value = { dominance: out.dominance, run: out.run };
        remember(result, target, value);
        setState({ ...idle, status: 'done', target, ...value });
      } catch (e) {
        setState({ ...idle, status: 'error', target, error: e.message });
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
        remember(result, target, value);
        setState({ ...idle, status: 'done', target, ...value });
      } else {
        setState({ ...idle, status: 'error', target, error: msg.message || 'The analysis stopped.' });
      }
    };
    worker.onerror = (e) => { worker.terminate(); workerRef.current = null; setState({ ...idle, status: 'error', target, error: e.message || 'The analysis stopped.' }); };
    worker.postMessage({ type: 'FULL_LOOP_ANALYSIS', modelSnapshot: model, config, target });
  }, [model, result]); // eslint-disable-line react-hooks/exhaustive-deps

  const cancel = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    setState(idle);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return { ...state, start, cancel };
}
