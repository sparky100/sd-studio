// 4G (FN-11, Loops-That-Matter): post-run loop dominance analysis. Pure —
// no React/DOM. Reconstructs, from a FINISHED result's recorded timeSeries
// (no integrator changes, no engine-version implications — works on any
// result including a saved run), which of the model's feedback loops is
// driving behaviour at each recorded interval, and exposes the per-loop
// share series a dominance strip/chart needs. See ADR-036 for the method
// and its documented scope boundaries.

import { detectLoops } from './loops.js';
import { parseEquation, evaluateEquation, getReferencedVariables, usesDelayOrInitial, usesStochastic } from './equations.js';
import { hasSubscripts } from './subscriptUtils.js';

const PIPE_PREFIX = '__pipe__';

function isPipeEdge(linkId) { return linkId.startsWith(PIPE_PREFIX); }

// '__pipe__{flowId}__in' / '__out' / '__feedback' -> flowId. The suffix is
// always one of exactly these three (loops.js's own construction), so a
// straight strip is safe — no flowId in this codebase can itself end in
// one of these tokens since ids are generator-assigned, never user text.
function pipeFlowId(linkId) {
  return linkId.slice(PIPE_PREFIX.length).replace(/__(in|out|feedback)$/, '');
}

// Indexes the model once (ids/names/parsed equations) and decides up front
// whether this model is in scope at all.
function buildContext(model) {
  const { stocks = [], flows = [], auxiliaries = [], constants = [], tableFunctions = [] } = model;
  const allVars = [...stocks, ...flows, ...auxiliaries, ...constants];

  // Scope boundary (ADR-036): subscripted models aren't attributed
  // per-element here — full-reduction aggregations (SUM/MEAN/VMAX/VMIN
  // across a subscript range) make element-level attribution genuinely
  // hard, and a wrong per-element answer is worse than an honest "not yet
  // supported". Reported via `unsupported`, never silently mis-scored.
  if (allVars.some(hasSubscripts)) return { unsupported: 'subscripted' };

  const byId = new Map(allVars.map(v => [v.id, v]));
  const byName = new Map(allVars.map(v => [v.name, v]));
  const stockIds = new Set(stocks.map(s => s.id));

  const allNames = new Set(allVars.map(v => v.name));
  for (const tf of tableFunctions || []) allNames.add(tf.name); // LOOKUP(tableName, x)'s first argument
  allNames.add('TIME');
  allNames.add('DATE');

  // Only flow/auxiliary equations are runtime-computed (a stock's
  // "equation" is its one-time initial condition, not something this
  // reconstruction re-derives per step — its drivers are its flows,
  // handled by the flow-share rule below).
  //
  // Scope boundary (ADR-036): an equation using DELAY/SMOOTH/DELAY_FIXED/
  // INITIAL/TREND/FORECAST/NPV/SAMPLE_IF_TRUE or a stochastic function
  // (NORMAL/UNIFORM/...) depends on integrator-internal state (a delay
  // pipeline's captured history, an actual RNG draw) that a post-run
  // snapshot can't reconstruct — re-evaluating it here would silently
  // produce a DIFFERENT number than what really happened. Any such
  // variable is excluded from equation-attribution scoring; a loop that
  // routes through one gets `null` for that interval (see below), not a
  // manufactured score. LOOKUP(table, x) calls ARE reconstructable (a
  // table function's data is static, no integrator state involved) as
  // long as __tableFunctions is populated in the scope, so they're left in.
  const astById = new Map();
  // Why each excluded flow/aux can't be scored — surfaced per loop
  // (`blockedBy`) so the panel can say "can't be scored because Order rate
  // uses SMOOTH" instead of a bare "not computable".
  const blockedById = new Map();
  for (const v of [...flows, ...auxiliaries]) {
    if (!v.equation || !v.equation.trim()) { blockedById.set(v.id, 'no-equation'); continue; }
    const parsed = parseEquation(v.equation, allNames);
    if (!parsed.ok) { blockedById.set(v.id, 'unreadable'); continue; }
    if (usesDelayOrInitial(parsed.ast)) { blockedById.set(v.id, 'delay'); continue; }
    if (usesStochastic(parsed.ast)) { blockedById.set(v.id, 'random'); continue; }
    astById.set(v.id, parsed.ast);
  }
  // Parsed once here rather than per interval: a large model (hundreds of
  // equations over hundreds of steps) spent most of its time re-walking ASTs.
  const refsById = new Map([...astById].map(([id, ast]) => [id, [...getReferencedVariables(ast)]]));

  const tableByName = Object.fromEntries((tableFunctions || []).map(tf => [tf.name, tf]));
  const constValues = Object.fromEntries(constants.map(c => [c.name, Number(c.value ?? 0)]));
  const flowsByStock = new Map(stocks.map(st => [st.id, flows.filter(f => f.sourceStockId === st.id || f.destStockId === st.id)]));

  return { unsupported: null, byId, byName, stockIds, astById, refsById, blockedById, tableByName, constValues, flowsByStock };
}

// scope for step `i`: TIME + constants + every stock/flow/aux's recorded
// value at that step (constants and any variable missing a finite value at
// this step are simply omitted — a Var reference to a genuinely missing
// name throws inside evaluateEquation, caught by the caller as "not
// reconstructable this interval" rather than silently substituting 0).
function buildScope(ctx, timeSeries, timeAxis, i) {
  const scope = { TIME: timeAxis[i], ...ctx.constValues, __tableFunctions: ctx.tableByName };
  for (const [id, v] of ctx.byId) {
    const series = timeSeries[id];
    const val = series?.[i];
    if (typeof val === 'number' && Number.isFinite(val)) scope[v.name] = val;
  }
  return scope;
}

// For every reconstructable z (flow/aux with a usable AST), the
// equation-attribution share of each of its referenced inputs at interval
// [i, i+1]: baseline = z evaluated with every input at step i; for each
// input, perturb ONLY that one input to its step i+1 value (TIME included
// — TIME always "moves"; a constant's i+1 "value" is itself, so it always
// contributes exactly 0, correctly reflecting that a fixed parameter
// doesn't drive within-run dynamics) and take |Δz|. Score = |Δz_input| /
// Σ|Δz_·|, guarded to 0 (not NaN) when the sum is 0 (a genuinely static
// step). Returns Map<zId, Map<inputName, score> | null> — null means "not
// reconstructable this interval" (parse/eval failure), propagated by the
// caller as a null link score, never a manufactured number.
function computeEquationScores(ctx, timeSeries, timeAxis, i) {
  const scope = buildScope(ctx, timeSeries, timeAxis, i);
  const out = new Map();

  for (const [zId, ast] of ctx.astById) {
    const refs = ctx.refsById ? ctx.refsById.get(zId) : [...getReferencedVariables(ast)];
    let baseline;
    try { baseline = evaluateEquation(ast, scope); } catch { out.set(zId, null); continue; }
    if (typeof baseline !== 'number' || !Number.isFinite(baseline)) { out.set(zId, null); continue; }

    const deltas = {};
    let sumAbs = 0;
    let failed = false;
    for (const name of refs) {
      let nextVal;
      if (name === 'TIME') nextVal = timeAxis[i + 1];
      else if (name === 'DATE') nextVal = scope.DATE; // not modelled as advancing here; contributes 0
      else {
        const entry = ctx.byName.get(name);
        const series = entry ? timeSeries[entry.id] : null;
        const v = series?.[i + 1];
        nextVal = (typeof v === 'number' && Number.isFinite(v)) ? v : scope[name];
      }
      if (nextVal === undefined) { deltas[name] = 0; continue; }
      // Perturb in place and restore, rather than copying the whole scope
      // for every input: the copy made this O(variables) per evaluation and
      // took tens of seconds on a model with a few hundred variables.
      const had = Object.prototype.hasOwnProperty.call(scope, name);
      const saved = scope[name];
      scope[name] = nextVal;
      let perturbed;
      try { perturbed = evaluateEquation(ast, scope); }
      catch { failed = true; }
      finally { if (had) scope[name] = saved; else delete scope[name]; }
      if (failed) break;
      if (typeof perturbed !== 'number' || !Number.isFinite(perturbed)) { failed = true; break; }
      const d = Math.abs(perturbed - baseline);
      deltas[name] = d;
      sumAbs += d;
    }
    if (failed) { out.set(zId, null); continue; }

    const scores = {};
    for (const name of refs) scores[name] = sumAbs > 0 ? deltas[name] / sumAbs : 0;
    out.set(zId, scores);
  }
  return out;
}

// Every flow touching `stock` (either direction) competes for a share of
// the stock's net change at interval i, by |rate| — the plan's "each
// flow's share of the stock's net change is |flow·dt| / Σ|flows·dt|" with
// dt cancelling (every flow at the same stock, same interval, shares the
// same dt). Returns Map<stockId, Map<flowId, score>>.
function computeFlowShareScores(model, timeSeries, i, flowsByStock = null) {
  const out = new Map();
  for (const s of model.stocks || []) {
    const related = flowsByStock?.get(s.id)
      ?? (model.flows || []).filter(f => f.sourceStockId === s.id || f.destStockId === s.id);
    const abs = {};
    let sum = 0;
    for (const f of related) {
      const v = timeSeries[f.id]?.[i];
      const a = (typeof v === 'number' && Number.isFinite(v)) ? Math.abs(v) : 0;
      abs[f.id] = a;
      sum += a;
    }
    const scores = {};
    for (const f of related) scores[f.id] = sum > 0 ? abs[f.id] / sum : 0;
    out.set(s.id, scores);
  }
  return out;
}

// One edge's score at interval i, or null if unreconstructable.
function edgeScore(ctx, equationScores, flowShareScores, from, to, linkId) {
  if (isPipeEdge(linkId)) {
    const flowId = pipeFlowId(linkId);
    const stockId = ctx.stockIds.has(from) ? from : to;
    return flowShareScores.get(stockId)?.[flowId] ?? 0;
  }
  const zScores = equationScores.get(to);
  if (zScores == null) return null; // z's own equation isn't reconstructable this interval
  const xVar = ctx.byId.get(from);
  if (!xVar) return null;
  // A dangling causalLink (drawn, but the target's equation doesn't
  // actually reference the source) has no measurable contribution to
  // attribute — 0, an honest "this edge isn't really driving z", not a
  // crash or a fabricated positive score.
  return zScores[xVar.name] ?? 0;
}

function rotateToStock(nodeIds, stockIds) {
  const i = nodeIds.findIndex(id => stockIds.has(id));
  return i > 0 ? [...nodeIds.slice(i), ...nodeIds.slice(0, i)] : nodeIds;
}

// computeLoopDominance(model, result) → {
//   unsupported: 'subscripted' | null,
//   loops: [{ id, label, type, stableId, nodeIds, nodeNames, blockedBy: [{ id, name, reason }] }],
//   intervals: [{ time, shares: [{ loopId, share }], dominantLoopId }],
// }
// `intervals` has one entry per recorded interval [t_i, t_i+1] — length
// timeAxis.length - 1. `share` is null when that loop routes through an
// unreconstructable link at this interval (never a fabricated number);
// `dominantLoopId` is the loop with the highest non-null share, or null
// when every loop is null or the model has zero detected loops.
export function computeLoopDominance(model, result) {
  const ctx = buildContext(model);
  if (ctx.unsupported) return { unsupported: ctx.unsupported, loops: [], intervals: [] };

  const { reinforcing, balancing } = detectLoops(model);
  const allLoops = [...reinforcing, ...balancing];
  if (allLoops.length === 0) return { unsupported: null, loops: [], intervals: [] };

  const { timeSeries, timeAxis } = result;
  const nSteps = (timeAxis || []).length;

  const loopEdges = allLoops.map(loop => loop.linkIds.map((linkId, idx) => ({
    linkId,
    from: loop.nodeIds[idx],
    to: loop.nodeIds[(idx + 1) % loop.nodeIds.length],
  })));

  const intervals = [];
  for (let i = 0; i < nSteps - 1; i++) {
    const equationScores = computeEquationScores(ctx, timeSeries, timeAxis, i);
    const flowShareScores = computeFlowShareScores(model, timeSeries, i, ctx.flowsByStock);

    const raw = loopEdges.map(edges => {
      let product = 1;
      for (const { from, to, linkId } of edges) {
        const score = edgeScore(ctx, equationScores, flowShareScores, from, to, linkId);
        if (score == null) return null;
        product *= score;
      }
      return product;
    });

    const sumRaw = raw.reduce((a, b) => a + (b ?? 0), 0);
    const shares = raw.map(r => {
      if (r == null) return null;
      return sumRaw > 0 ? r / sumRaw : 0;
    });

    let dominantIdx = -1, dominantShare = -1;
    shares.forEach((s, idx) => { if (s != null && s > dominantShare) { dominantShare = s; dominantIdx = idx; } });

    intervals.push({
      time: timeAxis[i],
      shares: allLoops.map((loop, idx) => ({ loopId: loop.id, share: shares[idx] })),
      dominantLoopId: dominantIdx >= 0 ? allLoops[dominantIdx].id : null,
    });
  }

  return {
    unsupported: null,
    loops: allLoops.map(l => ({
      id: l.id, label: l.label, type: l.type, stableId: l.stableId,
      nodeIds: l.nodeIds,
      // Read from a stock where the loop has one ("Customers → Adoption →
      // Customers"), which is how modellers usually say a loop out loud.
      nodeNames: rotateToStock(l.nodeIds, ctx.stockIds).map(id => ctx.byId.get(id)?.name || id),
      // A loop routing through any of these is null at every interval —
      // reason is 'delay' | 'random' | 'unreadable' | 'no-equation'.
      blockedBy: [...new Set(l.nodeIds)].filter(id => ctx.blockedById.has(id))
        .map(id => ({ id, name: ctx.byId.get(id)?.name || id, reason: ctx.blockedById.get(id) })),
    })),
    intervals,
  };
}

// Exported for direct/unit testing of the individual attribution rules in
// isolation, without needing a full engine run to build a `ctx`.
export { buildContext, computeFlowShareScores, computeEquationScores };
