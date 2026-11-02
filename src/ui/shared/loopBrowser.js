import { parseEquation, getComputeDependencies, getReferencedVariables } from '../../engine/equations.js';
import { inferPolarity, modelPolarityContext } from '../../engine/polarityInference.js';
import { enumerateElementaryCycles } from '../../engine/cycles.js';

const graphs = new WeakMap();
// Same graph semantics as Design: equation dependencies, accumulation, and
// conceptual drawn links; constants and initialization are not feedback paths.
function browserGraph(model) {
  if (graphs.has(model)) return graphs.get(model);
  const stocks = model.stocks || [], flows = model.flows || [], auxiliaries = model.auxiliaries || [];
  const variables = [...stocks, ...flows, ...auxiliaries];
  const byId = new Map(variables.map(v => [v.id, v]));
  const byName = new Map(variables.map(v => [v.name, v]));
  const names = new Set([...byName.keys(), ...(model.constants || []).map(v => v.name), ...(model.tableFunctions || []).map(v => v.name), 'TIME', 'DATE']);
  const context = modelPolarityContext(model);
  const parsed = new Map([...flows, ...auxiliaries].map(v => [v.id, parseEquation(v.equation, names)]));
  const initial = new Set();
  for (const stock of stocks) {
    const p = parseEquation(stock.initialEquation, names);
    if (p.ok) for (const name of getReferencedVariables(p.ast)) {
      if (byName.has(name)) initial.add(`${byName.get(name).id}>${stock.id}`);
    }
  }
  const adj = Object.fromEntries(variables.map(v => [v.id, []]));
  const edges = new Map(), drawn = new Set();
  const add = (from, to, id, sign, uncertain = false) => {
    const edge = { from, to, linkId: id, negative: sign === '-', uncertain: uncertain || (sign !== '+' && sign !== '-') };
    adj[from].push(edge); edges.set(id, edge);
  };
  for (const link of model.causalLinks || []) {
    if (!byId.has(link.fromId) || !byId.has(link.toId) || initial.has(`${link.fromId}>${link.toId}`)) continue;
    const p = parsed.get(link.toId);
    const inference = p ? (p.ok ? inferPolarity(p.ast, byId.get(link.fromId).name, context) : 'unknown') : null;
    add(link.fromId, link.toId, link.id, link.polarity, link.polaritySource !== 'manual' && inference === 'unknown');
    drawn.add(`${link.fromId}>${link.toId}`);
  }
  for (const flow of flows) {
    if (byId.has(flow.destStockId)) { add(flow.id, flow.destStockId, `__pipe__${flow.id}__out`, '+'); drawn.add(`${flow.id}>${flow.destStockId}`); }
    if (byId.has(flow.sourceStockId)) add(flow.id, flow.sourceStockId, `__pipe__${flow.id}__feedback`, '-');
  }
  for (const variable of [...flows, ...auxiliaries]) {
    const p = parsed.get(variable.id);
    if (!p.ok) continue;
    for (const name of getComputeDependencies(p.ast)) {
      const source = byName.get(name);
      if (!source || source.id === variable.id || drawn.has(`${source.id}>${variable.id}`)) continue;
      const id = source.id === variable.sourceStockId ? `__pipe__${variable.id}__in` : `__eq__${source.id}__${variable.id}`;
      add(source.id, variable.id, id, inferPolarity(p.ast, name, context));
    }
  }
  const graph = { nodeIds: variables.map(v => v.id), adj, edges };
  graphs.set(model, graph);
  return graph;
}

function describe(nodes, edges, stableId = null) {
  const type = edges.filter(e => e.negative).length % 2 ? 'B' : 'R';
  const polarityUncertain = edges.some(e => e.uncertain);
  const key = stableId || edges.map(e => e.linkId).sort().join('|');
  return { id: key, stableId: key, label: type + (polarityUncertain ? '?' : ''), type, polarityUncertain,
    nodeIds: nodes, linkIds: edges.map(e => e.linkId) };
}

// Saved loopNames already carry stable edge IDs. Resolve that exact cycle
// directly, without requiring it to occur in the capped catalogue again.
export function namedMechanisms(model, knownLoops = []) {
  const known = new Map(knownLoops.map(l => [l.stableId, l]));
  let graph;
  return Object.entries(model.loopNames || {}).filter(([, name]) => typeof name === 'string' && name.trim()).map(([stableId, name]) => {
    if (known.has(stableId)) return { ...known.get(stableId), mechanismName: name.trim() };
    graph ||= browserGraph(model);
    const edges = stableId.split('|').map(id => graph.edges.get(id));
    if (edges.length >= 2 && edges.every(Boolean) && new Set(edges.map(e => e.from)).size === edges.length) {
      const from = new Map(edges.map(e => [e.from, e])), nodes = [], ordered = [];
      let current = edges[0].from;
      while (from.has(current) && !nodes.includes(current)) { nodes.push(current); const edge = from.get(current); ordered.push(edge); current = edge.to; }
      if (current === nodes[0] && ordered.length === edges.length) return { ...describe(nodes, ordered, stableId), mechanismName: name.trim() };
    }
    return { stableId, mechanismName: name.trim(), unavailable: true };
  });
}

export function exploreLoopsThrough(model, variableId, maxCycles = 25) {
  const graph = browserGraph(model);
  const found = enumerateElementaryCycles(graph.nodeIds, graph.adj, { throughNodeId: variableId, maxCycles });
  return { loops: found.cycles.map(c => describe(c.nodeIds, c.edges)), truncated: found.truncated };
}
