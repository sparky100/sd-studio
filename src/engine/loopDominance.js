// 4G (FN-11, Loops-That-Matter): post-run loop dominance analysis. Pure —
// no React/DOM. Reconstructs, from a FINISHED result's recorded timeSeries
// (no integrator changes, no engine-version implications — works on any
// result including a saved run), which of the model's feedback loops is
// driving behaviour at each recorded interval, and exposes the per-loop
// share series a dominance strip/chart needs. See ADR-036 for the scope
// boundaries and ADR-039 for the scoring method.
//
// Scoring is Loops That Matter (Schoenberg, Davidsen & Eberlein 2020), on
// the recorded steps t0 → t1 (consecutive saved points):
//
//   aux/flow link x → z:  LS = |Δz_x / Δz| · sign(Δz_x / Δx)
//        Δz_x = z's equation re-evaluated with ONLY x moved to its t1
//        value (everything else at t0), minus z at t0. Δz is z's change
//        over the interval. LS = 0 when Δz = 0 or Δx = 0.
//   inflow  i → stock s:  LS = +|Δi| / Δ(net flow of s)
//   outflow o → stock s:  LS = −|Δo| / Δ(net flow of s)
//        The denominator is the change in the stock's NET FLOW, not the
//        change in the stock and not the flow's value. See
//        stockLinkScore for why the numerator is |Δ|.
//   loop score = product of its link scores (signed);
//   relative score = loop score / Σ over ALL loops of |loop score|.
//   "In charge" = the largest |relative score|. The sign is kept
//   (`signedShare`); the loop's type (R/B) comes from its structure.
//
// Intervals are the recorded steps, so with SAVEPER > dt, or under RK4
// (whose recorded values are the step-start states), the scores are those of
// the saved points — consistent with the stored series by construction.

import { detectLoops, MAX_LOOPS, MAX_LOOP_INSTANCES, MAX_ELEMENT_LOOPS } from './loops.js';
import { buildDataSeries } from './dataSeries.js';
import { parseEquation, evaluateEquation, getComputeDependencies, usesDelayOrInitial, usesStochastic } from './equations.js';
import { hasSubscripts } from './subscriptUtils.js';
import { isSubscriptedModel, cachedFlatten, flattenSubscriptedResult, describeElementLoop, elementCycleKey } from './subscriptFlatten.js';
import { interpolateTable } from './tableInterpolation.js';

// A standalone table function (a Table variable or XMILE graphical
// function: `inputVariableId` set, read by name) is a variable on the loops
// through it, but the run doesn't record its value. For scoring it becomes
// an auxiliary LOOKUP(table, input) whose series is the curve read at the
// input's recorded values, which is what the integrator computed. The
// model and result come back unchanged when there are none.
export function withTableVariables(model, result) {
  const vars = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])];
  const byId = new Map(vars.map(v => [v.id, v]));
  const tables = (model.tableFunctions || []).filter(t => t.id && byId.has(t.inputVariableId) && !hasSubscripts(byId.get(t.inputVariableId)));
  if (tables.length === 0) return { model, result };
  const ids = new Set(tables.map(t => t.id));
  const next = {
    ...model,
    auxiliaries: [...(model.auxiliaries || []), ...tables.map(t => ({ id: t.id, name: t.name, equation: `LOOKUP("${t.name}", "${byId.get(t.inputVariableId).name}")` }))],
    tableFunctions: model.tableFunctions.map(t => (ids.has(t.id) ? { ...t, inputVariableId: null } : t)),
  };
  if (!result?.timeSeries) return { model: next, result };
  const timeSeries = { ...result.timeSeries };
  for (const t of tables) {
    const input = byId.get(t.inputVariableId);
    const xs = timeSeries[input.id] || (typeof input.value === 'number' ? (result.timeAxis || []).map(() => input.value) : null);
    if (xs) timeSeries[t.id] = Array.from(xs, x => (Number.isFinite(x) ? interpolateTable(t, x) : NaN));
  }
  return { model: next, result: { ...result, timeSeries } };
}

// Indexes the model once (ids/names/parsed equations) and decides up front
// whether this model is in scope at all.
function buildContext(model) {
  const { stocks = [], flows = [], auxiliaries = [], constants = [], tableFunctions = [] } = model;
  const allVars = [...stocks, ...flows, ...auxiliaries, ...constants];

  // A subscripted model is scored on its element model (ADR-041,
  // subscriptFlatten.js) by the callers below; reaching here with one is a
  // caller that didn't, so it's refused rather than mis-scored.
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
  const refsById = new Map([...astById].map(([id, ast]) => [id, [...getComputeDependencies(ast)]]));

  const tableByName = Object.fromEntries((tableFunctions || []).map(tf => [tf.name, tf]));
  const constValues = Object.fromEntries(constants.map(c => [c.name, Number(c.value ?? 0)]));
  const flowsByStock = new Map(stocks.map(st => [st.id, flows.filter(f => f.sourceStockId === st.id || f.destStockId === st.id)]));
  const flowById = new Map(flows.map(f => [f.id, f]));

  return { unsupported: null, byId, byName, stockIds, astById, refsById, blockedById, tableByName, dataSeries: buildDataSeries(model), constValues, flowsByStock, flowById };
}

// scope for step `i`: TIME + constants + every stock/flow/aux's recorded
// value at that step (constants and any variable missing a finite value at
// this step are simply omitted — a Var reference to a genuinely missing
// name throws inside evaluateEquation, caught by the caller as "not
// reconstructable this interval" rather than silently substituting 0).
function buildScope(ctx, timeSeries, timeAxis, i) {
  const scope = { TIME: timeAxis[i], ...ctx.constValues, __tableFunctions: ctx.tableByName, __dataSeries: ctx.dataSeries };
  for (const [id, v] of ctx.byId) {
    const series = timeSeries[id];
    const val = series?.[i];
    if (typeof val === 'number' && Number.isFinite(val)) scope[v.name] = val;
  }
  return scope;
}

// ── Link scores (LTM) ──────────────────────────────────────────────────────

// Floating-point noise is not a change: a delta this small next to the
// values it came from is treated as exactly zero. 1e-12 relative is far
// below anything a model's own dynamics produce and well above rounding
// noise; it is not smoothing — a real near-zero denominator (a turning
// point) keeps its large, honest score.
const REL_EPS = 1e-12;
function negligible(delta, ...scale) {
  let m = 0;
  for (const v of scale) { const a = Math.abs(v); if (a > m) m = a; }
  return Math.abs(delta) <= REL_EPS * m || delta === 0;
}
const finite = v => typeof v === 'number' && Number.isFinite(v);

// How an edge from → to is scored.
//   'equation'        to is a flow/aux with a readable equation
//   'inflow'/'outflow' from is a flow filling/draining stock `to`
//   'blocked'         to's equation can't be re-evaluated (delay, random…)
//   'inert'           a drawn link nothing in the equations backs: 0
function classifyEdge(ctx, from, to) {
  if (ctx.stockIds.has(to)) {
    const f = ctx.flowById.get(from);
    if (f && f.destStockId === to) return { kind: 'inflow', flowId: from, stockId: to };
    if (f && f.sourceStockId === to) return { kind: 'outflow', flowId: from, stockId: to };
    return { kind: 'inert' };
  }
  if (ctx.astById.has(to)) return { kind: 'equation', from, to };
  if (ctx.blockedById.has(to)) return { kind: 'blocked' };
  return { kind: 'inert' };
}

function netFlow(ctx, timeSeries, stockId, i) {
  let net = 0;
  for (const f of ctx.flowsByStock.get(stockId) || []) {
    const v = timeSeries[f.id]?.[i];
    if (!finite(v)) return null;
    if (f.destStockId === stockId) net += v;
    if (f.sourceStockId === stockId) net -= v;
  }
  return net;
}

// Link score of an inflow/outflow edge at interval i, or null.
export function stockLinkScore(ctx, timeSeries, i, { kind, flowId, stockId }) {
  const f0 = timeSeries[flowId]?.[i], f1 = timeSeries[flowId]?.[i + 1];
  const n0 = netFlow(ctx, timeSeries, stockId, i), n1 = netFlow(ctx, timeSeries, stockId, i + 1);
  if (!finite(f0) || !finite(f1) || n0 == null || n1 == null) return null;
  const dF = f1 - f0, dN = n1 - n0;
  if (negligible(dN, n0, n1, f0, f1) || negligible(dF, f0, f1)) return 0;
  // Magnitude |Δflow / Δnetflow|; sign = the link's direction (+1 inflow,
  // −1 outflow) times the sign of Δnetflow, i.e. ±|Δflow| / Δnetflow. This
  // is the form that reproduces the published SIR relative scores. The raw
  // signed ratio Δflow/Δnetflow does not: late in an epidemic Δinfection and
  // Δnetflow have opposite signs, so it reports the reinforcing contagion
  // loop as negative and the balancing recovery loop as positive.
  return (kind === 'inflow' ? 1 : -1) * Math.abs(dF) / dN;
}

// Link scores for every input of equation variable z at interval i:
// Map<inputName, number>, or null if z can't be reconstructed. `scope0` and
// `scope1` are the recorded values at the two ends of the interval.
export function equationLinkScores(ctx, scope0, scope1, timeSeries, i, zId) {
  const ast = ctx.astById.get(zId);
  const refs = ctx.refsById.get(zId);
  const z0 = timeSeries[zId]?.[i], z1 = timeSeries[zId]?.[i + 1];
  if (!finite(z0) || !finite(z1)) return null;
  let baseline;
  try { baseline = evaluateEquation(ast, scope0); } catch { return null; }
  if (!finite(baseline)) return null;
  const dZ = z1 - z0;
  const out = new Map();
  for (const name of refs) {
    if (name === 'TIME' || name === 'DATE') continue;
    const x0 = scope0[name], x1 = scope1[name];
    if (!finite(x0) || !finite(x1)) { out.set(name, 0); continue; }
    const dX = x1 - x0;
    if (negligible(dX, x0, x1) || negligible(dZ, z0, z1)) { out.set(name, 0); continue; }
    // Move only x; perturb in place and restore (copying the scope per
    // input made this O(variables) per evaluation).
    scope0[name] = x1;
    let perturbed;
    try { perturbed = evaluateEquation(ast, scope0); } catch { scope0[name] = x0; return null; }
    scope0[name] = x0;
    if (!finite(perturbed)) return null;
    const dZx = perturbed - baseline;
    out.set(name, dZx === 0 ? 0 : (Math.abs(dZx / dZ)) * Math.sign(dZx) * Math.sign(dX));
  }
  return out;
}

function rotateToStock(nodeIds, stockIds) {
  const i = nodeIds.findIndex(id => stockIds.has(id));
  return i > 0 ? [...nodeIds.slice(i), ...nodeIds.slice(0, i)] : nodeIds;
}

// When loop dominance can't give a trustworthy answer for a model:
//  - 'too-many-loops': the loop search hit its cap, so the loops it found are
//    an arbitrary part of the whole, not a sample of the important ones;
//  - 'mostly-unscored': more than UNSCORED_LIMIT of the loops pass through a
//    variable that can't be re-evaluated from a finished run (a delay,
//    INITIAL, a random function), so the shares would be shares of a few.
// Returns { reason, loopsFound, truncated, unscored } plus `distinct` or
// `perElement` (which cap tripped), or null.
export const UNSCORED_LIMIT = 0.5;
export function loopAnalysisLimit({ truncated, total, unscored, truncatedBy = null }) {
  if (truncated) {
    return {
      reason: 'too-many-loops', loopsFound: total, truncated: true, unscored,
      // `distinct`: the cap counts Design loops, each segment's copy once
      // (ADR-041). `perElement`: the search stopped on element copies of
      // loops — a cross-element explosion, or a very large segment list.
      ...(truncatedBy === 'groups' ? { distinct: true } : {}),
      ...(truncatedBy === 'instances' || truncatedBy === 'total' ? { perElement: true } : {}),
    };
  }
  if (total > 0 && unscored / total > UNSCORED_LIMIT) return { reason: 'mostly-unscored', loopsFound: total, truncated: false, unscored };
  return null;
}

// The same check from structure alone (no run needed): the loops
// detectLoops found, and which of them pass through a variable that can't be
// re-evaluated. Null when the model is fine. A subscripted model is checked
// on its element model, grouping the element copies by Design loop so the
// cap counts mechanisms, not segments (ADR-041); `detected` is only used for
// a scalar one.
export function structuralLoopLimit(model, detected, search = null) {
  if (isSubscriptedModel(model)) {
    const flat = cachedFlatten(model);
    if (flat.unsupported) return null;
    return structuralLoopLimit(flat.model, null, {
      groupKeyOf: ids => elementCycleKey(ids, flat.origin),
      maxGroups: MAX_LOOPS,
      maxInstancesPerGroup: MAX_LOOP_INSTANCES,
      hardMaxCycles: MAX_ELEMENT_LOOPS,
    });
  }
  detected = detected || detectLoops(model, search || undefined);
  const ctx = buildContext(model);
  if (ctx.unsupported) return null;
  const all = [...detected.reinforcing, ...detected.balancing];
  const unscored = all.filter(l => l.nodeIds.some(id => ctx.blockedById.has(id))).length;
  return loopAnalysisLimit({
    truncated: !!detected.truncated,
    // With grouping, the count that matters is the mechanisms found, not
    // their element copies.
    total: detected.truncatedBy === 'groups' ? (detected.groups ?? all.length) : all.length,
    unscored,
    truncatedBy: detected.truncatedBy,
  });
}

// In words, for every surface that reports it.
export function loopAnalysisLimitWords(limit) {
  if (!limit) return null;
  // `perElement`: the search stopped on element copies (a cross-element
  // explosion, or a very large segment list). Otherwise the cap that
  // tripped counts DISTINCT loops, with each segment's copy counted once.
  if (limit.reason === 'too-many-loops') {
    if (limit.perElement) {
      return `Counted element by element (each element of a subscripted variable has its own loops), this model has more than ${limit.loopsFound.toLocaleString('en-GB')} element copies of its feedback loops, too many to score one by one, so the quick loop analysis can't rank them. A full loop analysis can (Run → Dominance).`;
    }
    return `This model has more than ${limit.loopsFound.toLocaleString('en-GB')} ${limit.distinct ? "distinct feedback loops (each segment's copy of a loop counts once)" : 'feedback loops'}, too many to analyse one by one, so the quick loop analysis can't rank them. A full loop analysis can (Run → Dominance). The loops are still listed in Design.`;
  }
  return `${limit.unscored.toLocaleString('en-GB')} of this model's ${limit.loopsFound.toLocaleString('en-GB')} feedback loops pass through a delay, INITIAL or random function, which the quick loop analysis can't score from a finished run, so it can't rank them. A full loop analysis can (Run → Dominance).`;
}

// Loops kept in the result, ranked; the rest are counted, not dropped
// silently (`loopsNotShown`). The scoring itself always uses every loop —
// the relative score's denominator includes the ones not shown.
export const DEFAULT_MAX_SHOWN_LOOPS = 200;

// computeLoopDominance(model, result, { maxLoops }) → {
//   unsupported: 'subscripted' | null,
//   loops: [{ id, label, type, stableId, nodeIds, nodeNames, blockedBy }],
//   intervals: [{ time, timeEnd, shares: [{ loopId, share, signedShare, score }],
//                 hiddenShare, dominantLoopId }],
//   totalLoops, loopsNotShown, enumerationTruncated,
// }
// `intervals` has one entry per recorded interval [t_i, t_i+1]. `share` is
// the loop's |relative score| (so shares + hiddenShare sum to 1); the signed
// relative score is `signedShare` and the raw loop score `score`. All are
// null when that loop routes through an unreconstructable link — never a
// fabricated number. `dominantLoopId` is the loop with the largest |relative
// score|, or null when every loop is null or nothing moved in the interval.
export function computeLoopDominance(model, result, opts = {}) {
  if (isSubscriptedModel(model)) return onElementModel(model, result, opts, computeLoopDominance);
  ({ model, result } = withTableVariables(model, result));
  const { maxLoops = DEFAULT_MAX_SHOWN_LOOPS } = opts;
  const ctx = buildContext(model);
  if (ctx.unsupported) return { unsupported: ctx.unsupported, loops: [], intervals: [] };

  const detected = detectLoops(model, {
    groupKeyOf: opts.loopGroupKeyOf || null,
    maxGroups: opts.maxLoopGroups ?? null,
    maxInstancesPerGroup: opts.maxLoopInstances ?? null,
    hardMaxCycles: opts.hardMaxCycles ?? null,
  });
  const allLoops = [...detected.reinforcing, ...detected.balancing];
  if (allLoops.length === 0) {
    return { unsupported: null, loops: [], intervals: [], totalLoops: 0, loopsNotShown: 0, enumerationTruncated: !!detected.truncated };
  }

  // Some models are beyond this analysis (product decision, October 2026):
  // rather than rank a partial or mostly-unscored set as if it were the
  // answer, say so and rank nothing. Checked before any scoring, which on
  // such a model is also the expensive part.
  const unscoredCount = allLoops.filter(l => l.nodeIds.some(id => ctx.blockedById.has(id))).length;
  const tooComplex = loopAnalysisLimit({
    truncated: !!detected.truncated,
    total: detected.truncatedBy === 'groups' ? (detected.groups ?? allLoops.length) : allLoops.length,
    unscored: unscoredCount,
    truncatedBy: detected.truncatedBy,
  });
  if (tooComplex) {
    return { unsupported: null, tooComplex, loops: [], intervals: [], totalLoops: allLoops.length, loopsNotShown: 0, enumerationTruncated: !!detected.truncated };
  }

  const { timeSeries, timeAxis } = result;
  const nSteps = (timeAxis || []).length;
  const nInt = Math.max(0, nSteps - 1);
  const nLoops = allLoops.length;

  // Unique edges across all loops, scored once per interval.
  const edgeIndex = new Map();
  const edges = [];
  const loopEdgeIdx = allLoops.map(loop => loop.linkIds.map((_, idx) => {
    const from = loop.nodeIds[idx], to = loop.nodeIds[(idx + 1) % loop.nodeIds.length];
    const key = `${from}>${to}`;
    let e = edgeIndex.get(key);
    if (e === undefined) {
      e = edges.length;
      edgeIndex.set(key, e);
      edges.push({ from, to, cls: classifyEdge(ctx, from, to) });
    }
    return e;
  }));

  // Relative scores for interval i: { rel: Float64Array (NaN = null), score, dom }.
  function scoreInterval(i) {
    const scope0 = buildScope(ctx, timeSeries, timeAxis, i);
    const scope1 = buildScope(ctx, timeSeries, timeAxis, i + 1);
    const zCache = new Map();
    const ls = new Array(edges.length);
    for (let k = 0; k < edges.length; k++) {
      const { from, to, cls } = edges[k];
      switch (cls.kind) {
        case 'inert': ls[k] = 0; break;
        case 'blocked': ls[k] = null; break;
        case 'inflow': case 'outflow': ls[k] = stockLinkScore(ctx, timeSeries, i, cls); break;
        default: {
          if (!zCache.has(to)) zCache.set(to, equationLinkScores(ctx, scope0, scope1, timeSeries, i, to));
          const m = zCache.get(to);
          const name = ctx.byId.get(from)?.name;
          ls[k] = m == null ? null : (m.get(name) ?? 0);
        }
      }
    }
    const score = new Float64Array(nLoops);
    let sumAbs = 0;
    for (let l = 0; l < nLoops; l++) {
      let p = 1;
      for (const k of loopEdgeIdx[l]) {
        if (ls[k] == null) { p = NaN; break; }
        p *= ls[k];
      }
      score[l] = p;
      if (!Number.isNaN(p)) sumAbs += Math.abs(p);
    }
    const rel = new Float64Array(nLoops);
    let dom = -1, best = 0;
    for (let l = 0; l < nLoops; l++) {
      if (Number.isNaN(score[l])) { rel[l] = NaN; continue; }
      rel[l] = sumAbs > 0 ? score[l] / sumAbs : 0;
      if (Math.abs(rel[l]) > best) { best = Math.abs(rel[l]); dom = l; }
    }
    return { rel, score, dom, ls };
  }

  // Pass 1 keeps everything when it fits; otherwise only the statistics
  // that decide which loops to keep, and pass 2 re-scores the kept ones.
  const keepAll = nLoops <= maxLoops;
  const stored = keepAll ? [] : null;
  const domCount = new Array(nLoops).fill(0);
  const sumShare = new Array(nLoops).fill(0);
  // The sign each equation link actually had in the run. An equation link's
  // score carries sign(Δz_x / Δx), the measured direction of the effect, so
  // a link whose inferred polarity is unknown (e.g. one factor of a product
  // whose other factors' signs can't be read from the text) gets its sign
  // from the run when it never changes. Stock links keep their structural
  // sign (inflow +, outflow −); their score's sign follows the change in net
  // flow, not the link's direction, so it says nothing about polarity.
  const edgePos = new Array(edges.length).fill(0);
  const edgeNeg = new Array(edges.length).fill(0);
  for (let i = 0; i < nInt; i++) {
    const r = scoreInterval(i);
    for (let k = 0; k < edges.length; k++) {
      if (r.ls[k] > 0) edgePos[k]++;
      else if (r.ls[k] < 0) edgeNeg[k]++;
    }
    if (r.dom >= 0) domCount[r.dom]++;
    for (let l = 0; l < nLoops; l++) if (!Number.isNaN(r.rel[l])) sumShare[l] += Math.abs(r.rel[l]);
    if (keepAll) stored.push(r);
  }

  // A loop's polarity from the signs measured in the run: null when any of
  // its links is never active or changes sign, or is scored through a
  // delay/unreadable equation.
  function measuredLoopType(edgeIdx) {
    let negatives = 0;
    for (const k of edgeIdx) {
      const { kind } = edges[k].cls;
      if (kind === 'outflow') { negatives++; continue; }
      if (kind === 'inflow') continue;
      if (kind !== 'equation') return null;
      if (edgePos[k] && !edgeNeg[k]) continue;
      if (edgeNeg[k] && !edgePos[k]) { negatives++; continue; }
      return null;
    }
    return negatives % 2 ? 'B' : 'R';
  }

  let shownIdx;
  if (keepAll) shownIdx = allLoops.map((_, l) => l);
  else {
    shownIdx = allLoops.map((_, l) => l)
      .sort((a, b) => domCount[b] - domCount[a] || sumShare[b] - sumShare[a] || a - b)
      .slice(0, maxLoops)
      .sort((a, b) => a - b);
  }
  const shown = new Set(shownIdx);

  const intervals = [];
  for (let i = 0; i < nInt; i++) {
    const r = keepAll ? stored[i] : scoreInterval(i);
    let hidden = 0;
    if (!keepAll) for (let l = 0; l < nLoops; l++) if (!shown.has(l) && !Number.isNaN(r.rel[l])) hidden += Math.abs(r.rel[l]);
    intervals.push({
      time: timeAxis[i],
      timeEnd: timeAxis[i + 1],
      shares: shownIdx.map(l => {
        const nul = Number.isNaN(r.rel[l]);
        return {
          loopId: allLoops[l].id,
          share: nul ? null : Math.abs(r.rel[l]),
          signedShare: nul ? null : r.rel[l],
          score: nul ? null : r.score[l],
        };
      }),
      hiddenShare: hidden,
      dominantLoopId: r.dom >= 0 && shown.has(r.dom) ? allLoops[r.dom].id : null,
    });
  }

  return {
    unsupported: null,
    loops: shownIdx.map(l => {
      const lp = allLoops[l];
      const runType = lp.polarityUncertain ? measuredLoopType(loopEdgeIdx[l]) : null;
      // An uncertain label the run agrees with stops being uncertain; one it
      // contradicts stays uncertain and carries what the run showed.
      const confirmed = runType === lp.type;
      return {
        id: lp.id, label: confirmed ? lp.label.replace(/\?$/, '') : lp.label,
        polarityUncertain: !!lp.polarityUncertain && !confirmed, type: lp.type, stableId: lp.stableId,
        ...(runType ? { runType, polarityFromRun: confirmed } : {}),
        nodeIds: lp.nodeIds,
        // Read from a stock where the loop has one ("Customers → Adoption →
        // Customers"), which is how modellers usually say a loop out loud.
        nodeNames: rotateToStock(lp.nodeIds, ctx.stockIds).map(id => ctx.byId.get(id)?.name || id),
        // A loop routing through any of these is null at every interval —
        // reason is 'delay' | 'random' | 'unreadable' | 'no-equation'.
        blockedBy: [...new Set(lp.nodeIds)].filter(id => ctx.blockedById.has(id))
          .map(id => ({ id, name: ctx.byId.get(id)?.name || id, reason: ctx.blockedById.get(id) })),
      };
    }),
    intervals,
    totalLoops: nLoops,
    loopsNotShown: nLoops - shownIdx.length,
    // True when the loop finder hit its own cap: there are MORE loops than
    // `totalLoops`, and none of the scores below include them.
    enumerationTruncated: !!detected.truncated,
  };
}

// A subscripted model's dominance (ADR-041): the analysis `run` on its
// element model, every element of a subscripted variable a scalar of its
// own. Loops come back per element ("Customers[SME] → Churn[SME] →
// Customers[SME]") with what they are in the model as drawn:
//   baseNodeIds    the model's variables on the loop, for highlighting;
//   elements       the elements it runs through;
//   baseStableId   the Design loop it is one instance of (null if none).
// `unsupported: 'subscripted'` (with `unsupportedReason`) only when part of
// the model can't be written per element.
export function onElementModel(model, result, opts, run) {
  const flat = cachedFlatten(model);
  if (flat.unsupported) return { unsupported: 'subscripted', unsupportedReason: flat.unsupported, loops: [], intervals: [] };
  // The loop search runs on the element model, but its cap counts Design
  // loops: five segments of Customers → Churn are five element loops and one
  // mechanism, and must not use five of the ten thousand places
  // (loopDominance.js / loops.js MAX_LOOPS). The instance caps keep a
  // genuinely explosive cross-element model from filling memory.
  const elementOpts = {
    ...opts,
    loopGroupKeyOf: ids => elementCycleKey(ids, flat.origin),
    maxLoopGroups: MAX_LOOPS,
    maxLoopInstances: MAX_LOOP_INSTANCES,
    hardMaxCycles: MAX_ELEMENT_LOOPS,
  };
  const dom = run(flat.model, flattenSubscriptedResult(result, flat), elementOpts);
  return {
    ...dom,
    ...(dom.tooComplex ? { tooComplex: { ...dom.tooComplex, perElement: dom.tooComplex.perElement || false } } : {}),
    subscripted: true,
    loops: (dom.loops || []).map(l => ({ ...l, ...describeElementLoop(l.nodeIds, flat, model) })),
  };
}

// Exported for direct/unit testing of the individual attribution rules in
// isolation, without needing a full engine run to build a `ctx`.
export { buildContext };
