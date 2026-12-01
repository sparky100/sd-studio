// Elementary-cycle enumeration for a directed multigraph — Johnson's
// algorithm (D. B. Johnson, "Finding all the elementary circuits of a
// directed graph", SIAM J. Comput. 4(1), 1975). Pure, no model knowledge.
//
// Every elementary cycle is reported exactly once, as the sequence of EDGES
// walked (so parallel edges between the same two nodes give distinct
// cycles). Cycles start at their lowest-numbered node.
//
// The earlier loop finder in loops.js ran one DFS per start node with a
// shared `visited` set, which closes off branches that would have completed
// a different cycle and so misses cycles in any graph where cycles share
// nodes. Johnson's `blocked`/`B` bookkeeping is what makes that safe.
//
// `maxCycles` is an explicit cap. Past it enumeration stops and
// `truncated: true` is returned; callers must say so rather than present
// the list as complete.
//
// A caller that supplies `groupKeyOf` wants the cap to fall on *distinct
// cycles*, not on instances of them (ADR-041: the element model enumerates
// one copy per element, so five segments of one loop must not read as five
// mechanisms). With grouping on:
//   - `maxGroups` is the cap on distinct keys;
//   - `maxInstancesPerGroup` bounds how many copies one cycle may contribute
//     (a cross-element explosion is one mechanism with an astronomical number
//     of element paths — refusing it is the honest answer, and stopping early
//     keeps the search cheap);
//   - `hardMaxCycles` is a last-resort bound on total instances.
// Any one of them tripping sets `truncated`.

export const DEFAULT_MAX_CYCLES = 10000;

/**
 * @param {string[]} nodeIds   every node, in the order that decides which node a cycle starts at
 * @param {Object<string, {to: string}[]>} adj   outgoing edge objects per node
 * @param {{maxCycles?: number, throughNodeId?: string, groupKeyOf?: (ids: string[]) => string|null,
 *          maxGroups?: number|null, maxInstancesPerGroup?: number|null, hardMaxCycles?: number|null}} [opts]
 * @returns {{ cycles: {nodeIds: string[], edges: object[]}[], truncated: boolean,
 *             truncatedBy: 'cycles'|'groups'|'instances'|'total'|null, groups: number|null }}
 */
export function enumerateElementaryCycles(nodeIds, adj, {
  maxCycles = DEFAULT_MAX_CYCLES,
  throughNodeId = null,
  groupKeyOf = null,
  maxGroups = null,
  maxInstancesPerGroup = null,
  hardMaxCycles = null,
} = {}) {
  // A targeted search starts at that node and stops after its circuit search.
  // It never spends the cap on cycles elsewhere in the graph.
  if (throughNodeId != null) {
    if (!nodeIds.includes(throughNodeId)) return { cycles: [], truncated: false, truncatedBy: null, groups: null };
    nodeIds = [throughNodeId, ...nodeIds.filter(id => id !== throughNodeId)];
  }
  const n = nodeIds.length;
  const index = new Map(nodeIds.map((id, i) => [id, i]));
  // Integer adjacency, keeping the original edge objects.
  const out = nodeIds.map(id => (adj[id] || [])
    .filter(e => index.has(e.to))
    .map(e => ({ to: index.get(e.to), edge: e })));

  const cycles = [];
  let truncated = false;
  let truncatedBy = null;
  const groups = groupKeyOf ? new Map() : null;

  // Which cap this cycle exhausted, or null. Called after a cycle is recorded.
  function overCap(cycleIds) {
    if (groupKeyOf) {
      const key = groupKeyOf(cycleIds);
      if (key != null) {
        const count = (groups.get(key) || 0) + 1;
        groups.set(key, count);
        if (maxInstancesPerGroup != null && count >= maxInstancesPerGroup) return 'instances';
        if (maxGroups != null && groups.size >= maxGroups) return 'groups';
      }
    } else if (cycles.length >= maxCycles) {
      return 'cycles';
    }
    return hardMaxCycles != null && cycles.length >= hardMaxCycles ? 'total' : null;
  }

  // SCC (Tarjan) of the subgraph induced on nodes >= lo; returns the
  // component of `root` as a Set, or null when it has no cycle.
  function sccOf(root, lo) {
    let counter = 0;
    const idx = new Array(n).fill(-1);
    const low = new Array(n).fill(0);
    const onStack = new Array(n).fill(false);
    const stack = [];
    let result = null;

    function strong(v) {
      idx[v] = low[v] = counter++;
      stack.push(v); onStack[v] = true;
      for (const { to: w } of out[v]) {
        if (w < lo) continue;
        if (idx[w] === -1) { strong(w); low[v] = Math.min(low[v], low[w]); }
        else if (onStack[w]) low[v] = Math.min(low[v], idx[w]);
      }
      if (low[v] === idx[v]) {
        const comp = [];
        let w;
        do { w = stack.pop(); onStack[w] = false; comp.push(w); } while (w !== v);
        if (comp.includes(root)) result = new Set(comp);
      }
    }
    strong(root);
    if (!result) return null;
    if (result.size > 1) return result;
    // A single node is a cycle only through a self-edge.
    return out[root].some(({ to }) => to === root) ? result : null;
  }

  for (let s = 0; s < (throughNodeId != null ? Math.min(1, n) : n) && !truncated; s++) {
    const comp = sccOf(s, s);
    if (!comp) continue;
    const sub = new Map();
    for (const v of comp) sub.set(v, out[v].filter(({ to }) => comp.has(to)));

    const blocked = new Map([...comp].map(v => [v, false]));
    const B = new Map([...comp].map(v => [v, new Set()]));
    const path = [];
    const edgePath = [];

    const unblock = (u) => {
      blocked.set(u, false);
      for (const w of [...B.get(u)]) {
        B.get(u).delete(w);
        if (blocked.get(w)) unblock(w);
      }
    };

    const circuit = (v) => {
      let found = false;
      path.push(v);
      blocked.set(v, true);
      for (const { to: w, edge } of sub.get(v)) {
        if (truncated) break;
        if (w === s) {
          const ids = path.map(i => nodeIds[i]);
          cycles.push({ nodeIds: ids, edges: [...edgePath, edge] });
          found = true;
          const capHit = overCap(ids);
          if (capHit) { truncated = true; truncatedBy = capHit; break; }
        } else if (!blocked.get(w)) {
          edgePath.push(edge);
          if (circuit(w)) found = true;
          edgePath.pop();
        }
      }
      if (found) unblock(v);
      else for (const { to: w } of sub.get(v)) B.get(w).add(v);
      path.pop();
      return found;
    };

    circuit(s);
  }

  return { cycles, truncated, truncatedBy, groups: groups ? groups.size : null };
}
