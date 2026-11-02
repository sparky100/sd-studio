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

// A selected cycle contains edges, not every chord between its member nodes.
// Full-analysis loops may only supply an ordered node path; use adjacent pairs
// in that case. Resolve ghosts before comparing endpoints. Physical outflow
// pipes run stock→flow while their accumulation effect runs flow→stock.
export function selectedLoopEdgeMatcher(loop, resolve = id => id) {
  if (!loop) return () => true;
  const nodes = loop.nodeIds || [];
  const pair = (from, to) => JSON.stringify([from, to]);
  const pairs = new Set(nodes.map((id, i) => pair(id, nodes[(i + 1) % nodes.length])));
  const links = new Set(loop.linkIds || []);
  return edge => {
    const from = resolve(edge.source), to = resolve(edge.target);
    if (edge.type !== 'causalLink') return pairs.has(pair(from, to)) || pairs.has(pair(to, from));
    if (!pairs.has(pair(from, to))) return false;
    return !links.size || links.has(edge.id) || links.has(`__eq__${from}__${to}`) || links.has(`__pipe__${to}__in`);
  };
}
