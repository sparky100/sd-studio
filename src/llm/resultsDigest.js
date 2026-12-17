// What the AI analysis prompts are told about a run. The old summary was
// min/max/mean/final to 2 decimals per variable id — no timing, no units,
// spurious precision ("peaks at 2,931.75"), and the mean of a yes/no
// indicator ("averages 0.01") — so the model could only restate numbers,
// not describe phases. This digest gives, per variable: start, peak/trough
// with WHEN, end, and how the run ends (settled, still rising, oscillating),
// with numbers rounded the way a person would quote them. Pure.

import { isNegligibleSwing } from '../engine/negligibleSwing.js';
import { outputsOf as ticked, hasAuthoredSections } from '../engine/outputGroups.js';

// The outputs the modeller chose. A model that never kept an output list has
// not chosen any, so the digest says nothing about outputs for it.
const outputsOf = model => (Array.isArray(model?.experimentDefaults?.outputVariables) || hasAuthoredSections(model)
  ? ticked(model)
  : []);

// 3 significant figures, thousands separators, no trailing zeros:
// 2931.75 → "2,930", 87.95 → "88", 9.5 → "9.5", 0.0123 → "0.012".
export function formatNumber(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return String(v);
  if (v === 0) return '0';
  const abs = Math.abs(v);
  const sig = abs < 1 ? 2 : 3;
  const rounded = Number(v.toPrecision(sig));
  if (Math.abs(rounded) >= 1000) return Math.round(rounded).toLocaleString('en-US');
  return String(rounded);
}

const UNIT_SINGULAR = { days: 'day', weeks: 'week', months: 'month', quarters: 'quarter', years: 'year', hours: 'hour', minutes: 'minute' };

// "week 65" for a model in weeks, "t=65" when the time unit isn't set.
export function timeLabel(t, timeUnit) {
  const n = Number.isInteger(t) ? String(t) : String(Number(t.toFixed(2)));
  const unit = UNIT_SINGULAR[timeUnit] || (timeUnit && timeUnit !== 'unitless' ? timeUnit.replace(/s$/, '') : null);
  return unit ? `${unit} ${n}` : `t=${n}`;
}

function isIndicator(vals) {
  return vals.length > 1 && vals.every(v => v === 0 || v === 1) && vals.some(v => v === 1) && vals.some(v => v === 0);
}

// Peaks and troughs that matter (a reversal bigger than `tol`), in time
// order — a zigzag filter, so a second or third wave shows up, not only
// the global maximum. Returns [{ i, kind: 'peak' | 'trough' }].
function significantExtrema(vals, tol) {
  const out = [];
  let dir = 0; // +1 rising toward a peak, -1 falling toward a trough
  let ext = 0; // index of the current candidate extreme
  for (let i = 1; i < vals.length; i++) {
    const v = vals[i];
    if (dir >= 0 && v > vals[ext]) { ext = i; if (dir === 0 && v - vals[0] > tol) dir = 1; continue; }
    if (dir <= 0 && v < vals[ext]) { ext = i; if (dir === 0 && vals[0] - v > tol) dir = -1; continue; }
    if (dir === 1 && vals[ext] - v > tol) { out.push({ i: ext, kind: 'peak' }); dir = -1; ext = i; }
    else if (dir === -1 && v - vals[ext] > tol) { out.push({ i: ext, kind: 'trough' }); dir = 1; ext = i; }
    else if (dir === 0) ext = i;
  }
  return out;
}

const MAX_EXTREMA = 5;

function endingWords(vals, range) {
  if (range === 0) return null;
  const tail = vals.slice(Math.floor(vals.length * 0.9));
  if (tail.length < 2) return null;
  const change = tail.at(-1) - tail[0];
  if (Math.abs(change) < range * 0.02) return 'settled by the end';
  return change > 0 ? 'still rising at the end' : 'still falling at the end';
}

// One line for one numeric series.
export function describeSeries(label, vals, timeAxis, timeUnit) {
  const at = i => timeLabel(timeAxis?.[i] ?? i, timeUnit);
  const nums = vals.map(Number);
  if (isIndicator(nums)) {
    const on = nums.map((v, i) => (v === 1 ? i : -1)).filter(i => i >= 0);
    const pct = Math.round((on.length / nums.length) * 100);
    return `${label} (yes/no): true for ${pct < 1 ? '<1' : pct}% of the run, first at ${at(on[0])}, last at ${at(on.at(-1))}`;
  }
  let min = Infinity, max = -Infinity;
  for (const v of nums) { if (v < min) min = v; if (v > max) max = v; }
  const range = max - min;
  const first = nums[0], last = nums.at(-1);
  if (range === 0) return `${label}: constant at ${formatNumber(first)}`;
  if (isNegligibleSwing(min, max)) return `${label}: steady at ${formatNumber(last)} (varies by less than a millionth of its size, so treated as flat)`;
  const parts = [`starts ${formatNumber(first)}`];
  const extrema = significantExtrema(nums, range * 0.05);
  const shown = extrema.slice(0, MAX_EXTREMA);
  shown.forEach((e, k) => {
    const again = shown.slice(0, k).some(p => p.kind === e.kind) ? 'again ' : '';
    parts.push(`${e.kind === 'peak' ? 'peaks' : 'bottoms'} ${again}at ${formatNumber(nums[e.i])} in ${at(e.i)}`);
  });
  if (extrema.length > MAX_EXTREMA) parts.push(`then ${extrema.length - MAX_EXTREMA} more turns`);
  parts.push(`ends ${formatNumber(last)}`);
  const notes = [];
  if (extrema.length >= 4) notes.push(`oscillates, ${extrema.length} turning points`);
  const ending = endingWords(nums, range);
  if (ending) notes.push(ending);
  return `${label}: ${parts.join(', ')}${notes.length ? ` (${notes.join('; ')})` : ''}`;
}

function variableIndex(model) {
  const byId = new Map();
  for (const v of [...(model?.stocks || []), ...(model?.flows || []), ...(model?.auxiliaries || []), ...(model?.constants || [])]) {
    byId.set(v.id, v);
  }
  return byId;
}

const MAX_LINES = 150;

// Sub-models (and the older "sectors" they migrated from), as the Results
// page groups them: lines are listed under their sub-model's name, so the
// AI can say which part of a large model something happened in.
function subModelsOf(model) {
  return model?.subModels?.length ? model.subModels : (model?.sectors || []);
}
function subModelOf(v) {
  return v?.subModelId ?? v?.sectorId ?? null;
}

// The modeller's curated outputs (Run settings' groups), which come first and
// in section order. outputsOf is the one accessor (engine/outputGroups.js):
// reading experimentDefaults.outputVariables directly would miss a model whose
// curation lives in groups, and would put the lines in the wrong order.
const outputIndex = (model) => new Map(outputsOf(model).map((id, i) => [id, i]));

// entries: [{ v, line, output }] in priority order. Kept to `max` lines,
// then grouped: the modeller's output variables first, then under their
// sub-model's heading in the model's own sub-model order (ungrouped
// variables last). Returns the lines and how many were left out.
function groupBySubModel(entries, model, max) {
  const kept = entries.slice(0, max);
  const omitted = entries.length - kept.length;
  const subs = subModelsOf(model);
  const outputs = kept.filter(e => e.output);
  const rest = kept.filter(e => !e.output);
  const lines = [];
  if (outputs.length) {
    lines.push('Outputs the modeller chose:');
    for (const e of outputs) lines.push(`- ${e.line}`);
  }
  if (subs.length === 0) {
    for (const e of rest) lines.push(`- ${e.line}`);
    return { lines, omitted };
  }
  const known = new Set(subs.map(sm => sm.id));
  const groups = [...subs.map(sm => ({ id: sm.id, name: sm.name, items: [] })), { id: null, name: 'Not in a sub-model', items: [] }];
  const byId = new Map(groups.map(g => [g.id, g]));
  for (const e of rest) {
    const id = subModelOf(e.v);
    byId.get(known.has(id) ? id : null).items.push(e);
  }
  for (const g of groups) {
    if (g.items.length === 0) continue;
    lines.push(`${g.name}:`);
    for (const e of g.items) lines.push(`- ${e.line}`);
  }
  return { lines, omitted };
}

// Which variables matter most when a large model has more than MAX_LINES:
// stocks, the variables the modeller chose as outputs, sub-model headline
// variables and goal metrics come first; then flows; then auxiliaries.
function priorityOf(id, v, model, featured) {
  if (featured.has(id)) return 0;
  if ((model?.stocks || []).includes(v)) return 0;
  if ((model?.flows || []).includes(v)) return 1;
  return 2;
}
function featuredIds(model) {
  return new Set([
    ...outputsOf(model),
    ...subModelsOf(model).map(sm => sm.headlineVariableId).filter(Boolean),
    ...(model?.goals || []).map(g => g.variableId).filter(Boolean),
  ]);
}

// The digest text for a whole run.
export function digestResults(results, model = null) {
  if (!results?.timeSeries) return 'No results.';
  const byId = variableIndex(model);
  const featured = featuredIds(model);
  const outputOrder = outputIndex(model);
  const timeUnit = model?.experimentDefaults?.timeUnit;
  const label = (id, element) => {
    const v = byId.get(id);
    const name = v?.name || id;
    const units = v?.units ? ` (${v.units})` : '';
    return `${name}${element ? `[${element}]` : ''}${units}`;
  };
  const entries = [];
  for (const [id, vals] of Object.entries(results.timeSeries)) {
    if (!vals?.length) continue;
    const v = byId.get(id);
    const order = outputOrder.get(id);
    const output = order !== undefined;
    // Outputs keep their section order (group after group), so the digest
    // reads in the same order as the Results table and the PDF.
    const priority = output ? -1000 + order : priorityOf(id, v, model, featured);
    // A subscripted variable's entries are {element: value} objects —
    // described per element (CR-13: reducing them as numbers crashed).
    if (typeof vals[0] === 'object' && vals[0] !== null) {
      for (const element of Object.keys(vals[0])) {
        entries.push({ v, priority, output, line: describeSeries(label(id, element), vals.map(x => (x && typeof x === 'object' ? Number(x[element]) || 0 : 0)), results.timeAxis, timeUnit) });
      }
    } else {
      entries.push({ v, priority, output, line: describeSeries(label(id), vals, results.timeAxis, timeUnit) });
    }
  }
  // Outputs first, then stocks, flows, auxiliaries; stable within a priority.
  const ordered = entries.map((e, i) => [e, i]).sort((a, b) => a[0].priority - b[0].priority || a[1] - b[1]).map(([e]) => e);
  const { lines, omitted } = groupBySubModel(ordered, model, MAX_LINES);
  if (omitted > 0) lines.push(`…and ${omitted} more variables (flows and auxiliaries outside the model's outputs) not listed`);
  // A run that ended under the model's own stop rule is not a full-horizon
  // run, and every analysis prompt reads this digest — so the stop is stated
  // here, once, before any series. Without it an answer describes a series
  // that ends in 2027 as if it ran to the configured stop time.
  const stopped = results.meta?.stopped;
  const stopNote = stopped
    ? ` The run ended early at ${timeLabel(stopped.time, timeUnit)}: ${stopped.variable} reached ${Number.isFinite(stopped.value) ? formatNumber(stopped.value) : '—'} (stop rule ${stopped.operator} ${stopped.threshold}). Nothing after that point is simulated — do not describe or extrapolate beyond it.`
    : '';
  const axis = results.timeAxis?.length
    ? `Run from ${timeLabel(results.timeAxis[0], timeUnit)} to ${timeLabel(results.timeAxis.at(-1), timeUnit)}.${stopNote}\n`
    : stopNote ? `${stopNote.trim()}\n` : '';
  let text = axis + lines.join('\n');
  // result.warnings (e.g. "Stock 'X' clamped at zero (nonNegative)") — a
  // floor-clamped plateau is not an equilibrium, so it's flagged as such.
  if (results.warnings?.length) {
    text += `\nWarnings from this run — mention these explicitly if they affect your interpretation (e.g. a value plateauing at a clamp floor is not necessarily a stable equilibrium): ${results.warnings.join('; ')}`;
  }
  return text;
}

const MAX_EQUATIONS = 150;
const MAX_EQ_LEN = 160;

// The model's actual equations, so the analysis can explain WHY something
// happened (which variable drives which) instead of only restating values.
export function modelEquations(model) {
  const clip = s => (s && s.length > MAX_EQ_LEN ? `${s.slice(0, MAX_EQ_LEN)}…` : s);
  const byId = variableIndex(model);
  const nameOf = id => byId.get(id)?.name || id;
  const isOutput = new Set(outputsOf(model));
  const entries = [];
  for (const s of model?.stocks || []) {
    const ins = (model.flows || []).filter(f => f.destStockId === s.id).map(f => f.name);
    const outs = (model.flows || []).filter(f => f.sourceStockId === s.id).map(f => f.name);
    entries.push({ v: s, output: isOutput.has(s.id), line: `${s.name} (stock${s.units ? `, ${s.units}` : ''}): starts at ${clip(String(s.initialEquation ?? s.initialValue ?? '?'))}; in: ${ins.join(', ') || 'none'}; out: ${outs.join(', ') || 'none'}` });
  }
  for (const f of model?.flows || []) entries.push({ v: f, output: isOutput.has(f.id), line: `${f.name} (flow${f.sourceStockId || f.destStockId ? `, ${f.sourceStockId ? nameOf(f.sourceStockId) : 'outside'} → ${f.destStockId ? nameOf(f.destStockId) : 'outside'}` : ''}) = ${clip(f.equation || '?')}` });
  for (const a of model?.auxiliaries || []) entries.push({ v: a, output: isOutput.has(a.id), line: `${a.name} = ${clip(a.equation || '?')}` });
  for (const c of model?.constants || []) entries.push({ v: c, output: isOutput.has(c.id), line: `${c.name} = ${formatNumber(Number(c.value))}${c.units ? ` ${c.units}` : ''} (constant)` });
  const ordered = [...entries.filter(e => e.output), ...entries.filter(e => !e.output)];
  const { lines, omitted } = groupBySubModel(ordered, model, MAX_EQUATIONS);
  if (omitted > 0) lines.push(`…and ${omitted} more`);
  return lines.join('\n');
}

const MAX_SWEEP_LINES = 25;

function pickEvenly(arr, n) {
  if (arr.length <= n) return arr;
  const out = [];
  for (let k = 0; k < n; k++) out.push(arr[Math.round((k * (arr.length - 1)) / (n - 1))]);
  return out;
}

function percentile(sorted, p) {
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

// What a sensitivity sweep did to its output. The prompt used to get the
// parameter, its range and the output's name — never the output itself —
// so "the direction and magnitude of its effect" was guessed. A sweep gets
// one line per run (evenly sampled past 25); a Monte Carlo run gets the
// spread of the output's end value and the 5th–95th percentile band.
// `sweep` is SensitivityPanel's onResults payload: { results: [{ label,
// result, error }], outputId, outputElement, isMonteCarlo, ... }.
export function digestSweep(sweep, model = null) {
  const runs = (sweep?.results || []).filter(r => r?.result?.timeSeries);
  if (!sweep?.outputId || runs.length === 0) return null;
  const v = variableIndex(model).get(sweep.outputId);
  const units = v?.units ? ` ${v.units}` : '';
  const timeUnit = model?.experimentDefaults?.timeUnit;
  const series = r => (r.result.timeSeries[sweep.outputId] || [])
    .map(x => Number(sweep.outputElement ? x?.[sweep.outputElement] : x));
  const failed = (sweep.results || []).length - runs.length;
  const failedNote = failed > 0 ? `\n${failed} run${failed === 1 ? '' : 's'} failed and ${failed === 1 ? 'is' : 'are'} left out.` : '';

  if (sweep.isMonteCarlo) {
    const ends = runs.map(r => series(r).at(-1)).filter(Number.isFinite).sort((a, b) => a - b);
    if (ends.length === 0) return null;
    const [p5, p50, p95] = [0.05, 0.5, 0.95].map(p => percentile(ends, p));
    return `${sweep.outputName} at the end of the run, across ${ends.length} samples: 5th percentile ${formatNumber(p5)}${units}, median ${formatNumber(p50)}${units}, 95th percentile ${formatNumber(p95)}${units} (lowest ${formatNumber(ends[0])}, highest ${formatNumber(ends.at(-1))}).${failedNote}`;
  }

  const lines = pickEvenly(runs, MAX_SWEEP_LINES).map(r => {
    const vals = series(r);
    const finite = vals.filter(Number.isFinite);
    if (finite.length === 0) return `- ${r.label}: no finite values`;
    let iMax = 0, iMin = 0;
    vals.forEach((x, i) => { if (x > vals[iMax]) iMax = i; if (x < vals[iMin]) iMin = i; });
    const at = i => timeLabel(r.result.timeAxis?.[i] ?? i, timeUnit);
    return `- ${r.label}: ends ${formatNumber(vals.at(-1))}${units}, peak ${formatNumber(vals[iMax])} in ${at(iMax)}, low ${formatNumber(vals[iMin])} in ${at(iMin)}`;
  });
  const sampled = runs.length > MAX_SWEEP_LINES ? ` (${MAX_SWEEP_LINES} of ${runs.length} runs, evenly spaced)` : '';
  return `${sweep.outputName} in each run of the sweep${sampled}:\n${lines.join('\n')}${failedNote}`;
}
