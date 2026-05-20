// Euler and RK4 integration loops.
// Evaluates auxiliaries in topological dependency order, then flows, then stocks.
// Returns a complete ResultObject.

import { evaluateEquation, getReferencedVariables, parseEquation, getDelayTimeConstants } from './equations.js';
import { createDelay } from './delays.js';

// ── Topological sort of auxiliaries ──────────────────────────────────────────
export function topologicalSort(auxiliaries, flows, constants) {
  // Build name→id map for all non-stock variables
  const nameToId = {};
  for (const a of auxiliaries) nameToId[a.name] = a.id;
  for (const c of constants) nameToId[c.name] = c.id;
  for (const f of flows) nameToId[f.name] = f.id;

  // Build dependency graph for auxiliaries only
  const deps = {}; // auxId → Set of auxIds it depends on
  const auxIds = new Set(auxiliaries.map(a => a.id));

  for (const aux of auxiliaries) {
    deps[aux.id] = new Set();
    if (!aux.equation) continue;
    const result = parseEquation(aux.equation, new Set(Object.keys(nameToId)));
    if (!result.ok) continue;
    const refs = getReferencedVariables(result.ast);
    for (const ref of refs) {
      if (ref === 'TIME') continue;
      const refId = nameToId[ref];
      if (refId && auxIds.has(refId) && refId !== aux.id) {
        deps[aux.id].add(refId);
      }
    }
  }

  // Kahn's algorithm
  const sorted = [];
  const inDegree = {};
  for (const id of auxIds) inDegree[id] = 0;
  for (const [, depSet] of Object.entries(deps)) {
    for (const dep of depSet) {
      inDegree[dep] = (inDegree[dep] ?? 0); // dep is a prereq, not counted here
    }
  }
  // Count how many others depend on each node
  const reverseCount = {};
  for (const id of auxIds) reverseCount[id] = 0;
  for (const [id, depSet] of Object.entries(deps)) {
    for (const dep of depSet) reverseCount[dep] = (reverseCount[dep] ?? 0) + 1;
  }

  // Simple Kahn's: inDegree = number of deps this node has
  const degree = {};
  for (const id of auxIds) degree[id] = deps[id].size;

  const queue = [];
  for (const id of auxIds) { if (degree[id] === 0) queue.push(id); }

  while (queue.length > 0) {
    const id = queue.shift();
    sorted.push(id);
    // Find all nodes that depended on this id
    for (const [otherId, depSet] of Object.entries(deps)) {
      if (depSet.has(id)) {
        degree[otherId]--;
        if (degree[otherId] === 0) queue.push(otherId);
      }
    }
  }

  if (sorted.length !== auxIds.size) {
    // Cycle detected — find the members
    const remaining = [...auxIds].filter(id => !sorted.includes(id));
    const names = remaining.map(id => auxiliaries.find(a => a.id === id)?.name ?? id);
    throw new Error(`Circular dependency detected among auxiliaries: ${names.join(', ')}`);
  }

  return sorted; // ordered list of auxiliary IDs
}

// ── Main integration entry point ──────────────────────────────────────────────
export function runModel(model, config) {
  const {
    stopTime = 100,
    dt = 0.25,
    integrationMethod = 'rk4',
    warmupPeriod = 0,
    seed = 42,
    stochasticTerms = false,
    outputVariables = [],
  } = config;

  const {
    stocks = [],
    flows = [],
    auxiliaries = [],
    constants = [],
    tableFunctions = [],
  } = model;

  // ── Build name→value map for constants ──────────────────────────────────────
  const constValues = {};
  for (const c of constants) constValues[c.name] = Number(c.value ?? 0);

  // ── Build all variable name sets ─────────────────────────────────────────────
  const allVarNames = new Set([
    ...stocks.map(s => s.name),
    ...flows.map(f => f.name),
    ...auxiliaries.map(a => a.name),
    ...constants.map(c => c.name),
    ...tableFunctions.map(t => t.name),
    'TIME',
  ]);

  // ── Parse all equations once ─────────────────────────────────────────────────
  function parseOrThrow(eq, varName) {
    const r = parseEquation(eq || '0', allVarNames);
    if (!r.ok) throw new Error(`${varName}: equation parse error — ${r.error}`);
    return r.ast;
  }

  const stockASTs = {};
  for (const s of stocks) {
    stockASTs[s.id] = { initial: parseOrThrow(s.initialEquation || '0', s.name) };
  }
  const flowASTs = {};
  for (const f of flows) {
    flowASTs[f.id] = parseOrThrow(f.equation || '0', f.name);
  }
  const auxASTs = {};
  for (const a of auxiliaries) {
    auxASTs[a.id] = parseOrThrow(a.equation || '0', a.name);
  }

  // Table function lookup
  const tableMap = {};
  for (const tf of tableFunctions) tableMap[tf.id] = tf;

  // ── Topological sort of auxiliaries ─────────────────────────────────────────
  let auxOrder = [];
  try {
    auxOrder = topologicalSort(auxiliaries, flows, constants);
  } catch (e) {
    throw e; // cycle detected — propagate
  }
  const auxById = {};
  for (const a of auxiliaries) auxById[a.id] = a;

  // ── PRNG ─────────────────────────────────────────────────────────────────────
  let rng = null;
  if (stochasticTerms) {
    const { createPrng } = await_import_distributions();
    rng = createPrng(seed);
  }

  // ── Delays registry ───────────────────────────────────────────────────────────
  // Delays are discovered at runtime — we manage them per flow/auxiliary
  // using a simple registry keyed by (variableId, callIndex)
  const delayStates = {}; // key → delay state

  function getOrCreateDelay(key, fnName, currentInput, T) {
    if (!delayStates[key]) {
      // Initialize at 0 so step-response dynamics are visible from t=0.
      // Models wanting pre-equilibrated delays should use a warmup period.
      delayStates[key] = createDelay(fnName, 0, T, dt);
    }
    delayStates[key].setInput(currentInput);
    return delayStates[key].output();
  }

  // ── Initial stock values ──────────────────────────────────────────────────────
  const stockValues = {};
  const initialScope = { TIME: 0, ...constValues };
  for (const s of stocks) {
    const v = evaluateEquation(stockASTs[s.id].initial, initialScope, null);
    stockValues[s.id] = typeof v === 'number' ? v : 0;
  }

  // ── Determine which variables to output ──────────────────────────────────────
  const outputSet = new Set(outputVariables.length > 0 ? outputVariables : stocks.map(s => s.id));
  const idToName = {};
  for (const s of stocks) idToName[s.id] = s.name;
  for (const f of flows) idToName[f.id] = f.name;
  for (const a of auxiliaries) idToName[a.id] = a.name;
  for (const c of constants) idToName[c.id] = c.name;

  // ── Output accumulator ────────────────────────────────────────────────────────
  const timeSeries = {};
  for (const id of outputSet) timeSeries[id] = [];
  const timeAxis = [];
  const warnings = [];

  // ── Helper: build scope from current state ────────────────────────────────────
  function buildScope(stockVals, t) {
    const scope = { TIME: t, ...constValues };
    for (const s of stocks) scope[s.name] = stockVals[s.id] ?? 0;
    return scope;
  }

  // ── Helper: evaluate auxiliaries and flows, return all values ─────────────────
  function evaluateAuxsAndFlows(stockVals, t, delayKeys) {
    const scope = buildScope(stockVals, t);
    let delayIdx = 0;

    // Evaluate auxiliaries in topological order
    for (const auxId of auxOrder) {
      const aux = auxById[auxId];
      if (!aux) continue;
      const result = evaluateEquation(auxASTs[auxId], scope, rng);
      if (result && typeof result === 'object' && result.__delayRef) {
        const key = `aux_${auxId}_${delayIdx++}`;
        scope[aux.name] = getOrCreateDelay(key, result.fnName, result.args[0] ?? 0, result.args[1] ?? 1);
      } else {
        scope[aux.name] = typeof result === 'number' ? result : 0;
      }
    }

    // Table functions
    for (const tf of tableFunctions) {
      const inputVarId = tf.inputVariableId;
      const inputVar = [...stocks, ...auxiliaries, ...constants, ...flows].find(v => v.id === inputVarId);
      if (inputVar) {
        const inputVal = scope[inputVar.name] ?? 0;
        scope[tf.name] = interpolateTable(tf, inputVal);
      }
    }

    // Evaluate flows
    const flowValues = {};
    for (const f of flows) {
      const result = evaluateEquation(flowASTs[f.id], scope, rng);
      if (result && typeof result === 'object' && result.__delayRef) {
        const key = `flow_${f.id}_${delayIdx++}`;
        flowValues[f.id] = getOrCreateDelay(key, result.fnName, result.args[0] ?? 0, result.args[1] ?? 1);
      } else {
        flowValues[f.id] = typeof result === 'number' ? result : 0;
      }
      scope[f.name] = flowValues[f.id];
    }

    return { scope, flowValues };
  }

  // ── Helper: compute net rate for each stock ───────────────────────────────────
  function computeNetRates(flowValues) {
    const rates = {};
    for (const s of stocks) rates[s.id] = 0;
    for (const f of flows) {
      const fv = flowValues[f.id] ?? 0;
      if (f.destStockId && rates[f.destStockId] !== undefined) rates[f.destStockId] += fv;
      if (f.sourceStockId && rates[f.sourceStockId] !== undefined) rates[f.sourceStockId] -= fv;
    }
    return rates;
  }

  // ── Helper: apply nonNegative clamp ──────────────────────────────────────────
  function applyClamps(vals) {
    for (const s of stocks) {
      if (s.nonNegative && vals[s.id] < 0) {
        vals[s.id] = 0;
        if (!warnings.includes(`Stock '${s.name}' clamped at zero`)) {
          warnings.push(`Stock '${s.name}' clamped at zero (nonNegative)`);
        }
      }
    }
  }

  // ── Helper: collect output snapshot ──────────────────────────────────────────
  function collectSnapshot(stockVals, flowVals, auxScope, t) {
    if (t < warmupPeriod - dt * 0.001) return;
    timeAxis.push(t);
    for (const id of outputSet) {
      const s = stocks.find(x => x.id === id);
      if (s) { timeSeries[id].push(stockVals[s.id] ?? 0); continue; }
      const f = flows.find(x => x.id === id);
      if (f) { timeSeries[id].push(flowVals[f.id] ?? 0); continue; }
      const a = auxiliaries.find(x => x.id === id);
      if (a) { timeSeries[id].push(auxScope[a.name] ?? 0); continue; }
      timeSeries[id].push(0);
    }
  }

  // ── Integration loop ──────────────────────────────────────────────────────────
  const startTime = Date.now();
  const nSteps = Math.round(stopTime / dt);
  let t = 0;

  if (integrationMethod === 'rk4') {
    for (let step = 0; step <= nSteps; step++) {
      const { scope: sc, flowValues: fv } = evaluateAuxsAndFlows(stockValues, t, {});
      collectSnapshot(stockValues, fv, sc, t);

      if (step === nSteps) break;

      // RK4 on stocks
      const k = [null, null, null, null]; // k1..k4 per stock

      // k1
      const { flowValues: fv1 } = evaluateAuxsAndFlows(stockValues, t, {});
      const r1 = computeNetRates(fv1);

      // k2
      const sv2 = {};
      for (const s of stocks) sv2[s.id] = stockValues[s.id] + (dt / 2) * r1[s.id];
      const { flowValues: fv2 } = evaluateAuxsAndFlows(sv2, t + dt / 2, {});
      const r2 = computeNetRates(fv2);

      // k3
      const sv3 = {};
      for (const s of stocks) sv3[s.id] = stockValues[s.id] + (dt / 2) * r2[s.id];
      const { flowValues: fv3 } = evaluateAuxsAndFlows(sv3, t + dt / 2, {});
      const r3 = computeNetRates(fv3);

      // k4
      const sv4 = {};
      for (const s of stocks) sv4[s.id] = stockValues[s.id] + dt * r3[s.id];
      const { flowValues: fv4 } = evaluateAuxsAndFlows(sv4, t + dt, {});
      const r4 = computeNetRates(fv4);

      // Update stocks
      for (const s of stocks) {
        stockValues[s.id] += (dt / 6) * (r1[s.id] + 2 * r2[s.id] + 2 * r3[s.id] + r4[s.id]);
      }
      applyClamps(stockValues);

      // Advance delay states (Euler for delays — see ADR-002)
      for (const ds of Object.values(delayStates)) ds.step(dt);

      t = Math.round((t + dt) * 1e10) / 1e10; // avoid float drift
    }
  } else {
    // Euler
    for (let step = 0; step <= nSteps; step++) {
      const { scope: sc, flowValues: fv } = evaluateAuxsAndFlows(stockValues, t, {});
      collectSnapshot(stockValues, fv, sc, t);

      if (step === nSteps) break;

      const rates = computeNetRates(fv);
      for (const s of stocks) stockValues[s.id] += dt * rates[s.id];
      applyClamps(stockValues);

      for (const ds of Object.values(delayStates)) ds.step(dt);

      t = Math.round((t + dt) * 1e10) / 1e10;
    }
  }

  const wallClockMs = Date.now() - startTime;

  // ── Final state ───────────────────────────────────────────────────────────────
  const finalState = {};
  for (const s of stocks) finalState[s.id] = stockValues[s.id];

  return {
    timeSeries,
    timeAxis,
    finalState,
    meta: {
      stopTime, dt, integrationMethod, seed,
      warmupPeriod, stepsTotal: nSteps,
      stepsRecorded: timeAxis.length,
      wallClockMs,
    },
    warnings,
  };
}

// ── Table function interpolation ──────────────────────────────────────────────
function interpolateTable(tf, inputVal) {
  const xy = tf.xyData;
  if (!xy || xy.length === 0) return 0;
  if (inputVal <= xy[0].x) return xy[0].y;
  if (inputVal >= xy[xy.length - 1].x) return xy[xy.length - 1].y;

  for (let i = 0; i < xy.length - 1; i++) {
    if (inputVal >= xy[i].x && inputVal <= xy[i + 1].x) {
      if (tf.interpolation === 'discrete') return xy[i].y;
      const t = (inputVal - xy[i].x) / (xy[i + 1].x - xy[i].x);
      return xy[i].y + t * (xy[i + 1].y - xy[i].y);
    }
  }
  return xy[xy.length - 1].y;
}

// ── Lazy distributions import (avoid circular) ────────────────────────────────
let _distModule = null;
function await_import_distributions() {
  if (!_distModule) {
    // Inline mulberry32 to avoid potential circular dependency
    _distModule = {
      createPrng: (seed) => {
        let s = seed | 0;
        return () => {
          s = (s + 0x6D2B79F5) | 0;
          let t = Math.imul(s ^ (s >>> 15), 1 | s);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      },
    };
  }
  return _distModule;
}
