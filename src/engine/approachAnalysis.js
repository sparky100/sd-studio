// "Excel or Loop?" — does this model need system dynamics, or would a
// spreadsheet do? Deterministic, like equationPatterns.js: no AI.
//
// A spreadsheet can step any model through time one row at a time, so the
// question isn't whether Excel *could* compute it. It's whether the model's
// behaviour comes from feedback — loops through several variables or
// stocks, with delays and nonlinear effects inside them, and control moving
// between loops during the run. That is what stocks-and-flows diagrams and
// loop analysis are for, and what a column of formulas hides.
//
// Structure is read from the equations (the real dependencies), not the
// drawn causal links, so it can't be fooled by a missing or stray arrow.
// Feedback = a strongly connected component of that graph (Tarjan). A
// component with one stock, its own flow and at most one helper, all linear
// and with no delay, is "simple" — compounding or decay, one formula per row
// in a spreadsheet — and doesn't count towards the verdict.
//
// analyseApproach(model, result?) works from structure alone; given a
// finished run it also scores behaviour (loop dominance changing hands,
// stocks in feedback that turn).
//
// → { verdict: 'excel' | 'either' | 'loop', headline, summary, score,
//     fromRun, reasons: [{ favours: 'loop' | 'excel' | 'neutral', text }],
//     suggestions: string[], structure, behaviour }

import { parseEquation, getReferencedVariables } from './equations.js';
import { computeLoopDominance } from './loopDominance.js';
import { dominancePeriods } from './loopDominanceSummary.js';

const DELAY_CALLS = new Set(['DELAY1', 'DELAY3', 'DELAY_FIXED', 'DELAY_N', 'SMOOTH', 'SMOOTH3', 'SMOOTH_N', 'TREND', 'FORECAST']);
const NONLINEAR_CALLS = new Set(['MAX', 'MIN', 'ABS', 'IF_THEN_ELSE', 'LOOKUP', 'SQRT', 'EXP', 'LN', 'LOG', 'SIN', 'COS', 'TAN', 'ARCSIN', 'ARCCOS', 'ARCTAN', 'FLOOR', 'MODULO', 'ROUND', 'INTEGER', 'XIDZ', 'ZIDZ', 'VMAX', 'VMIN']);
const TIME_CALLS = new Set(['STEP', 'RAMP', 'PULSE', 'PULSE_TRAIN']);
const THRESHOLD_OPS = new Set(['>', '<', '>=', '<=', '=', '==', '<>', '!=', 'AND', 'OR']);

function parse(eq, names) {
  if (eq == null || String(eq).trim() === '') return null;
  const parsed = parseEquation(String(eq), names);
  return parsed.ok ? parsed.ast : null;
}

// What one equation does: delay/smoothing, a nonlinear effect, a set path
// over time. `isState(name)` says whether a name is a calculated variable
// (not a constant), so `a * b` is only nonlinear when both sides move.
function equationTraits(ast, isState) {
  let delay = false, nonlinear = false, timeDriven = false;
  const movesIn = node => [...getReferencedVariables(node)].some(isState);
  function walk(node) {
    if (!node) return;
    if (node.type === 'Var' && (node.name === 'TIME' || node.name === 'DATE')) timeDriven = true;
    if (node.type === 'Call') {
      if (DELAY_CALLS.has(node.name)) delay = true;
      if (NONLINEAR_CALLS.has(node.name)) nonlinear = true;
      if (TIME_CALLS.has(node.name)) timeDriven = true;
    }
    if (node.type === 'BinOp') {
      if (THRESHOLD_OPS.has(node.op)) nonlinear = true;
      else if ((node.op === '*' || node.op === '/') && movesIn(node.left) && movesIn(node.right)) nonlinear = true;
      else if (node.op === '^' && movesIn(node.left) && movesIn(node.right)) nonlinear = true;
      else if (node.op === '^' && movesIn(node.left)) nonlinear = true;
    }
    walk(node.left); walk(node.right); walk(node.operand);
    (node.args || []).forEach(walk);
  }
  walk(ast);
  return { delay, nonlinear, timeDriven };
}

// The model as a dependency graph over its calculated variables: stocks,
// flows, auxiliaries and table functions. Constants never move, so they
// can't be on a loop and aren't nodes.
export function buildDependencyGraph(model) {
  const m = model || {};
  const stocks = m.stocks || [], flows = m.flows || [], auxes = m.auxiliaries || [], tfs = m.tableFunctions || [];
  const nodes = new Map();
  for (const s of stocks) nodes.set(s.id, { id: s.id, name: s.name, kind: 'stock' });
  for (const f of flows) nodes.set(f.id, { id: f.id, name: f.name, kind: 'flow' });
  for (const a of auxes) nodes.set(a.id, { id: a.id, name: a.name, kind: 'auxiliary' });
  for (const t of tfs) nodes.set(t.id, { id: t.id, name: t.name, kind: 'table' });
  const idByName = new Map([...nodes.values()].map(n => [n.name, n.id]));
  const isState = name => idByName.has(name);

  const edges = new Map([...nodes.keys()].map(id => [id, new Set()]));
  const add = (from, to) => { if (from && to && edges.has(from) && nodes.has(to)) edges.get(from).add(to); };

  const tfNames = new Set(tfs.map(t => t.name));
  const allNames = new Set([...nodes.values()].map(n => n.name).concat((m.constants || []).map(c => c.name), ['TIME', 'DATE']));
  for (const v of [...flows, ...auxes]) {
    const node = nodes.get(v.id);
    node.traits = { delay: false, nonlinear: false, timeDriven: false };
    // Per-element overrides (exceptEquations) can add dependencies too.
    for (const eq of [v.equation, ...Object.values(v.exceptEquations || {})]) {
      const ast = parse(eq, allNames);
      if (!ast) continue;
      const tr = equationTraits(ast, isState);
      for (const k of Object.keys(tr)) node.traits[k] ||= tr[k];
      for (const name of getReferencedVariables(ast)) {
        add(idByName.get(name), v.id);
        if (tfNames.has(name)) node.traits.nonlinear = true;
      }
    }
  }
  for (const f of flows) {
    add(f.id, f.destStockId);
    add(f.id, f.sourceStockId);
  }
  for (const t of tfs) {
    const node = nodes.get(t.id);
    const input = t.inputVariableId;
    node.traits = { delay: false, nonlinear: true, timeDriven: false };
    add(input, t.id);
  }
  for (const s of stocks) nodes.get(s.id).traits = { delay: false, nonlinear: false, timeDriven: false };
  // A delay built from stocks and flows, not a DELAY function: a stock that
  // fills from an inflow and passes its contents on to another stock at
  // `stock / time` (a pipeline, backlog or training stage). That is a
  // first-order material delay, the same structure DELAY1 hides.
  for (const s of materialDelayStocks(stocks, flows, allNames)) nodes.get(s.id).traits.delay = true;
  return { nodes, edges };
}

// Stocks that hold material for a while on its way to another stock: they
// have an inflow, and an outflow into another stock whose equation divides
// the stock by something (`stock / time`, also inside MIN/MAX). A stock that
// only drains to a cloud is decay, not a delay, so it isn't counted.
function materialDelayStocks(stocks, flows, allNames) {
  const byId = new Map(stocks.map(s => [s.id, s]));
  const filled = new Set(flows.map(f => f.destStockId).filter(Boolean));
  const out = new Set();
  for (const f of flows) {
    const src = byId.get(f.sourceStockId);
    if (!src || !byId.has(f.destStockId) || !filled.has(src.id)) continue;
    const ast = parse(f.equation, allNames);
    if (ast && dividesStock(ast, src.name)) out.add(src);
  }
  return [...out];
}

function dividesStock(node, name) {
  if (!node) return false;
  if (node.type === 'BinOp' && node.op === '/' && node.left?.type === 'Var' && node.left.name === name) return true;
  return dividesStock(node.left, name) || dividesStock(node.right, name) || dividesStock(node.operand, name)
    || (node.args || []).some(a => dividesStock(a, name));
}

// Tarjan's strongly connected components, iterative (large models would
// overflow the call stack). Returns components with a cycle: more than one
// node, or one node that depends on itself.
export function feedbackComponents({ nodes, edges }) {
  let index = 0;
  const idx = new Map(), low = new Map(), onStack = new Set(), stack = [], out = [];
  for (const start of nodes.keys()) {
    if (idx.has(start)) continue;
    const work = [[start, [...edges.get(start)], 0]];
    idx.set(start, index); low.set(start, index); index++;
    stack.push(start); onStack.add(start);
    while (work.length) {
      const frame = work[work.length - 1];
      const [v, succ] = frame;
      if (frame[2] < succ.length) {
        const w = succ[frame[2]++];
        if (!idx.has(w)) {
          idx.set(w, index); low.set(w, index); index++;
          stack.push(w); onStack.add(w);
          work.push([w, [...edges.get(w)], 0]);
        } else if (onStack.has(w)) {
          low.set(v, Math.min(low.get(v), idx.get(w)));
        }
        continue;
      }
      work.pop();
      if (work.length) {
        const parent = work[work.length - 1][0];
        low.set(parent, Math.min(low.get(parent), low.get(v)));
      }
      if (low.get(v) === idx.get(v)) {
        const comp = [];
        let w;
        do { w = stack.pop(); onStack.delete(w); comp.push(w); } while (w !== v);
        if (comp.length > 1 || edges.get(v).has(v)) out.push(comp);
      }
    }
  }
  return out;
}

function describeGroup(ids, nodes) {
  const members = ids.map(id => nodes.get(id));
  const stocks = members.filter(n => n.kind === 'stock');
  const delays = members.filter(n => n.traits?.delay);
  const nonlinear = members.filter(n => n.traits?.nonlinear);
  const simple = stocks.length <= 1 && members.length <= 3 && delays.length === 0 && nonlinear.length === 0;
  return {
    size: members.length,
    stocks: stocks.map(n => n.name),
    delays: delays.map(n => n.name),
    nonlinear: nonlinear.map(n => n.name),
    kind: stocks.length >= 2 ? 'coupled' : simple ? 'simple' : 'loop',
    ids,
  };
}

// Calculated variables that follow a set path over time (TIME, STEP, RAMP,
// a table over time) and feed into a stock, without being on a loop. In a
// model meant to explore feedback these are the places where a response to
// the model's own state might be missing.
function timeDrivers(graph, inFeedback) {
  const { nodes, edges } = graph;
  // Everything with a path to a stock: walk the edges backwards from them.
  const into = new Map([...nodes.keys()].map(id => [id, []]));
  for (const [from, tos] of edges) for (const to of tos) into.get(to).push(from);
  const reaches = new Set();
  const queue = [...nodes.values()].filter(n => n.kind === 'stock').map(n => n.id);
  while (queue.length) {
    for (const from of into.get(queue.pop())) if (!reaches.has(from)) { reaches.add(from); queue.push(from); }
  }
  return [...nodes.values()]
    .filter(n => n.kind !== 'stock' && n.traits?.timeDriven && !inFeedback.has(n.id) && reaches.has(n.id))
    .map(n => n.name);
}

// A finished run's behaviour: does control pass between loops, and do the
// stocks on loops turn (peak, trough, oscillate)? Only substantive feedback
// counts: a stock that drains itself and turns because its inflow follows a
// set path, or control passing to such a loop, says nothing about feedback.
function behaviourOf(model, result, onLoops) {
  if (!result?.timeSeries) return null;
  const out = { dominancePhases: null, typeSwitch: false, turningStocks: [], dominanceUnavailable: null };
  try {
    const dom = computeLoopDominance(model, result);
    if (dom.unsupported) out.dominanceUnavailable = dom.unsupported;
    else if (dom.tooComplex) out.dominanceUnavailable = dom.tooComplex.reason;
    else if (dom.loops.length) {
      const byId = new Map(dom.loops.map(l => [l.id, l]));
      const counts = id => { const l = byId.get(id); return (l?.baseNodeIds || l?.nodeIds || []).some(n => onLoops.has(n)); };
      // On a subscripted model, control passing between elements of one
      // Design loop (segment A's churn loop to segment B's) is not control
      // passing between loops.
      const keyOf = id => byId.get(id)?.baseStableId || id;
      const periods = [];
      for (const p of dominancePeriods(dom.intervals)) {
        if (!p.loopId || !counts(p.loopId)) continue;
        if (!periods.length || keyOf(periods.at(-1).loopId) !== keyOf(p.loopId)) periods.push(p);
      }
      out.dominancePhases = periods.length;
      out.typeSwitch = new Set(periods.map(p => byId.get(p.loopId)?.type)).size > 1;
      out.phaseLoops = periods.map(p => byId.get(p.loopId)?.nodeNames?.join(' → ') || p.loopId);
    }
  } catch {
    out.dominanceUnavailable = 'error';
  }
  for (const s of model.stocks || []) {
    if (!onLoops.has(s.id)) continue;
    const vals = result.timeSeries[s.id];
    if (!Array.isArray(vals) || typeof vals[0] !== 'number') continue;
    if (turns(vals) > 0) out.turningStocks.push(s.name);
  }
  return out;
}

// How many times a series changes direction by more than 5% of its range.
export function turns(vals) {
  let min = Infinity, max = -Infinity;
  for (const v of vals) { if (v < min) min = v; if (v > max) max = v; }
  const range = max - min;
  if (!(range > 0) || range <= Math.abs(max) * 1e-9) return 0;
  const tol = range * 0.05;
  let dir = 0, ext = 0, n = 0;
  for (let i = 1; i < vals.length; i++) {
    const v = vals[i];
    if (dir >= 0 && v > vals[ext]) { ext = i; if (dir === 0 && v - vals[0] > tol) dir = 1; continue; }
    if (dir <= 0 && v < vals[ext]) { ext = i; if (dir === 0 && vals[0] - v > tol) dir = -1; continue; }
    if (dir === 1 && vals[ext] - v > tol) { n++; dir = -1; ext = i; }
    else if (dir === -1 && v - vals[ext] > tol) { n++; dir = 1; ext = i; }
  }
  return n;
}

const HEADLINES = {
  excel: 'A spreadsheet would do',
  either: 'Either would work',
  loop: 'Loop is the better fit',
};

function listNames(names, max = 4) {
  const shown = names.slice(0, max);
  const rest = names.length - shown.length;
  return shown.join(', ') + (rest > 0 ? ` and ${rest} more` : '');
}

function pct(x) { return `${Math.round(x * 100)}%`; }

export function analyseApproach(model, result = null) {
  const graph = buildDependencyGraph(model);
  const calculated = graph.nodes.size;
  if (calculated === 0 || !(model?.stocks || []).length) {
    return {
      verdict: 'excel', headline: HEADLINES.excel, score: 0, fromRun: false,
      summary: 'The model has no stocks yet, so nothing builds up over time. A spreadsheet handles a calculation like this well.',
      reasons: [], suggestions: [], structure: { calculated, inFeedback: 0, substantiveShare: 0, groups: [], timeDrivers: [] }, behaviour: null,
    };
  }

  const groups = feedbackComponents(graph).map(ids => describeGroup(ids, graph.nodes));
  const inFeedback = new Set(groups.flatMap(g => g.ids));
  const substantive = groups.filter(g => g.kind !== 'simple');
  const substantiveVars = substantive.reduce((n, g) => n + g.size, 0);
  const share = substantiveVars / calculated;
  const coupled = substantive.filter(g => g.kind === 'coupled');
  const delayed = substantive.filter(g => g.delays.length);
  const nonlinear = substantive.filter(g => g.nonlinear.length);
  const drivers = timeDrivers(graph, inFeedback);

  const reasons = [];
  let score = 0;
  const loopReason = (text, points) => { reasons.push({ favours: 'loop', text }); score += points; };
  const excelReason = text => reasons.push({ favours: 'excel', text });

  if (groups.length === 0) {
    excelReason('No variable feeds back on itself: every result is worked out from the inputs and the stocks’ running totals. A spreadsheet does that row by row.');
  } else if (substantive.length === 0) {
    excelReason(`The only feedback is simple compounding or draining (${listNames(groups.flatMap(g => g.stocks))}), which a spreadsheet does with one formula per row.`);
  }
  if (coupled.length) {
    const biggest = coupled.reduce((a, b) => (b.stocks.length > a.stocks.length ? b : a));
    loopReason(`${biggest.stocks.length} stocks drive each other in a loop (${listNames(biggest.stocks)}). Changes ripple round and come back, which is hard to follow in a spreadsheet.`, 2);
  } else if (substantive.length) {
    const g = substantive[0];
    loopReason(`There is a feedback loop through ${g.size} variables around ${g.stocks[0] || 'a stock'}.`, 1);
  }
  if (substantive.length) {
    if (share >= 0.4) loopReason(`${pct(share)} of the calculated variables are on a feedback loop, so feedback is central to the model.`, 2);
    else if (share >= 0.15) loopReason(`${pct(share)} of the calculated variables are on a feedback loop.`, 1);
    else excelReason(`Only ${pct(share)} of the calculated variables are on a feedback loop (${substantiveVars} of ${calculated}). Most of the model is a calculation from inputs.`);
  }
  if (delayed.length) loopReason(`Feedback passes through delays or smoothing (${listNames(delayed.flatMap(g => g.delays))}), which is where overshoot and oscillation come from.`, 1);
  if (nonlinear.length) loopReason(`Feedback passes through nonlinear effects (${listNames(nonlinear.flatMap(g => g.nonlinear))}), so how strongly each loop pushes changes as the model runs.`, 1);

  let behaviour = null;
  if (result) {
    behaviour = behaviourOf(model, result, new Set(substantive.flatMap(g => g.ids)));
    if (behaviour?.dominancePhases >= 2) {
      loopReason(`In this run, control passes between loops ${behaviour.dominancePhases - 1} time${behaviour.dominancePhases === 2 ? '' : 's'}${behaviour.typeSwitch ? ', between reinforcing and balancing loops' : ''}. Explaining that is what system dynamics is for.`, 2);
    } else if (behaviour?.dominancePhases === 1) {
      reasons.push({ favours: 'neutral', text: 'In this run one loop drives the behaviour from start to finish.' });
    }
    if (behaviour?.turningStocks.length) {
      loopReason(`Stocks on a loop change direction during the run (${listNames(behaviour.turningStocks)}).`, 1);
    }
  }

  const verdict = substantive.length === 0 ? 'excel' : score >= 5 ? 'loop' : score >= 2 ? 'either' : 'excel';

  const suggestions = [];
  if (verdict !== 'loop' && drivers.length) {
    suggestions.push(`These follow a set path over time instead of responding to the model: ${listNames(drivers, 6)}. If any of them really reacts to what happens in the model (for example demand to price), linking it in adds the feedback that makes system dynamics worth using.`);
  }
  if (verdict !== 'loop' && substantive.length && !delayed.length) {
    suggestions.push('No loop has a delay in it. Real responses usually lag (perceiving a change, deciding, building): a SMOOTH or DELAY on the slow link is often what makes the behaviour realistic.');
  }
  if (verdict === 'excel' && !drivers.length && groups.length === 0) {
    suggestions.push('If the question is really about feedback, ask what responds to the stocks: what changes because they have grown or shrunk, and what does that change in turn?');
  }

  const summary = verdict === 'loop'
    ? 'Its behaviour comes from feedback between its parts, which a spreadsheet hides and Loop shows (diagram, loop dominance).'
    : verdict === 'either'
      ? 'There is real feedback, but much of the model is a calculation from inputs. A spreadsheet could do it; Loop helps mainly where the loops are.'
      : 'Its results are mostly worked out from inputs and running totals, which a spreadsheet does well.';

  return {
    verdict, headline: HEADLINES[verdict], score, fromRun: !!result, summary, reasons, suggestions,
    structure: {
      calculated, inFeedback: inFeedback.size, substantiveShare: share,
      groups: groups.map(({ ids, ...g }) => g), timeDrivers: drivers,
    },
    behaviour,
  };
}
