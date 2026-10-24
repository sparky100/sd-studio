// C2 (streams C, "loop-edge filter"): the "Loop links only" view option
// hides causal links that lie on no feedback loop, so the canvas shows the
// structure that produces behaviour and drops the rest. Pure module, no
// React/DOM, same convention as ghosts.js and autoGhosting.js. The loop list
// comes from detectLoops (engine/loops.js), so this reuses the loop
// detection the Design canvas already runs; nothing new is computed.

// The ids of every causal link that lies on at least one loop. A loop's
// linkIds mix causal-link ids with synthetic ids for pipe edges; only the
// causal-link ids can match an edge here, so the extra ids are harmless.
export function causalLinkIdsOnLoops(loops) {
  const ids = new Set();
  for (const loop of loops || []) {
    for (const id of loop.linkIds || []) ids.add(id);
  }
  return ids;
}

// True when an edge should be drawn. Only causal links are ever hidden, and
// only while the filter is on. Pipes, and every other edge kind, always stay.
export function keepEdgeForLoopFilter(edge, { loopOnly, loopLinkIds }) {
  if (!loopOnly || edge.type !== 'causalLink') return true;
  return loopLinkIds.has(edge.id);
}
