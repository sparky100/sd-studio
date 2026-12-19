// Full loop analysis (ADR-040): loop dominance for models the ordinary
// analysis (loopDominance.js, ADR-036) can't take — loops through delays,
// and models with too many loops to list. Pure — no React/DOM.
//
// Three differences from computeLoopDominance, each answering one of its
// limits:
//
//  1. Delays and other stateful calls are scored, not blocked. The run is a
//     special one (runFullLoopAnalysis below, `traceCalls`) that records,
//     at every saved step, what each DELAY/SMOOTH/INITIAL/TREND/random call
//     returned, its arguments and an exponential delay's stage levels. Each
//     call becomes a hidden node between its inputs and the variable that
//     uses it:
//       - SMOOTH/DELAY1/DELAY3/SMOOTH3/DELAY_N/SMOOTH_N are cascades of
//         first-order stages L' = (u − L)/τ (delays.js). Loops That Matter
//         expands each stage into a flow f = (u − L)/τ filling a stock L;
//         the input → f → L path then scores |Δu| / (Δu − ΔL) (the equation
//         link into f times the stock link of f's single flow). The call's
//         score is the product over its stages.
//       - DELAY_FIXED passes its input through unchanged `lag` steps later:
//         the link into it at interval i is what its input did at interval
//         i − lag (output change over lagged input change, ≈ 1).
//       - INITIAL is constant after the first step: nothing flows through
//         it, so it simply has no incoming link.
//       - TREND/FORECAST/NPV/SAMPLE_IF_TRUE and random draws stay unscored
//         (null) on the way in; their recorded value lets the rest of the
//         equation that uses them be scored.
//     A delay whose delay time changes during the run is unscored on the
//     delay-time link only.
//
//  2. Loops are found, not listed. Johnson's enumeration of every loop is
//     hopeless past a few thousand loops; instead, at each interval, a
//     strongest-path search from every stock (Eberlein & Schoenberg 2020,
//     "Finding the loops that matter") follows the links in order of their
//     score and keeps the loops it closes. The union over the run is the
//     set of loops analysed. Shares are shares of those loops — on a model
//     small enough to enumerate, they are the loops that dominate anyway.
//
//  3. It runs at full resolution: the special run saves every DT step
//     (up to MAX_ANALYSIS_STEPS), so a delay's lag is a whole number of
//     intervals and nothing is attributed across a coarse SAVEPER.
//
// The result has the same shape as computeLoopDominance's, plus `method:
// 'full'` and a `full` block saying what was searched and what couldn't be
// scored, so every surface that reads dominance can read this too.

import { parseEquation, evaluateEquation, getComputeDependencies } from './equations.js';
import { inferPolarity, modelPolarityContext } from './polarityInference.js';
import { buildContext, stockLinkScore, DEFAULT_MAX_SHOWN_LOOPS, onElementModel, withTableVariables } from './loopDominance.js';
import { isSubscriptedModel, cachedFlatten } from './subscriptFlatten.js';
import { hasSubscripts } from './subscriptUtils.js';
import { runModel } from './integrator.js';
import { cachedValidationErrors } from './modelCache.js';

const EXP_DELAYS = new Set(['DELAY1', 'SMOOTH', 'DELAY3', 'SMOOTH3', 'DELAY_N', 'SMOOTH_N']);
const STATEFUL_CALLS = new Set([...EXP_DELAYS, 'DELAY_FIXED', 'INITIAL', 'TREND', 'FORECAST', 'NPV', 'SAMPLE_IF_TRUE', 'SAMPLE_ON_CHANGE',
  'NORMAL', 'UNIFORM', 'TRIANGULAR', 'EXPONENTIAL', 'POISSON', 'LOGNORMAL', 'PINK_NOISE']);

// The special run saves every DT step up to this many; beyond it the
// model's own SAVEPER is kept (and the result says so).
export const MAX_ANALYSIS_STEPS = 5_000;
// Intervals searched for loops; a longer run is searched at evenly spaced
// intervals (every interval is still scored).
export const MAX_SEARCH_INTERVALS = 400;
// Loops kept from the search, strongest first.
export const MAX_DISCOVERED_LOOPS = 2_000;

const REL_EPS = 1e-12;
function negligible(delta, ...scale) {
  let m = 0;
  for (const v of scale) { const a = Math.abs(v); if (a > m) m = a; }
  return delta === 0 || Math.abs(delta) <= REL_EPS * m;
}
const finite = v => typeof v === 'number' && Number.isFinite(v);

// Copy of an AST with every traced stateful call replaced by a reference to
// its hidden node (`onCall` returns the node's scope name, or null to leave
// the call in place — an untraced random call in a deterministic run is a
// pure function of its arguments).
function replaceCalls(node, onCall) {
  if (!node || typeof node !== 'object') return node;
  if (node.type === 'Call' && STATEFUL_CALLS.has(node.name) && node.callIndex != null) {
    const name = onCall(node);
    if (name) return { type: 'Var', name };
  }
  const out = { ...node };
  if (node.left) out.left = replaceCalls(node.left, onCall);
  if (node.right) out.right = replaceCalls(node.right, onCall);
  if (node.operand) out.operand = replaceCalls(node.operand, onCall);
  if (node.args) out.args = node.args.map(a => replaceCalls(a, onCall));
  if (node.condition) out.condition = replaceCalls(node.condition, onCall);
  return out;
}

// Loops That Matter equation attribution of each input of `ast` over one
// interval: Map<name, score>, or null if the equation can't be re-evaluated.
// z0/z1 are the output's recorded values at the two ends; scope0 is mutated
// and restored.
function attribute(ast, refs, z0, z1, scope0, scope1) {
  if (!finite(z0) || !finite(z1)) return null;
  let baseline;
  try { baseline = evaluateEquation(ast, scope0); } catch { return null; }
  if (!finite(baseline)) return null;
  const dZ = z1 - z0;
  const out = new Map();
  for (const name of refs) {
    const x0 = scope0[name], x1 = scope1[name];
    if (!finite(x0) || !finite(x1)) { out.set(name, 0); continue; }
    const dX = x1 - x0;
    if (negligible(dX, x0, x1) || negligible(dZ, z0, z1)) { out.set(name, 0); continue; }
    scope0[name] = x1;
    let perturbed;
    try { perturbed = evaluateEquation(ast, scope0); } catch { scope0[name] = x0; return null; }
    scope0[name] = x0;
    if (!finite(perturbed)) return null;
    const dZx = perturbed - baseline;
    out.set(name, dZx === 0 ? 0 : Math.abs(dZx / dZ) * Math.sign(dZx) * Math.sign(dX));
  }
  return out;
}

// Forward- then back-filled copy (a call in an IF_THEN_ELSE branch not
// taken at some step has no value there; the scope still needs one, and it
// is only read when the branch is taken).
function filled(series) {
  const s = Array.from(series, v => (finite(v) ? v : NaN));
  let last = NaN;
  for (let i = 0; i < s.length; i++) { if (finite(s[i])) last = s[i]; else s[i] = last; }
  last = NaN;
  for (let i = s.length - 1; i >= 0; i--) { if (finite(s[i])) last = s[i]; else s[i] = last; }
  return s;
}

// Builds the analysis graph: variables plus one hidden node per stateful
// call, and every scored edge between them.
function buildGraph(model, result, ctx) {
  const { stocks = [], flows = [], auxiliaries = [], constants = [], tableFunctions = [], causalLinks = [] } = model;
  const trace = result.callTrace || {};
  const allNames = new Set([...stocks, ...flows, ...auxiliaries, ...constants].map(v => v.name));
  for (const tf of tableFunctions) allNames.add(tf.name);
  allNames.add('TIME'); allNames.add('DATE');
  const constNames = new Set(constants.map(c => c.name));
  const constantValues = modelPolarityContext(model);

  const nodes = []; // { id, name, kind: 'var'|'call', ownerId?, fn?, ... }
  const nodeIndex = new Map();
  const addNode = n => { nodeIndex.set(n.id, nodes.length); nodes.push(n); return nodes.length - 1; };
  for (const v of [...stocks, ...flows, ...auxiliaries]) addNode({ id: v.id, name: v.name, kind: 'var', stock: ctx.stockIds.has(v.id) });

  const nameToNode = new Map([...stocks, ...flows, ...auxiliaries].map(v => [v.name, nodeIndex.get(v.id)]));
  const hiddenSeries = new Map(); // scope name → filled output series
  const calls = []; // per hidden node: details for scoring
  const unscorable = []; // equations that can't be read at all
  const edges = [];

  // Drawn causal links, for the link ids and polarities Design uses.
  const drawn = new Map(causalLinks.map(l => [`${l.fromId}>${l.toId}`, l]));
  const flowIds = new Set(flows.map(f => f.id));
  const zAst = new Map(); // variable id → { ast (transformed), refs, original }

  for (const z of [...flows, ...auxiliaries]) {
    if (!z.equation || !String(z.equation).trim()) { unscorable.push({ id: z.id, name: z.name, reason: 'no-equation' }); continue; }
    const parsed = parseEquation(z.equation, allNames);
    if (!parsed.ok) { unscorable.push({ id: z.id, name: z.name, reason: 'unreadable' }); continue; }
    const zIdx = nodeIndex.get(z.id);
    const callNodes = [];
    const onCall = call => {
      const key = `${z.id}#${call.callIndex}`;
      const tr = trace[key];
      const stochastic = !EXP_DELAYS.has(call.name) && !['DELAY_FIXED', 'INITIAL', 'TREND', 'FORECAST', 'NPV', 'SAMPLE_IF_TRUE', 'SAMPLE_ON_CHANGE'].includes(call.name);
      if (!tr && stochastic) return null; // deterministic run: a pure function of its arguments
      const scopeName = `__call__${key}`;
      const idx = addNode({ id: `__call__${key}`, name: `${call.name} in ${z.name}`, kind: 'call', ownerId: z.id, fn: call.name });
      nameToNode.set(scopeName, idx);
      hiddenSeries.set(scopeName, tr ? filled(tr.out) : null);
      callNodes.push({ idx, call, tr, scopeName });
      return scopeName;
    };
    const ast = replaceCalls(parsed.ast, onCall);
    const refs = [...getComputeDependencies(ast)].filter(n => n !== 'TIME' && n !== 'DATE' && !constNames.has(n) && nameToNode.has(n));
    zAst.set(z.id, { ast, refs, original: parsed.ast });
    for (const name of refs) {
      edges.push({ from: nameToNode.get(name), to: zIdx, kind: 'eq', zId: z.id, name });
    }
    // Edges into each hidden call node, from what its arguments read.
    for (const { idx, call, tr } of callNodes) {
      const argAsts = call.args.map(a => replaceCalls(a, onCall));
      const argRefs = a => (a ? [...getComputeDependencies(a)].filter(n => n !== 'TIME' && n !== 'DATE' && !constNames.has(n) && nameToNode.has(n)) : []);
      const info = { idx, fn: call.name, tr, ownerId: z.id, argAsts, lag: null };
      calls[idx] = info;
      if (call.name === 'INITIAL') continue; // constant after the first step
      if (!tr) { // never evaluated (a branch never taken): nothing to score
        for (const n of new Set(call.args.flatMap(a => argRefs(a)))) edges.push({ from: nameToNode.get(n), to: idx, kind: 'blocked', reason: 'not-evaluated' });
        continue;
      }
      if (EXP_DELAYS.has(call.name) || call.name === 'DELAY_FIXED') {
        for (const n of argRefs(argAsts[0])) edges.push({ from: nameToNode.get(n), to: idx, kind: call.name === 'DELAY_FIXED' ? 'pipe' : 'smooth', call: info, name: n });
        // Delay time: a constant one moves nothing; a varying one isn't scored.
        const T = tr.args.map(a => (a ? a[1] : NaN)).filter(finite);
        const varies = T.length > 1 && T.some(v => !negligible(v - T[0], v, T[0]));
        if (varies && call.name !== 'DELAY_FIXED') {
          for (const n of argRefs(argAsts[1])) edges.push({ from: nameToNode.get(n), to: idx, kind: 'blocked', reason: 'varying-delay-time' });
        }
        continue;
      }
      // TREND/FORECAST/NPV/SAMPLE_IF_TRUE, random draws: unscored on the way in.
      for (const n of new Set(argAsts.flatMap(a => argRefs(a)))) edges.push({ from: nameToNode.get(n), to: idx, kind: 'blocked', reason: 'stateful' });
    }
  }

  // Pipes: flow → stock.
  for (const f of flows) {
    const fi = nodeIndex.get(f.id);
    if (f.destStockId && ctx.stockIds.has(f.destStockId)) edges.push({ from: fi, to: nodeIndex.get(f.destStockId), kind: 'inflow', cls: { kind: 'inflow', flowId: f.id, stockId: f.destStockId } });
    if (f.sourceStockId && ctx.stockIds.has(f.sourceStockId)) edges.push({ from: fi, to: nodeIndex.get(f.sourceStockId), kind: 'outflow', cls: { kind: 'outflow', flowId: f.id, stockId: f.sourceStockId } });
  }

  // De-duplicate parallel edges (an input read twice in one equation is one
  // link — attribution already measures its whole effect).
  const seen = new Set();
  const uniq = [];
  for (const e of edges) {
    const key = `${e.from}>${e.to}`;
    if (e.from == null || e.to == null || e.from === e.to || seen.has(key)) continue;
    seen.add(key);
    uniq.push(e);
  }

  // Display link id and polarity of a variable-to-variable link, the way
  // loops.js names it.
  function linkMeta(fromId, toId) {
    const d = drawn.get(`${fromId}>${toId}`);
    if (d) {
      const ast = zAst.get(toId)?.original;
      const name = ctx.byId.get(fromId)?.name;
      const inferred = ast && name ? inferPolarity(ast, name, constantValues) : null;
      return { linkId: d.id, negative: d.polarity === '-', uncertain: (d.polarity !== '+' && d.polarity !== '-') || (d.polaritySource !== 'manual' && inferred === 'unknown') };
    }
    const z = zAst.get(toId);
    if (ctx.stockIds.has(toId)) {
      const f = ctx.flowById.get(fromId);
      if (f?.destStockId === toId) return { linkId: `__pipe__${fromId}__out`, negative: false };
      return { linkId: `__pipe__${fromId}__feedback`, negative: true };
    }
    const fromName = ctx.byId.get(fromId)?.name;
    const sign = z && fromName ? inferPolarity(z.original, fromName, constantValues) : 'unknown';
    const negative = sign === '-';
    const isSourceStock = flowIds.has(toId) && ctx.flowById.get(toId)?.sourceStockId === fromId;
    return { linkId: isSourceStock ? `__pipe__${toId}__in` : `__eq__${fromId}__${toId}`, negative, uncertain: sign === 'unknown' };
  }

  return { nodes, nodeIndex, edges: uniq, calls, hiddenSeries, zAst, unscorable, linkMeta };
}

// Recorded lag of a DELAY_FIXED call in saved intervals: its pipeline
// length in DT steps over the save cadence, checked against the trace (under
// RK4 the buffer receives the last sub-stage's input, which is the next
// step's, so the recorded lag can be one less).
function pipelineLag(tr, saveEvery) {
  const nominal = Math.max(1, Math.round((tr.lagSteps ?? 1) / saveEvery));
  const u = tr.args.map(a => (a ? a[0] : NaN));
  const out = tr.out;
  let best = nominal, bestErr = Infinity;
  for (const L of [nominal, nominal - 1, nominal + 1]) {
    if (L < 0) continue;
    let err = 0, n = 0;
    for (let i = L; i < out.length; i++) {
      if (finite(out[i]) && finite(u[i - L])) { err += Math.abs(out[i] - u[i - L]); n++; }
    }
    if (n > 0 && err / n < bestErr) { bestErr = err / n; best = L; }
  }
  return best;
}

// Link scores of every edge at every interval: Float64Array per interval
// (NaN = can't be scored there).
function scoreEdges(graph, model, result, ctx, onProgress) {
  const { timeSeries, timeAxis } = result;
  const nSteps = timeAxis.length;
  const nInt = Math.max(0, nSteps - 1);
  const { edges, calls, hiddenSeries, zAst } = graph;
  const saveEvery = Math.max(1, Math.round((result.meta?.savePer ?? result.meta?.dt ?? 1) / (result.meta?.dt ?? 1)));
  for (const c of calls) if (c && c.fn === 'DELAY_FIXED' && c.tr) c.lag = pipelineLag(c.tr, saveEvery);

  const constValues = ctx.constValues;
  const scopes = new Array(nSteps);
  for (let i = 0; i < nSteps; i++) {
    const sc = { TIME: timeAxis[i], ...constValues, __tableFunctions: ctx.tableByName, __dataSeries: ctx.dataSeries };
    for (const [id, v] of ctx.byId) {
      const val = timeSeries[id]?.[i];
      if (finite(val)) sc[v.name] = val;
    }
    for (const [name, s] of hiddenSeries) if (s && finite(s[i])) sc[name] = s[i];
    scopes[i] = sc;
  }
  const seriesOfZ = id => timeSeries[id];

  // Attribution of each call argument's inputs, per interval (cached).
  const argAttrCache = new Map();
  function argAttribution(c, i) {
    if (i < 0 || i >= nInt) return null;
    const key = `${c.idx}:${i}`;
    if (argAttrCache.has(key)) return argAttrCache.get(key);
    const u0 = c.tr.args[i]?.[0], u1 = c.tr.args[i + 1]?.[0];
    const ast = c.argAsts[0];
    const refs = [...getComputeDependencies(ast)].filter(n => n in scopes[i] && n !== 'TIME' && n !== 'DATE' && !(n in constValues));
    const m = attribute(ast, refs, u0, u1, scopes[i], scopes[i + 1]);
    argAttrCache.set(key, m);
    return m;
  }

  // Product over a smooth/delay's stages of |Δu_k| / (Δu_k − ΔL_k).
  function stageScore(c, i) {
    const a0 = c.tr.args[i], a1 = c.tr.args[i + 1], l0 = c.tr.levels[i], l1 = c.tr.levels[i + 1];
    if (!a0 || !a1 || !l0 || !l1) return NaN;
    let p = 1;
    let u0 = a0[0], u1 = a1[0];
    for (let k = 0; k < l0.length; k++) {
      const L0 = l0[k], L1 = l1[k];
      if (!finite(u0) || !finite(u1) || !finite(L0) || !finite(L1)) return NaN;
      const dU = u1 - u0, dL = L1 - L0, dF = dU - dL;
      if (negligible(dU, u0, u1) || negligible(dF, u0, u1, L0, L1)) return 0;
      p *= Math.abs(dU) / dF;
      u0 = L0; u1 = L1;
    }
    return p;
  }

  const out = new Array(nInt);
  for (let i = 0; i < nInt; i++) {
    const s0 = scopes[i], s1 = scopes[i + 1];
    const zCache = new Map();
    const ls = new Float64Array(edges.length);
    for (let k = 0; k < edges.length; k++) {
      const e = edges[k];
      let v;
      switch (e.kind) {
        case 'blocked': v = NaN; break;
        case 'inflow': case 'outflow': { const r = stockLinkScore(ctx, timeSeries, i, e.cls); v = r == null ? NaN : r; break; }
        case 'eq': {
          if (!zCache.has(e.zId)) {
            const z = zAst.get(e.zId);
            const s = seriesOfZ(e.zId);
            zCache.set(e.zId, attribute(z.ast, z.refs, s?.[i], s?.[i + 1], s0, s1));
          }
          const m = zCache.get(e.zId);
          v = m == null ? NaN : (m.get(e.name) ?? 0);
          break;
        }
        case 'smooth': {
          const m = argAttribution(e.call, i);
          const st = stageScore(e.call, i);
          v = m == null || Number.isNaN(st) ? NaN : (m.get(e.name) ?? 0) * st;
          break;
        }
        case 'pipe': {
          const c = e.call, L = c.lag;
          const j = i - L;
          if (j < 0) { v = 0; break; }
          const o0 = c.tr.out[i], o1 = c.tr.out[i + 1];
          const u0 = c.tr.args[j]?.[0], u1 = c.tr.args[j + 1]?.[0];
          if (!finite(o0) || !finite(o1) || !finite(u0) || !finite(u1)) { v = NaN; break; }
          const dO = o1 - o0, dU = u1 - u0;
          if (negligible(dO, o0, o1) || negligible(dU, u0, u1)) { v = 0; break; }
          const m = argAttribution(c, j);
          v = m == null ? NaN : (m.get(e.name) ?? 0) * (dO / dU);
          break;
        }
        default: v = 0;
      }
      ls[k] = v;
    }
    out[i] = ls;
    if (onProgress && (i % 25 === 0 || i === nInt - 1)) onProgress('scoring', i + 1, nInt);
  }
  return out;
}

// Strongest-path loop search at one interval (Eberlein & Schoenberg 2020):
// from each stock, a depth-first walk along links in order of |score|,
// abandoning a path when it reaches a variable with a score no better than
// the best path that variable has already been reached by. Every loop
// closed back at the start is recorded (as its edge sequence).
function searchLoops(graph, ls, found) {
  const { nodes, edges } = graph;
  const n = nodes.length;
  const adj = graph.adj || (graph.adj = (() => {
    const a = Array.from({ length: n }, () => []);
    edges.forEach((e, k) => a[e.from].push(k));
    return a;
  })());
  const order = adj.map(list => list
    .filter(k => finite(ls[k]) && ls[k] !== 0)
    .sort((a, b) => Math.abs(ls[b]) - Math.abs(ls[a])));
  const best = new Float64Array(n);
  const onPath = new Uint8Array(n);
  const path = [];
  for (let start = 0; start < n; start++) {
    if (!nodes[start].stock) continue;
    best.fill(0);
    onPath.fill(0);
    onPath[start] = 1;
    const visit = (node, score) => {
      for (const k of order[node]) {
        const s2 = score * Math.abs(ls[k]);
        if (!(s2 > 0)) continue;
        const v = edges[k].to;
        if (v === start) {
          const loop = [...path, k];
          const key = loop.slice().sort((a, b) => a - b).join(',');
          const prev = found.get(key);
          if (!prev) found.set(key, { edges: loop, strength: s2 });
          else if (s2 > prev.strength) prev.strength = s2;
          continue;
        }
        if (onPath[v] || s2 <= best[v]) continue;
        best[v] = s2;
        onPath[v] = 1; path.push(k);
        visit(v, s2);
        onPath[v] = 0; path.pop();
      }
    };
    visit(start, 1);
  }
}

// computeFullLoopDominance(model, result, opts) → the computeLoopDominance
// shape (loops, intervals, totalLoops, …) plus method: 'full' and `full`.
// `result` should come from runFullLoopAnalysis (it carries `callTrace`);
// a result without one still works when the model has no stateful calls.
// How strongly each node's changes reach `target` at one interval: the
// largest product of |link score| along a path from the node to the target
// (1 at the target itself, 0 where no scored path reaches it). Same pruned
// depth-first walk as searchLoops, run backwards from the target.
function reachToTarget(graph, ls, target) {
  const { nodes, edges } = graph;
  const n = nodes.length;
  const radj = graph.radj || (graph.radj = (() => {
    const a = Array.from({ length: n }, () => []);
    edges.forEach((e, k) => a[e.to].push(k));
    return a;
  })());
  const best = new Float64Array(n);
  const onPath = new Uint8Array(n);
  best[target] = 1;
  onPath[target] = 1;
  const visit = (node, score) => {
    const ins = radj[node].filter(k => finite(ls[k]) && ls[k] !== 0).sort((a, b) => Math.abs(ls[b]) - Math.abs(ls[a]));
    for (const k of ins) {
      const v = edges[k].from;
      const s2 = score * Math.abs(ls[k]);
      if (onPath[v] || !(s2 > best[v])) continue;
      best[v] = s2;
      onPath[v] = 1;
      visit(v, s2);
      onPath[v] = 0;
    }
  };
  visit(target, 1);
  return best;
}

// `target` (a variable's id or name): rank loops for that one output. A
// loop's score for it is its loop score times how strongly the loop's
// changes reach the output (reachToTarget, from the loop's best-placed
// variable); loops that never reach it are left out, and shares are shares
// of the loops that do.
//
// On a subscripted model (ADR-041) the analysis runs on its element model
// (loopDominance.js onElementModel). `target` can then be one element
// ("Customers[SME]", or its id "<id>::SME") or the whole variable, which
// ranks loops by how strongly they reach any of its elements.
export function computeFullLoopDominance(model, result, opts = {}) {
  if (isSubscriptedModel(model)) {
    const { target = null } = opts;
    const v = target == null ? null : [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || [])].find(x => x.id === target || x.name === target);
    let elementTarget = target;
    if (v && hasSubscripts(v)) {
      const flat = cachedFlatten(model);
      if (!flat.unsupported) elementTarget = { ids: [...flat.origin].filter(([, o]) => o.baseId === v.id).map(([id]) => id), id: v.id, name: v.name };
    }
    const dom = onElementModel(model, result, { ...opts, target: elementTarget }, computeFullLoopDominance);
    return { ...dom, method: 'full' };
  }
  ({ model, result } = withTableVariables(model, result));
  const { maxLoops = DEFAULT_MAX_SHOWN_LOOPS, onProgress = null, target = null } = opts;
  const ctx = buildContext(model);
  if (ctx.unsupported) return { unsupported: ctx.unsupported, method: 'full', loops: [], intervals: [] };
  const graph = buildGraph(model, result, ctx);
  const { timeAxis } = result;
  const nInt = Math.max(0, (timeAxis || []).length - 1);
  const ls = scoreEdges(graph, model, result, ctx, onProgress);
  // Target node(s): one variable, or (a whole subscripted variable) all of
  // its elements — a loop then reaches it as strongly as it reaches any.
  let targetIdxs = null;
  let targetInfo = null;
  if (target != null) {
    const list = typeof target === 'object' ? target.ids : [target];
    targetIdxs = list.map(t => { const v = ctx.byId.get(t) || ctx.byName.get(t); return v ? graph.nodeIndex.get(v.id) : undefined; });
    if (!targetIdxs.length || targetIdxs.some(i => i === undefined)) throw new Error(`There's no stock, flow or auxiliary called "${typeof target === 'object' ? target.name : target}" to analyse loops for.`);
    targetInfo = typeof target === 'object' ? { id: target.id, name: target.name } : { id: graph.nodes[targetIdxs[0]].id, name: graph.nodes[targetIdxs[0]].name };
  }

  // Search a spread of intervals for loops.
  const step = Math.max(1, Math.ceil(nInt / MAX_SEARCH_INTERVALS));
  const found = new Map();
  let searched = 0;
  for (let i = 0; i < nInt; i += step) {
    searchLoops(graph, ls[i], found);
    searched++;
    if (onProgress && (searched % 25 === 0)) onProgress('searching', i + 1, nInt);
  }
  let loopsFound = [...found.values()].sort((a, b) => b.strength - a.strength);
  const searchCapped = loopsFound.length > MAX_DISCOVERED_LOOPS;
  if (searchCapped) loopsFound = loopsFound.slice(0, MAX_DISCOVERED_LOOPS);
  let nLoops = loopsFound.length;

  const blockedCalls = graph.calls.filter(c => c && graph.edges.some(e => e.kind === 'blocked' && e.to === c.idx));
  const full = {
    searchedIntervals: searched,
    intervals: nInt,
    loopsFound: nLoops,
    searchCapped,
    savePer: result.meta?.savePer ?? null,
    dt: result.meta?.dt ?? null,
    fullResolution: result.meta?.savePer != null && result.meta?.dt != null ? Math.abs(result.meta.savePer - result.meta.dt) < 1e-12 : null,
    delaysScored: graph.calls.filter(c => c && (EXP_DELAYS.has(c.fn) || c.fn === 'DELAY_FIXED') && c.tr).length,
    initialCalls: graph.calls.filter(c => c && c.fn === 'INITIAL').length,
    unscoredCalls: blockedCalls.map(c => ({ fn: c.fn, ownerId: c.ownerId, ownerName: ctx.byId.get(c.ownerId)?.name || c.ownerId })),
    unreadableEquations: graph.unscorable,
  };
  if (nLoops === 0) {
    return { unsupported: null, method: 'full', full, loops: [], intervals: [], totalLoops: 0, loopsNotShown: 0, enumerationTruncated: false };
  }

  // Scores of every found loop at every interval.
  const loopScore = Array.from({ length: nLoops }, () => new Float64Array(nInt));
  for (let i = 0; i < nInt; i++) {
    for (let l = 0; l < nLoops; l++) {
      let p = 1;
      for (const k of loopsFound[l].edges) {
        const v = ls[i][k];
        if (Number.isNaN(v)) { p = NaN; break; }
        p *= v;
      }
      loopScore[l][i] = p;
    }
  }

  // For one output: weight each loop by how strongly it reaches it, and
  // keep only the loops that ever do.
  if (targetIdxs != null) {
    for (let i = 0; i < nInt; i++) {
      let reach = reachToTarget(graph, ls[i], targetIdxs[0]);
      for (const t of targetIdxs.slice(1)) {
        const r2 = reachToTarget(graph, ls[i], t);
        reach = reach.map((v, n) => Math.max(v, r2[n]));
      }
      for (let l = 0; l < nLoops; l++) {
        if (Number.isNaN(loopScore[l][i])) continue;
        let r = 0;
        for (const k of loopsFound[l].edges) { const v = reach[graph.edges[k].from]; if (v > r) r = v; }
        loopScore[l][i] *= r;
      }
    }
    const keep = [...Array(nLoops).keys()].filter(l => loopScore[l].some(v => v !== 0 && !Number.isNaN(v)));
    loopsFound = keep.map(l => loopsFound[l]);
    const kept = keep.map(l => loopScore[l]);
    loopScore.length = 0;
    loopScore.push(...kept);
  }
  nLoops = loopsFound.length;
  const nShown = nLoops;
  full.target = targetInfo ? { ...targetInfo, loopsReaching: nShown } : null;
  if (nShown === 0) {
    return { unsupported: null, method: 'full', full, loops: [], intervals: [], totalLoops: 0, loopsNotShown: 0, enumerationTruncated: false };
  }
  const rel = Array.from({ length: nLoops }, () => new Float64Array(nInt));
  const domAt = new Int32Array(nInt).fill(-1);
  const domCount = new Array(nLoops).fill(0);
  const sumShare = new Array(nLoops).fill(0);
  for (let i = 0; i < nInt; i++) {
    let sumAbs = 0;
    for (let l = 0; l < nLoops; l++) if (!Number.isNaN(loopScore[l][i])) sumAbs += Math.abs(loopScore[l][i]);
    let best = 0;
    for (let l = 0; l < nLoops; l++) {
      const s = loopScore[l][i];
      if (Number.isNaN(s)) { rel[l][i] = NaN; continue; }
      const r = sumAbs > 0 ? s / sumAbs : 0;
      rel[l][i] = r;
      sumShare[l] += Math.abs(r);
      if (Math.abs(r) > best) { best = Math.abs(r); domAt[i] = l; }
    }
    if (domAt[i] >= 0) domCount[domAt[i]]++;
  }

  // Loop descriptions: hidden call nodes fold into the variable that uses
  // them, so a loop reads (and highlights) as variables only.
  const { nodes, edges } = graph;
  const describe = l => {
    const seq = loopsFound[l].edges;
    const start = seq.findIndex(k => nodes[edges[k].from].stock);
    const rot = start > 0 ? [...seq.slice(start), ...seq.slice(0, start)] : seq;
    const varIds = [];
    const via = [];
    for (const k of rot) {
      const fromNode = nodes[edges[k].from];
      if (fromNode.kind === 'call') { via.push({ fn: fromNode.fn, ownerId: fromNode.ownerId }); continue; }
      varIds.push(fromNode.id);
    }
    const linkIds = [];
    let negatives = 0;
    let polarityUncertain = false;
    for (let a = 0; a < varIds.length; a++) {
      const m = graph.linkMeta(varIds[a], varIds[(a + 1) % varIds.length]);
      linkIds.push(m.linkId);
      if (m.negative) negatives++;
      if (m.uncertain) polarityUncertain = true;
    }
    return { varIds, via, linkIds, polarityUncertain, type: negatives % 2 ? 'B' : 'R' };
  };

  const shownIdx = [...Array(nLoops).keys()]
    .sort((a, b) => domCount[b] - domCount[a] || sumShare[b] - sumShare[a] || a - b)
    .slice(0, maxLoops);
  const shown = new Set(shownIdx);
  let rCount = 0, bCount = 0;
  const usedStable = new Set();
  const loops = shownIdx.map(l => {
    const d = describe(l);
    const label = d.type === 'B' ? `B${++bCount}` : `R${++rCount}`;
    let stableId = d.linkIds.slice().sort().join('|');
    // Two loops can differ only in which delay inside one equation they pass.
    if (usedStable.has(stableId)) stableId = `${stableId}|via:${d.via.map(v => `${v.fn}@${v.ownerId}`).join(',')}#${l}`;
    usedStable.add(stableId);
    return {
      id: label, label: label + (d.polarityUncertain ? '?' : ''), polarityUncertain: d.polarityUncertain, type: d.type, stableId,
      nodeIds: d.varIds,
      nodeNames: d.varIds.map(id => ctx.byId.get(id)?.name || id),
      linkIds: d.linkIds,
      // The delays and other stateful calls this loop passes through.
      via: d.via.map(v => ({ fn: v.fn, ownerId: v.ownerId, ownerName: ctx.byId.get(v.ownerId)?.name || v.ownerId })),
      blockedBy: [],
    };
  });
  const idOf = new Map(shownIdx.map((l, a) => [l, loops[a].id]));

  const intervals = [];
  for (let i = 0; i < nInt; i++) {
    let hidden = 0;
    for (let l = 0; l < nLoops; l++) if (!shown.has(l) && !Number.isNaN(rel[l][i])) hidden += Math.abs(rel[l][i]);
    intervals.push({
      time: timeAxis[i],
      timeEnd: timeAxis[i + 1],
      shares: shownIdx.map(l => {
        const r = rel[l][i];
        const nul = Number.isNaN(r);
        return { loopId: idOf.get(l), share: nul ? null : Math.abs(r), signedShare: nul ? null : r, score: nul ? null : loopScore[l][i] };
      }),
      hiddenShare: hidden,
      dominantLoopId: domAt[i] >= 0 && shown.has(domAt[i]) ? idOf.get(domAt[i]) : null,
    });
  }

  return {
    unsupported: null,
    method: 'full',
    full,
    loops,
    intervals,
    totalLoops: nLoops,
    loopsNotShown: nLoops - shownIdx.length,
    enumerationTruncated: false,
  };
}

// The special run: the model at full resolution with its stateful calls
// recorded, then the analysis. Returns { dominance, run: { ms, steps,
// savePer, dt }, warnings }. Throws on validation errors, like a run.
export function runFullLoopAnalysis(model, config = {}, { maxLoops, onProgress = null, target = null } = {}) {
  const errors = cachedValidationErrors(model);
  if (errors.length) throw new Error(`Model has validation errors.\n${errors.join('\n')}`);
  const merged = { ...(model.experimentDefaults || {}), ...config };
  const dt = merged.dt ?? 0.25;
  const steps = Math.round(((merged.stopTime ?? 100) - (merged.startTime ?? 0)) / dt);
  const savePer = steps <= MAX_ANALYSIS_STEPS ? dt : merged.savePer;
  const t0 = Date.now();
  if (onProgress) onProgress('running', 0, 1);
  const result = runModel(model, { ...merged, savePer, traceCalls: true });
  const runMs = Date.now() - t0;
  const dominance = computeFullLoopDominance(model, result, { maxLoops, onProgress, target });
  return {
    dominance,
    result,
    run: { runMs, totalMs: Date.now() - t0, steps, dt, savePer: result.meta?.savePer ?? savePer },
    warnings: result.warnings || [],
  };
}
