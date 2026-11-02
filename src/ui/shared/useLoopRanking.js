import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { computeLoopDominance } from '../../engine/loopDominance.js';
import { loopRanking, groupByDesignLoop } from '../../engine/loopDominanceSummary.js';
import { fullLoopDominanceFor, subscribeFullLoopAnalysis } from './useFullLoopAnalysis.js';

// Which loops matter in a finished run (loopDominanceSummary.loopRanking),
// for the Design canvas and its panels. The scoring runs in a Web Worker so
// a large model never blocks the canvas, and the answer is kept per run (and
// per model structure), so switching tabs or dragging a node never asks
// again. Where there is no Worker (tests), it is worked out directly.
//
// Returns { ranking, status }: status is 'none' (no result passed),
// 'working', 'ready' or 'error'.

const STRUCTURE = ['stocks', 'flows', 'auxiliaries', 'constants', 'causalLinks', 'tableFunctions'];
const cache = new WeakMap(); // result -> [{ refs, ranking }]

function cached(model, result) {
  const refs = STRUCTURE.map(f => model?.[f]);
  const hit = (cache.get(result) || []).find(e => e.refs.every((r, i) => r === refs[i]));
  return { refs, ranking: hit?.ranking || null };
}

function remember(result, refs, ranking) {
  const list = cache.get(result) || [];
  list.unshift({ refs, ranking });
  cache.set(result, list.slice(0, 4));
}

export function useLoopRanking(model, result) {
  const full = useSyncExternalStore(
    useCallback(listener => subscribeFullLoopAnalysis(result, listener), [result]),
    useCallback(() => fullLoopDominanceFor(result, model), [result, model]),
    () => null,
  );
  const fullRanking = useMemo(() => {
    if (!full) return null;
    const grouped = groupByDesignLoop(full);
    const ranking = loopRanking(grouped);
    const paths = new Map(grouped.loops.map(loop => [loop.stableId, loop]));
    return { ...ranking, method: 'full', loops: ranking.loops.map(loop => ({ ...paths.get(loop.stableId), ...loop })) };
  }, [full]);
  const [state, setState] = useState(() => {
    if (!result) return { ranking: null, status: 'none' };
    const { ranking } = cached(model, result);
    return ranking ? { ranking, status: 'ready' } : { ranking: null, status: 'working' };
  });

  useEffect(() => {
    if (fullRanking) return undefined;
    if (!result || !model) { setState({ ranking: null, status: 'none' }); return undefined; }
    const { refs, ranking } = cached(model, result);
    if (ranking) { setState({ ranking, status: 'ready' }); return undefined; }

    if (typeof Worker === 'undefined') {
      try {
        const r = loopRanking(computeLoopDominance(model, result));
        remember(result, refs, r);
        setState({ ranking: r, status: 'ready' });
      } catch {
        setState({ ranking: null, status: 'error' });
      }
      return undefined;
    }

    setState({ ranking: null, status: 'working' });
    let done = false;
    const worker = new Worker(new URL('../../engine/worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      done = true;
      worker.terminate();
      if (e.data.type === 'LOOP_RANKING_RESULT') {
        remember(result, refs, e.data.ranking);
        setState({ ranking: e.data.ranking, status: 'ready' });
      } else {
        setState({ ranking: null, status: 'error' });
      }
    };
    worker.onerror = () => { done = true; worker.terminate(); setState({ ranking: null, status: 'error' }); };
    worker.postMessage({ type: 'LOOP_RANKING', modelSnapshot: model, result });
    return () => { if (!done) worker.terminate(); };
    // Scoring reads only the structure arrays and the run, so a drag (new
    // graph) or a note edit doesn't ask again.
  }, [result, fullRanking, ...STRUCTURE.map(f => model?.[f])]); // eslint-disable-line react-hooks/exhaustive-deps

  const fullState = useMemo(() => fullRanking ? { ranking: fullRanking, status: 'ready' } : null, [fullRanking]);
  return fullState || state;
}
