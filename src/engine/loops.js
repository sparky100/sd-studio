// Feedback loop detection: R (reinforcing) and B (balancing) classification.
// Uses DFS cycle detection on the causal graph.

import { parseEquation, getReferencedVariables } from './equations.js';

/**
 * detectLoops(model) → { reinforcing: Loop[], balancing: Loop[] }
 * Loop: { id, label, nodeIds, linkIds, stableId, type: 'R' | 'B' }
 *
 * stableId is a content-derived identifier (sorted, joined linkIds) used to
 * target a loop from the generic backingLinks layer — unlike id/label
 * (R1/B2, discovery-order, can shift if unrelated links are added
 * elsewhere in the model), stableId only changes if THIS loop's own link
 * membership changes, which is the correct time for an attached backing
 * link to go stale rather than silently reattaching to a different loop.
 *
 * linkIds mixes real causalLinks ids with synthetic "__pipe__"-prefixed ids
 * for implicit sourceStock→flow→destStock plumbing edges (those aren't
 * assertions that can carry backing links, so callers checking backing
 * status can just match against real causalLinks ids directly — the
 * synthetic ones never collide).
 */
export function detectLoops(model) {
  const { stocks = [], flows = [], auxiliaries = [], constants = [], causalLinks = [] } = model;

  // Build adjacency list: nodeId → [{ to, negative, linkId }]
  const adj = {};
  const allIds = [...stocks, ...flows, ...auxiliaries, ...constants].map(v => v.id);
  for (const id of allIds) adj[id] = [];

  // Causal links
  for (const link of causalLinks) {
    if (!adj[link.fromId]) adj[link.fromId] = [];
    adj[link.fromId].push({ to: link.toId, negative: link.polarity === '-', linkId: link.id });
  }

  // Flow connections: sourceStock → flow → destStock (implicit from flow node)
  for (const flow of flows) {
    if (flow.sourceStockId && flow.id) {
      if (!adj[flow.sourceStockId]) adj[flow.sourceStockId] = [];
      adj[flow.sourceStockId].push({ to: flow.id, negative: false, linkId: `__pipe__${flow.id}__in` });
    }
    if (flow.destStockId && flow.id) {
      if (!adj[flow.id]) adj[flow.id] = [];
      adj[flow.id].push({ to: flow.destStockId, negative: false, linkId: `__pipe__${flow.id}__out` });
    }
  }

  // Outflow balancing feedback: when a flow's rate depends on its source
  // stock, the flow drains that stock, creating a balancing loop.
  // Add a negative edge flow → sourceStock for those flows.
  const allNames = new Set([...stocks, ...flows, ...auxiliaries, ...constants].map(v => v.name));
  allNames.add('TIME');
  allNames.add('DATE');
  const stockById = Object.fromEntries(stocks.map(s => [s.id, s]));
  for (const flow of flows) {
    if (!flow.sourceStockId || !flow.id || !flow.equation) continue;
    const source = stockById[flow.sourceStockId];
    if (!source) continue;
    const parsed = parseEquation(flow.equation, allNames);
    if (!parsed.ok) continue;
    const refs = getReferencedVariables(parsed.ast);
    if (refs.has(source.name)) {
      if (!adj[flow.id]) adj[flow.id] = [];
      adj[flow.id].push({ to: source.id, negative: true, linkId: `__pipe__${flow.id}__feedback` });
    }
  }

  // Find all simple cycles using DFS
  const cycles = [];
  const visited = new Set();
  const stack = [];
  const stackSet = new Set();

  function dfs(nodeId) {
    if (stackSet.has(nodeId)) {
      // Found a cycle — extract it
      const cycleStart = stack.indexOf(nodeId);
      if (cycleStart !== -1) {
        cycles.push(stack.slice(cycleStart));
      }
      return;
    }
    if (visited.has(nodeId)) return;
    visited.add(nodeId);
    stack.push(nodeId);
    stackSet.add(nodeId);

    for (const edge of (adj[nodeId] || [])) {
      dfs(edge.to);
    }

    stack.pop();
    stackSet.delete(nodeId);
  }

  for (const id of allIds) {
    visited.clear();
    dfs(id);
  }

  // Restarting the DFS from every node (needed to find cycles unreachable
  // from an arbitrary single start) rediscovers the same underlying cycle
  // once per node it passes through before finding it — a 5-node loop gets
  // reported as up to 5 differently-rotated duplicates. A cycle is defined
  // by which variables participate, not which one the traversal happened to
  // start at, so dedupe by node membership before classifying.
  const seenCycleKeys = new Set();
  const uniqueCycles = [];
  for (const cycle of cycles) {
    const key = [...cycle].sort().join(' ');
    if (seenCycleKeys.has(key)) continue;
    seenCycleKeys.add(key);
    uniqueCycles.push(cycle);
  }

  // Classify cycles
  const reinforcing = [];
  const balancing = [];
  let rCount = 0, bCount = 0;

  for (const cycle of uniqueCycles) {
    // Count negative links in the cycle, and collect each edge's link id
    let negativeCount = 0;
    const linkIds = [];
    for (let i = 0; i < cycle.length; i++) {
      const from = cycle[i];
      const to = cycle[(i + 1) % cycle.length];
      const edges = adj[from] || [];
      const edge = edges.find(e => e.to === to);
      if (edge) {
        if (edge.negative) negativeCount++;
        linkIds.push(edge.linkId);
      }
    }

    const isBalancing = negativeCount % 2 !== 0;
    const loop = {
      id: isBalancing ? `B${++bCount}` : `R${++rCount}`,
      label: isBalancing ? `B${bCount}` : `R${rCount}`,
      nodeIds: cycle,
      linkIds,
      stableId: linkIds.slice().sort().join('|'),
      type: isBalancing ? 'B' : 'R',
    };

    if (isBalancing) balancing.push(loop);
    else reinforcing.push(loop);
  }

  return { reinforcing, balancing };
}
