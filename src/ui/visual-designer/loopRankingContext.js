import { createContext, useContext } from 'react';
import { MATTERS_THRESHOLD } from '../../engine/loopDominanceSummary.js';

// Which loops matter in the latest run, for the Design canvas and its panels
// (the Loops list, the inspector, "How this works"). Provided by
// VisualDesigner from useLoopRanking; null where there is no provider (the
// read-only canvases), and every consumer then behaves as before.
//
// value: {
//   status: 'none' | 'working' | 'ready' | 'error',
//   stale: the run is of an earlier version of the model,
//   byStableId: Map<stableId, ranked loop> (rank order kept in `order`),
//   chipIds: Set of the stableIds that get a canvas chip (top few that matter),
//   onRun: () => void | null, running: boolean,
// }
export const LoopRankingContext = createContext(null);

export function useLoopRankingInfo() {
  return useContext(LoopRankingContext);
}

// How many loops get a chip on the canvas once there is a ranking.
export const CANVAS_CHIP_LOOPS = 5;
// Without a ranking: the shortest loops, at most this many.
export const UNRANKED_CHIP_LOOPS = 20;

// "in charge 51% of the run", "up to 6% of the behaviour", or "minor".
export function shareWords(entry) {
  if (!entry) return null;
  if (entry.dominantFraction > 0) return `in charge ${Math.max(1, Math.round(entry.dominantFraction * 100))}% of the run`;
  if (entry.matters) return `up to ${Math.round(entry.peakShare * 100)}% of the behaviour`;
  return `minor (never ${Math.round(MATTERS_THRESHOLD * 100)}% of the behaviour)`;
}

// Index a loopRanking result for the context.
export function indexRanking(ranking) {
  const byStableId = new Map();
  (ranking?.loops || []).forEach((l, i) => byStableId.set(l.stableId, { ...l, order: i }));
  const chipIds = new Set((ranking?.loops || []).filter(l => l.matters).slice(0, CANVAS_CHIP_LOOPS).map(l => l.stableId));
  return { byStableId, chipIds };
}
