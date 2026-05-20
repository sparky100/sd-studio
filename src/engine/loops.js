// Feedback loop detection: R (reinforcing) and B (balancing) classification.
// Uses DFS cycle detection on the causal graph.

/**
 * detectLoops(model) → { reinforcing: Loop[], balancing: Loop[] }
 * Loop: { id, label, nodeIds, type: 'R' | 'B' }
 */
export function detectLoops(model) {
  const { stocks = [], flows = [], auxiliaries = [], constants = [], causalLinks = [] } = model;

  // Build adjacency list: nodeId → [{ targetId, isNegative }]
  const adj = {};
  const allIds = [...stocks, ...flows, ...auxiliaries, ...constants].map(v => v.id);
  for (const id of allIds) adj[id] = [];

  // Causal links
  for (const link of causalLinks) {
    if (!adj[link.fromId]) adj[link.fromId] = [];
    adj[link.fromId].push({ to: link.toId, negative: link.polarity === '-' });
  }

  // Flow connections: sourceStock → flow → destStock (implicit from flow node)
  for (const flow of flows) {
    if (flow.sourceStockId && flow.id) {
      if (!adj[flow.sourceStockId]) adj[flow.sourceStockId] = [];
      adj[flow.sourceStockId].push({ to: flow.id, negative: false });
    }
    if (flow.destStockId && flow.id) {
      if (!adj[flow.id]) adj[flow.id] = [];
      adj[flow.id].push({ to: flow.destStockId, negative: false });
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

  // Classify cycles
  const reinforcing = [];
  const balancing = [];
  let rCount = 0, bCount = 0;

  for (const cycle of cycles) {
    // Count negative links in the cycle
    let negativeCount = 0;
    for (let i = 0; i < cycle.length; i++) {
      const from = cycle[i];
      const to = cycle[(i + 1) % cycle.length];
      const edges = adj[from] || [];
      const edge = edges.find(e => e.to === to);
      if (edge && edge.negative) negativeCount++;
    }

    const isBalancing = negativeCount % 2 !== 0;
    const loop = {
      id: isBalancing ? `B${++bCount}` : `R${++rCount}`,
      label: isBalancing ? `B${bCount}` : `R${rCount}`,
      nodeIds: cycle,
      type: isBalancing ? 'B' : 'R',
    };

    if (isBalancing) balancing.push(loop);
    else reinforcing.push(loop);
  }

  return { reinforcing, balancing };
}
