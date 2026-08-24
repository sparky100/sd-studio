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
 *
 * CR-12 (4B/ADR-034), fixed: classification now walks the ACTUAL edges the
 * DFS traversed (not a post-hoc `.find()` search that could pick the wrong
 * one of two parallel edges between the same node pair), and dedup is by
 * sorted edge-id set (not node-set membership, which used to collapse two
 * genuinely distinct elementary cycles sharing the same nodes into one).
 *
 * Known remaining limitation, deliberately not fixed here (documented per
 * the review's own "document or fix" framing, not silently left): this is
 * still one DFS run per candidate start node with a `visited` guard, not
 * Johnson's algorithm — it is not guaranteed to enumerate EVERY elementary
 * cycle in a graph with multiple cycles sharing nodes across more than one
 * strongly-connected structure. Concretely, if node X's DFS run happens to
 * exhaust (mark visited) a node via a non-cycle-closing branch before an
 * alternate branch that would have closed a different cycle through it,
 * that cycle can go unfound by X's run — and only surfaces at all if some
 * OTHER start node's DFS run happens to reach it via a different edge
 * order. Every cycle this function DOES report is classified correctly
 * (see the CR-12 fix above); the residual risk is a possible false NEGATIVE
 * (a real loop never surfacing) in unusually tangled multi-cycle graphs,
 * never a false positive or a misclassification. Tracked for a future
 * increment (Johnson's algorithm, ~80 lines) if this proves to bite in
 * practice; not a Phase 4 blocker.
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

  // Find all simple cycles using DFS. CR-12 fix: the traversal tracks the
  // ACTUAL edge objects taken along the current path (edgeStack), in
  // lockstep with the node path (stack) — not just node ids. A cycle is
  // recorded as { nodeIds, edges }, where edges[i] is the real edge object
  // used to go from nodeIds[i] to nodeIds[i+1] (edges[last] closes the loop
  // back to nodeIds[0]). This is what makes classification below exact even
  // when a node pair carries PARALLEL edges (e.g. a stock→flow pair with
  // both the implicit positive pipe edge and an explicit negative causal
  // link) — the edge actually walked is known, not re-derived by searching
  // adjacency for "some edge to this target" after the fact.
  const cycles = [];
  const visited = new Set();
  const stack = [];
  const stackSet = new Set();
  const edgeStack = []; // parallel to stack: edgeStack[i] connects stack[i] -> stack[i+1]

  function dfs(nodeId) {
    if (stackSet.has(nodeId)) {
      // Found a cycle — extract it. Invariant: stack.length === edgeStack.length
      // at every dfs() invocation (both grow/shrink together, one push per
      // level), so slicing both from the same cycleStart index yields
      // exactly cycle.length edges: edgeStack[cycleStart..stack.length-2]
      // are the path edges, and the LAST element (just pushed by the caller
      // right before this recursive call) is the edge that closes the loop
      // back to nodeId.
      const cycleStart = stack.indexOf(nodeId);
      if (cycleStart !== -1) {
        cycles.push({ nodeIds: stack.slice(cycleStart), edges: edgeStack.slice(cycleStart) });
      }
      return;
    }
    if (visited.has(nodeId)) return;
    visited.add(nodeId);
    stack.push(nodeId);
    stackSet.add(nodeId);

    for (const edge of (adj[nodeId] || [])) {
      edgeStack.push(edge);
      dfs(edge.to);
      edgeStack.pop();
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
  // reported as up to 5 differently-rotated duplicates. CR-12 fix: dedupe by
  // sorted EDGE ids (exactly what stableId below is), not sorted node
  // membership — two genuinely distinct elementary cycles that happen to
  // pass through the same set of nodes (a real, if uncommon, SD structure —
  // e.g. two different feedback paths between the same stocks) used to
  // collapse into whichever one the DFS discovery order happened to keep;
  // now both survive, each under its own edges-derived identity. This is a
  // strict refinement, never a narrowing: any cycle that was already being
  // reported keeps the exact same edges and therefore the exact same
  // stableId (pinned by a regression test) — there is no backingLinks
  // migration hazard, only previously-hidden loops becoming visible.
  const seenCycleKeys = new Set();
  const uniqueCycles = [];
  for (const cycle of cycles) {
    const key = cycle.edges.map(e => e.linkId).sort().join('|');
    if (seenCycleKeys.has(key)) continue;
    seenCycleKeys.add(key);
    uniqueCycles.push(cycle);
  }

  // Classify cycles
  const reinforcing = [];
  const balancing = [];
  let rCount = 0, bCount = 0;

  for (const cycle of uniqueCycles) {
    // Count negative links in the cycle, over the edges ACTUALLY traversed
    // (no re-search, no parallel-edge ambiguity — see the DFS comment above).
    let negativeCount = 0;
    const linkIds = [];
    for (const edge of cycle.edges) {
      if (edge.negative) negativeCount++;
      linkIds.push(edge.linkId);
    }

    const isBalancing = negativeCount % 2 !== 0;
    const loop = {
      id: isBalancing ? `B${++bCount}` : `R${++rCount}`,
      label: isBalancing ? `B${bCount}` : `R${rCount}`,
      nodeIds: cycle.nodeIds,
      linkIds,
      stableId: linkIds.slice().sort().join('|'),
      type: isBalancing ? 'B' : 'R',
    };

    if (isBalancing) balancing.push(loop);
    else reinforcing.push(loop);
  }

  return { reinforcing, balancing };
}
