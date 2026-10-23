// What the AI analysis prompts are told about a run. The old summary was
// min/max/mean/final to 2 decimals per variable id — no timing, no units,
// spurious precision ("peaks at 2,931.75"), and the mean of a yes/no
// indicator ("averages 0.01") — so the model could only restate numbers,
// not describe phases. This digest gives, per variable: start, peak/trough
// with WHEN, end, and how the run ends (settled, still rising, oscillating),
// with numbers rounded the way a person would quote them. Pure.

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

// The run's output variables (Run settings) come first in the digest and the
// equations, so the line caps never cut them: in a large or subscripted
// model the stocks alone can fill the cap, and the analysis then can't see
// the variables the modeller chose to watch. Other ids keep their order.
function outputsFirst(ids, model) {
  const outputs = model?.experimentDefaults?.outputVariables || [];
  if (!outputs.length) return ids;
  const rank = new Map(outputs.map((id, i) => [id, i]));
  return [...ids].sort((a, b) => (rank.get(a) ?? Infinity) - (rank.get(b) ?? Infinity));
}

// The digest text for a whole run.
export function digestResults(results, model = null) {
  if (!results?.timeSeries) return 'No results.';
  const byId = variableIndex(model);
  const timeUnit = model?.experimentDefaults?.timeUnit;
  const label = (id, element) => {
    const v = byId.get(id);
    const name = v?.name || id;
    const units = v?.units ? ` (${v.units})` : '';
    return `${name}${element ? `[${element}]` : ''}${units}`;
  };
  const lines = [];
  for (const id of outputsFirst(Object.keys(results.timeSeries), model)) {
    const vals = results.timeSeries[id];
    if (!vals?.length) continue;
    // A subscripted variable's entries are {element: value} objects —
    // described per element (CR-13: reducing them as numbers crashed).
    if (typeof vals[0] === 'object' && vals[0] !== null) {
      for (const element of Object.keys(vals[0])) {
        lines.push(describeSeries(label(id, element), vals.map(v => (v && typeof v === 'object' ? Number(v[element]) || 0 : 0)), results.timeAxis, timeUnit));
      }
    } else {
      lines.push(describeSeries(label(id), vals, results.timeAxis, timeUnit));
    }
  }
  const shown = lines.length > MAX_LINES ? [...lines.slice(0, MAX_LINES), `…and ${lines.length - MAX_LINES} more variables`] : lines;
  const axis = results.timeAxis?.length ? `Run from ${timeLabel(results.timeAxis[0], timeUnit)} to ${timeLabel(results.timeAxis.at(-1), timeUnit)}.\n` : '';
  let text = axis + shown.map(l => `- ${l}`).join('\n');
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
  const lineById = new Map();
  for (const s of model?.stocks || []) {
    const ins = (model.flows || []).filter(f => f.destStockId === s.id).map(f => f.name);
    const outs = (model.flows || []).filter(f => f.sourceStockId === s.id).map(f => f.name);
    lineById.set(s.id, `${s.name} (stock${s.units ? `, ${s.units}` : ''}): starts at ${clip(String(s.initialEquation ?? s.initialValue ?? '?'))}; in: ${ins.join(', ') || 'none'}; out: ${outs.join(', ') || 'none'}`);
  }
  for (const f of model?.flows || []) lineById.set(f.id, `${f.name} (flow${f.sourceStockId || f.destStockId ? `, ${f.sourceStockId ? nameOf(f.sourceStockId) : 'outside'} → ${f.destStockId ? nameOf(f.destStockId) : 'outside'}` : ''}) = ${clip(f.equation || '?')}`);
  for (const a of model?.auxiliaries || []) lineById.set(a.id, `${a.name} = ${clip(a.equation || '?')}`);
  for (const c of model?.constants || []) lineById.set(c.id, `${c.name} = ${formatNumber(Number(c.value))}${c.units ? ` ${c.units}` : ''} (constant)`);
  const lines = outputsFirst([...lineById.keys()], model).map(id => lineById.get(id));
  return lines.length > MAX_EQUATIONS ? [...lines.slice(0, MAX_EQUATIONS), `…and ${lines.length - MAX_EQUATIONS} more`].join('\n') : lines.join('\n');
}
