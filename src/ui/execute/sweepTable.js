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
