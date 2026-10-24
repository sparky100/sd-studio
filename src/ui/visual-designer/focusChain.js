// C4 (streams C, "focus and context"): the focus dims everything outside a
// node's dependency neighbourhood. "Direct" focus keeps the node and its
// immediate neighbours (the original behaviour). "Full chain" keeps everything
// that feeds the node, directly or through others, and everything the node
// feeds in turn. Pure module, no React/DOM, same convention as
// loopEdgeFilter.js.

// Walks the directed edges from every seed, one way, and returns the ids
// reached, seeds included. Cycles are fine: each id is visited once.
function reach(seeds, adjacency) {
  const seen = new Set(seeds);
  const queue = [...seeds];
  while (queue.length > 0) {
    const id = queue.shift();
    for (const next of adjacency.get(id) || []) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

// Every node that feeds a seed (upstream) or is fed by it (downstream),
// transitively. `edges` are {source, target}: a dependency runs source to
// target. Returns a fresh Set, so the caller can keep it in state.
export function dependencyChain(seeds, edges) {
  const downstream = new Map();
  const upstream = new Map();
  const add = (map, key, value) => {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(value);
  };
  for (const e of edges || []) {
    add(downstream, e.source, e.target);
    add(upstream, e.target, e.source);
  }
  const ids = new Set(seeds);
  for (const id of reach(seeds, downstream)) ids.add(id);
  for (const id of reach(seeds, upstream)) ids.add(id);
  return ids;
}
