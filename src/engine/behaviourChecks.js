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
//   - oscillationArtifacts  does an oscillation in this run survive halving DT?
//                        An oscillation whose period or swing changes when the
//                        step is halved is an artefact of the step size;
//                        a genuine wave (a stock tracking a published series,
//                        say) is the same at both steps. This replaced an
//                        "is the period under N × DT?" heuristic that
//                        mislabelled data-driven waves as ringing.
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
import { NEGLIGIBLE_RELATIVE_SWING } from './negligibleSwing.js';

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
 * The direction changes in a series, as the times (sample indices) and values
 * of the running extrema. Reversals are confirmed only after moving away from
 * the extremum, so round-off on a plateau is not mistaken for a turn.
 */
function turningExtremes(values) {
  if (!Array.isArray(values) || values.length < 2) return [];
  const turns = [];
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
      // Keep the extremum's time: confirmation can take several small steps.
      turns.push({ index: extremeIndex, value: extreme });
      direction = -direction;
    } else if (direction * diff <= 0) {
      continue;
    }
    extreme = value;
    extremeIndex = i;
  }
  return turns;
}

/**
 * How a series oscillates: its period (in time units) and mean peak-to-trough
 * swing, or null when it does not oscillate enough to say. `stepTime` is the
 * time between the samples being read, so a period is expressed in the model's
 * own time unit rather than in saved samples.
 */
export function oscillationProfile(values, stepTime, { minTurningPoints = 6 } = {}) {
  if (!(stepTime > 0)) return null;
  const turns = turningExtremes(values);
  if (turns.length < minTurningPoints) return null;
  let gapSum = 0;
  let amplitudeSum = 0;
  for (let i = 1; i < turns.length; i++) {
    gapSum += turns[i].index - turns[i - 1].index;
    amplitudeSum += Math.abs(turns[i].value - turns[i - 1].value);
  }
  const gaps = turns.length - 1;
  if (gaps <= 0) return null;
  return {
    turningPoints: turns.length,
    // A full period spans two direction changes.
    periodTime: 2 * (gapSum / gaps) * stepTime,
    amplitude: amplitudeSum / gaps,
  };
}

// A change smaller than this is the same oscillation: the period and swing of
// a genuine wave are properties of the system and barely move when DT halves,
// whereas an integration artefact typically changes by a large fraction.
export const OSCILLATION_CHANGE_TOLERANCE = 0.25;

function relativeChange(a, b) {
  const scale = Math.max(Math.abs(a), Math.abs(b));
  return scale > 0 ? Math.abs(a - b) / scale : 0;
}

/**
 * Whether an oscillation changed materially between two runs. `base` and
 * `halved` are oscillationProfile() results (either may be null). Null means
 * the oscillation survived halving — a genuine wave, not ringing.
 */
export function oscillationChange(base, halved, { tolerance = OSCILLATION_CHANGE_TOLERANCE } = {}) {
  if (!base) return null;
  if (!halved) return { reason: 'disappears', periodChange: null, amplitudeChange: null };
  const periodChange = relativeChange(base.periodTime, halved.periodTime);
  const amplitudeChange = relativeChange(base.amplitude, halved.amplitude);
  if (periodChange > tolerance) return { reason: 'period', periodChange, amplitudeChange };
  if (amplitudeChange > tolerance) return { reason: 'amplitude', periodChange, amplitudeChange };
  return null;
}

// A swing smaller than this fraction of the variable's scale is floating-point
// noise, not dynamics (a millionth: accumulated rounding on a long run is
// orders of magnitude smaller). The scale never drops below 1, so a series that is zero
// by design (prepay balances that are always paid off, say) and only jitters
// at 1e-10 is not reported as ringing.
const NEGLIGIBLE_SWING = NEGLIGIBLE_RELATIVE_SWING;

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
 * Whether a variable's value is set by a switch: its own equation, or the
 * equation of a flow that feeds or drains it, uses IF_THEN_ELSE. A switch
 * flipping on and off at the step size is chatter the modeller can remove
 * with a deadband or a smoother; a smaller DT changes its frequency rather
 * than removing it.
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

// The time between two saved samples, in the model's time unit.
function axisStep(axis) {
  if (!Array.isArray(axis) || axis.length < 2) return null;
  const step = (axis[axis.length - 1] - axis[0]) / (axis.length - 1);
  return step > 0 ? step : null;
}

/**
 * Series that oscillate in the base run and whose oscillation changes
 * materially when DT is halved. A data-driven wave (a stock held to a
 * published series, a business cycle) is stable under halving and is not
 * reported; an oscillation that only exists at this step size is.
 *
 * The halved run is read at the base run's own saved times (sharedTimes), so
 * the two profiles describe the same sampling. Without a second run there is
 * no measurement to make, and nothing is claimed.
 */
export function oscillationArtifacts(model, base, halved) {
  if (!base?.timeSeries || !halved?.timeSeries) return [];
  const baseAxis = base.timeAxis || [];
  const halfAxis = halved.timeAxis || [];
  const stepTime = axisStep(baseAxis);
  if (!(stepTime > 0)) return [];
  const at = sharedTimes(baseAxis, halfAxis);
  if (!at) return [];

  const entries = [];
  const scaleById = new Map();
  eachSeries(model, base, entry => {
    entries.push(entry);
    scaleById.set(entry.id, Math.max(scaleById.get(entry.id) || 0, maxAbs(entry.values)));
  });

  const out = [];
  for (const entry of entries) {
    const scale = Math.max(1, scaleById.get(entry.id) || 0);
    if (swing(entry.values) <= NEGLIGIBLE_SWING * scale) continue;
    const baseProfile = oscillationProfile(entry.values, stepTime);
    if (!baseProfile) continue;

    const halfSeries = halved.timeSeries[entry.id];
    if (!Array.isArray(halfSeries) || halfSeries.length !== halfAxis.length) continue;
    const halfValues = at.map(i => {
      const row = halfSeries[i];
      return entry.element !== null ? Number(row?.[entry.element]) : Number(row);
    });
    // Fewer turns are enough at half the step: an oscillation that has
    // genuinely gone is a null profile, and one that merely has fewer samples
    // can still be measured.
    const halfProfile = oscillationProfile(halfValues, stepTime, { minTurningPoints: 4 });
    const change = oscillationChange(baseProfile, halfProfile);
    if (!change) continue;
    out.push({
      variableId: entry.id, name: entry.name, element: entry.element,
      switchDriven: drivenBySwitch(model, entry.id),
      ...change, base: baseProfile, halved: halfProfile,
    });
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
