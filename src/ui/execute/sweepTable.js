// Pure helpers for the Sensitivity run table: which run is the model's own
// (base) value, and how another run's figure differs from it.

import { formatMetricNumber } from '../shared/charts/formatValue.js';

// Index of the swept value equal to the parameter's current value, or -1 when
// the sweep range does not pass through it.
export function baseRunIndex(values, base) {
  if (!Array.isArray(values) || !Number.isFinite(base)) return -1;
  const tol = 1e-9 * Math.max(1, Math.abs(base));
  return values.findIndex(v => Number.isFinite(v) && Math.abs(v - base) <= tol);
}

// "+120 (+3.4%)" style change from the base figure; 'same' when it is nothing
// at the precision shown; '—' when either side is missing. A base of zero has
// no percentage, so only the difference is given.
export function changeFromBase(value, base) {
  if (!Number.isFinite(value) || !Number.isFinite(base)) return '—';
  const diff = value - base;
  const pct = base !== 0 ? (diff / Math.abs(base)) * 100 : null;
  if (diff === 0 || (pct !== null && Math.abs(pct) < 0.05)) return 'same';
  const sign = diff > 0 ? '+' : '−';
  const amount = `${sign}${formatMetricNumber(Math.abs(diff))}`;
  if (pct === null) return amount;
  return `${amount} (${sign}${Math.abs(pct) >= 100 ? Math.round(Math.abs(pct)) : (Math.round(Math.abs(pct) * 10) / 10)}%)`;
}

// Where a sweep's behaviour changes: each place two neighbouring runs have a
// different shape (e.g. "rises" then "rises, then falls"). `rows` are in sweep
// order, each with a `label` and a `shape`; runs with no shape are skipped.
export function behaviourChanges(rows) {
  const shaped = (rows || []).filter(r => r && typeof r.shape === 'string' && r.shape !== '—');
  const out = [];
  for (let i = 1; i < shaped.length; i++) {
    if (shaped[i].shape !== shaped[i - 1].shape) out.push({ from: shaped[i - 1], to: shaped[i] });
  }
  return out;
}

// ---- Spacing -------------------------------------------------------------

// Log spacing needs a positive range; used when a parameter spans orders of
// magnitude (rates, costs) so the low end is not squashed into one step.
export function canLogSpace(min, max) {
  return Number.isFinite(min) && Number.isFinite(max) && min > 0 && max > 0;
}

export function logspace(min, max, steps) {
  if (steps <= 1) return [min];
  const a = Math.log(min);
  const b = Math.log(max);
  return Array.from({ length: steps }, (_, i) => (i === steps - 1 ? max : i === 0 ? min : Math.exp(a + (i * (b - a)) / (steps - 1))));
}

// ---- Measuring a run -----------------------------------------------------

// A run's value for one output at a chosen time: the end of the run when
// `atTime` is blank, otherwise the saved step nearest that time. null when the
// run has no number there.
export function valueAt(result, outputId, element, atTime) {
  const raw = result?.timeSeries?.[outputId];
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const pick = i => {
    const v = element ? raw[i]?.[element] : raw[i];
    return Number.isFinite(v) ? v : null;
  };
  const t = atTime === '' || atTime == null ? NaN : Number(atTime);
  const axis = result.timeAxis;
  if (!Number.isFinite(t) || !Array.isArray(axis) || axis.length === 0) return pick(raw.length - 1);
  let best = 0;
  for (let i = 1; i < axis.length; i++) if (Math.abs(axis[i] - t) < Math.abs(axis[best] - t)) best = i;
  return pick(best);
}

// ---- Monte Carlo distribution -------------------------------------------

function percentile(sorted, p) {
  if (sorted.length === 1) return sorted[0];
  const rank = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  return sorted[lo] + (rank - lo) * (sorted[hi] - sorted[lo]);
}

export function distributionSummary(values) {
  const v = (values || []).filter(Number.isFinite).sort((a, b) => a - b);
  if (v.length === 0) return null;
  return {
    n: v.length, min: v[0], p5: percentile(v, 5), p25: percentile(v, 25), p50: percentile(v, 50),
    p75: percentile(v, 75), p95: percentile(v, 95), max: v[v.length - 1],
    mean: v.reduce((a, b) => a + b, 0) / v.length,
  };
}

// Equal-width bins from the smallest to the largest value. All-equal values
// make a single bin.
export function histogram(values, bins = 10) {
  const v = (values || []).filter(Number.isFinite);
  if (v.length === 0) return [];
  const min = v.reduce((a, b) => Math.min(a, b), Infinity);
  const max = v.reduce((a, b) => Math.max(a, b), -Infinity);
  if (min === max) return [{ from: min, to: max, count: v.length }];
  const width = (max - min) / bins;
  const out = Array.from({ length: bins }, (_, i) => ({ from: min + i * width, to: i === bins - 1 ? max : min + (i + 1) * width, count: 0 }));
  for (const x of v) out[Math.min(bins - 1, Math.floor((x - min) / width))].count++;
  return out;
}

// Just the percentage part of changeFromBase ("+30%"), for narrow columns;
// '' when it is the same, or the base is zero or missing.
export function pctFromBase(value, base) {
  if (!Number.isFinite(value) || !Number.isFinite(base) || base === 0) return '';
  const pct = ((value - base) / Math.abs(base)) * 100;
  if (Math.abs(pct) < 0.05) return '';
  const r = Math.abs(pct) >= 100 ? Math.round(Math.abs(pct)) : Math.round(Math.abs(pct) * 10) / 10;
  return `${pct > 0 ? '+' : '−'}${r}%`;
}
