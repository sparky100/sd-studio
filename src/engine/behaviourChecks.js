// Behaviour checks on a completed run — the evidence behind the assessor's
// "Robust" verdict. Pure: runs nothing, reads only the series the engine
// recorded, and never mutates the result.
//
// Three questions, all about the numbers rather than the model's structure:
//
//   - nonFiniteSeries    did the run produce NaN or Infinity anywhere?
//   - clampWarnings      did a stock have to be held at zero (the engine's own
//                        non-negative clamp)? A clamped plateau is not an
//                        equilibrium, and the model may be over-draining.
//   - fastOscillation    is the run oscillating at a period close to the step
//                        size? That is usually the integrator ringing, not the
//                        system — the difference between "this model
//                        oscillates" and "this step size does".
//   - dtConvergence      does the answer move materially when the step is
//                        halved? Nothing else in the app can tell a modeller
//                        that a result is an artefact of DT.
//
// Every check is advisory and states what it looked at, so a panel can say
// "not checked" rather than "fine" when it had nothing to go on.

const MAX_LISTED = 5;

function variableIndex(model) {
  const byId = new Map();
  for (const list of [model?.stocks, model?.flows, model?.auxiliaries, model?.constants]) {
    for (const v of list || []) if (v && v.id) byId.set(v.id, v);
  }
  return byId;
}

// One entry per recorded series, splitting a subscripted series per element —
// the same shape anomalyAnalysis.js and the results digest read.
function eachSeries(model, result, visit) {
  const byId = variableIndex(model);
  const series = result?.timeSeries || {};
  for (const [id, raw] of Object.entries(series)) {
    if (!Array.isArray(raw) || raw.length === 0) continue;
    const name = byId.get(id)?.name || id;
    const first = raw[0];
    if (first && typeof first === 'object') {
      for (const element of Object.keys(first)) {
        visit({ id, name, element, values: raw.map(row => Number(row?.[element])) });
      }
    } else {
      visit({ id, name, element: null, values: raw.map(Number) });
    }
  }
}

/** Variables whose recorded series contains NaN or ±Infinity. */
export function nonFiniteSeries(model, result) {
  const found = [];
  eachSeries(model, result, ({ id, name, element, values }) => {
    let count = 0;
    let firstIndex = -1;
    values.forEach((v, i) => {
      if (!Number.isFinite(v)) {
        count++;
        if (firstIndex < 0) firstIndex = i;
      }
    });
    if (count > 0) found.push({ variableId: id, name, element, count, firstIndex });
  });
  return found.slice(0, MAX_LISTED);
}

/** The engine's own non-negative clamp notices, if the run produced any. */
export function clampWarnings(result) {
  return (result?.warnings || []).filter(w => /negative|clamp/i.test(String(w)));
}

// The engine writes three different notices that clampWarnings catches, and
// they mean different things: a one-way flow whose formula went negative, a
// stock whose outflows were cut to what it held, and a non-negative stock
// pushed back up to zero. Each is named for what it is.
const CLAMP_KINDS = [
  { kind: 'flow', pattern: /^Flow '(.+)' computed a negative rate/ },
  { kind: 'outflow', pattern: /^Stock '(.+)': outflows were limited/ },
  { kind: 'stock', pattern: /^Stock '(.+)' clamped at zero/ },
];

/** clampWarnings sorted by kind: { flow: [names], outflow: [names], stock: [names], other: [text] }. */
export function clampKinds(result) {
  const out = { flow: [], outflow: [], stock: [], other: [] };
  for (const w of clampWarnings(result)) {
    const text = String(w);
    const hit = CLAMP_KINDS.find(k => k.pattern.test(text));
    if (hit) {
      const name = text.match(hit.pattern)[1];
      if (!out[hit.kind].includes(name)) out[hit.kind].push(name);
    } else {
      out.other.push(text);
    }
  }
  return out;
}

/**
 * A run whose direction reverses every few steps is ringing, not evolving.
 * `axis` is the recorded time axis, so the period is compared with DT in time
 * units rather than in saved steps (SAVEPER may differ from DT).
 *
 * Conservative on purpose: a real oscillation (predator-prey, a business
 * cycle) has a period of many DT, so only a period under ~8 DT is reported.
 */
export function fastOscillation(values, axis, dt, { minTurningPoints = 6, maxPeriodInDt = 8 } = {}) {
  if (!Array.isArray(values) || values.length < minTurningPoints + 1) return null;
  if (!(dt > 0) || !Array.isArray(axis) || axis.length < 2) return null;

  const turning = [];
  let direction = 0;
  let extreme = values[0];
  let extremeIndex = 0;
  for (let i = 1; i < values.length; i++) {
    const value = values[i];
    if (!Number.isFinite(value)) continue;
    if (!Number.isFinite(extreme)) {
      extreme = value;
      extremeIndex = i;
      continue;
    }
    const diff = value - extreme;
    const tolerance = 64 * Number.EPSILON * Math.max(1, Math.abs(extreme), Math.abs(value));
    // Establish direction from accumulated movement, not one sample's delta.
    if (direction === 0) {
      if (Math.abs(diff) <= tolerance) continue;
      direction = Math.sign(diff);
    } else if (direction * diff < -tolerance) {
      // Confirm a reversal only after moving away from the running extremum.
      // Counting every nonzero delta mistakes round-off on plateaus for ringing.
      // Keep the extremum's time: confirmation can take several small steps.
      turning.push(extremeIndex);
      direction = -direction;
    } else if (direction * diff <= 0) {
      continue;
    }
    extreme = value;
    extremeIndex = i;
  }
  if (turning.length < minTurningPoints) return null;

  const gaps = [];
  for (let i = 1; i < turning.length; i++) gaps.push(turning[i] - turning[i - 1]);
  const meanGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const stepTime = (axis[axis.length - 1] - axis[0]) / (axis.length - 1);
  // A full period spans two direction changes.
  const periodTime = 2 * meanGap * stepTime;
  if (!(periodTime > 0) || periodTime > maxPeriodInDt * dt) return null;
  return { periodTime, inDt: periodTime / dt, turningPoints: turning.length };
}

// A swing smaller than this fraction of the variable's scale is floating-point
// noise, not dynamics (a millionth: accumulated rounding on a long run is
// orders of magnitude smaller). The scale never drops below 1, so a series that is zero
// by design (prepay balances that are always paid off, say) and only jitters
// at 1e-10 is not reported as ringing.
const NEGLIGIBLE_SWING = 1e-6;

function maxAbs(values) {
  let m = 0;
  for (const v of values) if (Number.isFinite(v) && Math.abs(v) > m) m = Math.abs(v);
  return m;
}

function swing(values) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return hi >= lo ? hi - lo : 0;
}

/**
 * Every series in the run that rings at a period close to the step size.
 * A series whose swing is negligible against its variable's scale (the
 * largest magnitude across all its elements, and never less than 1) is
 * skipped: reversing direction at 1e-10 is rounding, not the integrator.
 */
/**
 * Whether a variable's value is set by a switch: its own equation, or the
 * equation of a flow that feeds or drains it, uses IF_THEN_ELSE. A switch
 * flipping on and off at the step size is chatter the modeller can remove
 * with a deadband or a smoother; a smaller DT does not remove it.
 */
export function drivenBySwitch(model, variableId) {
  const byId = variableIndex(model);
  const own = byId.get(variableId);
  if (!own) return false;
  const usesSwitch = v => /IF_THEN_ELSE/i.test(String(v?.equation || ''));
  if (usesSwitch(own)) return true;
  return (model?.flows || []).some(f => usesSwitch(f)
    && (f.destStockId === variableId || f.sourceStockId === variableId));
}

export function oscillationArtifacts(model, result, dt) {
  const entries = [];
  const scaleById = new Map();
  eachSeries(model, result, entry => {
    entries.push(entry);
    scaleById.set(entry.id, Math.max(scaleById.get(entry.id) || 0, maxAbs(entry.values)));
  });

  const out = [];
  const axis = result?.timeAxis || [];
  for (const entry of entries) {
    const scale = Math.max(1, scaleById.get(entry.id) || 0);
    if (swing(entry.values) <= NEGLIGIBLE_SWING * scale) continue;
    const found = fastOscillation(entry.values, axis, dt);
    if (found) {
      out.push({
        variableId: entry.id, name: entry.name, element: entry.element,
        switchDriven: drivenBySwitch(model, entry.id), ...found,
      });
    }
  }
  return out.slice(0, MAX_LISTED);
}

/**
 * Compares a run with the same model at half the step, at the base run's saved
 * times (the halved run saves at every one of them, and at more when SAVEPER
 * is unset). If some base time has no counterpart, the comparison
 * declines rather than guessing (a claim about convergence with unmatched
 * axes would be worse than none).
 *
 * The relative difference is measured against each series' own scale, so a
 * variable in millions is not penalised for a difference that would be large
 * for a fraction.
 */
export function dtConvergence(base, halved, { tolerance = 0.05, ids = null } = {}) {
  if (!base?.timeSeries || !halved?.timeSeries) {
    return { compared: false, reason: 'no-run' };
  }
  const baseAxis = base.timeAxis || [];
  const halfAxis = halved.timeAxis || [];
  const at = sharedTimes(baseAxis, halfAxis);
  if (!at) return { compared: false, reason: 'axes-differ' };

  const differences = [];
  for (const [id, a] of Object.entries(base.timeSeries)) {
    // `ids` limits the comparison to the stocks: a switch's on/off flow can
    // move at any step size while the stocks it drives settle.
    if (ids && !ids.includes(id)) continue;
    const full = halved.timeSeries[id];
    const b = Array.isArray(full) && full.length === halfAxis.length ? at.map(i => full[i]) : null;
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) continue;
    const first = a[0];
    if (first && typeof first === 'object') {
      for (const element of Object.keys(first)) {
        const diffs = relativeDifference(
          a.map(row => Number(row?.[element])),
          b.map(row => Number(row?.[element])),
        );
        if (diffs) differences.push({ variableId: id, element, ...diffs });
      }
    } else {
      const diffs = relativeDifference(a.map(Number), b.map(Number));
      if (diffs) differences.push({ variableId: id, element: null, ...diffs });
    }
  }
  if (differences.length === 0) return { compared: false, reason: 'nothing-comparable' };

  differences.sort((x, y) => y.relative - x.relative);
  return {
    compared: true,
    tolerance,
    worst: differences[0],
    over: differences.filter(d => d.relative > tolerance).slice(0, MAX_LISTED),
    series: differences.length,
  };
}

// Where each of the base run's saved times sits in the halved run. With no
// SAVEPER both runs save every step, so the halved run has twice the points;
// every base time is still one of its times, and the comparison reads those.
// Returns null when some base time has no counterpart.
function sharedTimes(baseAxis, halfAxis) {
  if (baseAxis.length === 0 || halfAxis.length < baseAxis.length) return null;
  const span = Math.abs(baseAxis[baseAxis.length - 1] - baseAxis[0]) || 1;
  const eps = 1e-9 * Math.max(1, span);
  const out = [];
  let j = 0;
  for (const t of baseAxis) {
    while (j < halfAxis.length && halfAxis[j] < t - eps) j++;
    if (j >= halfAxis.length || Math.abs(halfAxis[j] - t) > eps) return null;
    out.push(j);
  }
  return out;
}

function relativeDifference(a, b) {
  let scale = 0;
  let maxDiff = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    scale = Math.max(scale, Math.abs(x), Math.abs(y));
    maxDiff = Math.max(maxDiff, Math.abs(x - y));
  }
  if (scale === 0) return { relative: 0, maxDiff: 0, scale: 0 };
  return { relative: maxDiff / scale, maxDiff, scale };
}
