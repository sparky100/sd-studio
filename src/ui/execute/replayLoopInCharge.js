// "Which loop is in charge" at each replay position, for the Run tab's
// Diagram view. Reads a loop dominance result (loopDominance.js, ADR-036):
// one entry per recorded interval with the dominant loop's id and every
// loop's share.
//
// Dominance can flick between two loops for a step or two where their
// shares cross. Shown raw during playback, the highlight and caption would
// flicker, so runs of the same dominant loop shorter than `minLen` intervals
// are folded into the run before them (or after, at the very start). The
// Dominance tab keeps the exact, unsmoothed picture.

export function smoothedDominantIds(intervals, minLen) {
  const n = intervals?.length || 0;
  if (n === 0) return [];
  const segs = [];
  for (let i = 0; i < n; i++) {
    const id = intervals[i].dominantLoopId ?? null;
    const last = segs[segs.length - 1];
    if (last && last.id === id) last.len++;
    else segs.push({ id, len: 1 });
  }
  // Fold short segments into a neighbour, then merge equal neighbours.
  const folded = [];
  for (const s of segs) {
    const prev = folded[folded.length - 1];
    if (prev && (s.len < minLen || prev.id === s.id)) { prev.len += s.len; continue; }
    folded.push({ ...s });
  }
  if (folded.length > 1 && segs[0].len < minLen && folded[0].len < minLen) {
    folded[1].len += folded[0].len;
    folded.shift();
  }
  const ids = [];
  for (const s of folded) for (let k = 0; k < s.len; k++) ids.push(s.id);
  return ids;
}

export function replayMinSegment(intervalCount) {
  return Math.max(2, Math.round(intervalCount * 0.02));
}

// { loop, share } at a scrub index, or null when nothing is in charge (no
// loops, no score for that step, or the analysis isn't available for this
// model). Interval i covers steps i -> i+1, so the last step reads the last
// interval.
export function loopInChargeAt(dom, smoothedIds, scrubIndex) {
  const intervals = dom?.intervals;
  if (!intervals?.length || scrubIndex == null) return null;
  const i = Math.max(0, Math.min(scrubIndex, intervals.length - 1));
  const id = smoothedIds[i];
  if (!id) return null;
  const loop = dom.loops.find(l => l.id === id);
  if (!loop) return null;
  const share = intervals[i].shares.find(s => s.loopId === id)?.share ?? null;
  return { loop, share };
}

// Edge-matcher input for the canvas (loopEdgeFilter.js's
// selectedLoopEdgeMatcher): the loop's variables in order, and its link ids
// when the analysis recorded them (a loop's stableId is its link ids
// joined by '|').
export function loopEdgeSpec(loop) {
  if (!loop) return null;
  const linkIds = loop.linkIds || (loop.stableId && !loop.stableId.startsWith('design:') ? loop.stableId.split('|') : []);
  return { nodeIds: loop.baseNodeIds || loop.nodeIds || [], linkIds };
}
