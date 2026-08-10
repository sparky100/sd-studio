// Shared number/unit formatting for chart axes, tooltips, and canvas node
// badges.

import dayjs from 'dayjs';

// Calendar-mode tick/tooltip label — `ms` is an epoch-ms number (see
// chartRow.js). Falls back to '' for non-numeric input so Recharts never
// renders "Invalid Date". `timeUnit` (the model's Time unit) picks the
// label's granularity so a decades-long years-based run doesn't repeat the
// same day/month on every tick: years -> "2026", quarters -> "Q3 2026",
// months -> "Jul 2026", sub-month units (weeks/days) keep the full date,
// and seconds add the time of day. No unit (or an unknown one) keeps the
// full-date default.
export function formatDateTick(ms, timeUnit) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '';
  const d = dayjs(ms);
  switch (timeUnit) {
    case 'years': return d.format('YYYY');
    case 'quarters': return `Q${Math.floor(d.month() / 3) + 1} ${d.format('YYYY')}`;
    case 'months': return d.format('MMM YYYY');
    case 'seconds': return d.format('MMM D, YYYY HH:mm');
    default: return d.format('MMM D, YYYY');
  }
}

// Compact axis tick label, e.g. 1234 -> "1.2k", 2_500_000 -> "2.5M".
export function formatAxisTick(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '';
  const abs = Math.abs(v);
  if (abs >= 1e9) return `${round(v / 1e9)}B`;
  if (abs >= 1e6) return `${round(v / 1e6)}M`;
  if (abs >= 1e3) return `${round(v / 1e3)}k`;
  if (abs > 0 && abs < 0.01) return v.toExponential(1);
  return String(round(v));
}

function round(v, decimals = 1) {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

// Shared on-screen number formatter for parameter sliders, metric cards and
// stat rows: precision scales with magnitude (0 dp above 10, 1 dp from 1-10,
// 2 dp below 1) so small values aren't over-precise and large ones aren't
// under-precise, with comma grouping for readability. A genuinely nonzero
// value that rounds away to "0" at that precision is negligible — show it
// as plain 0, not exponential notation (which reads as "something is
// happening" when nothing is). Exponential is reserved for magnitudes past
// `exponentialAbove` (unset by default — callers with very large ranges,
// e.g. simulation metrics, opt in explicitly).
export function formatDisplayNumber(v, { exponentialAbove = Infinity } = {}) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs > exponentialAbove) return v.toExponential(2);
  const decimals = abs > 10 ? 0 : abs >= 1 ? 1 : 2;
  return v.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

// Chart tooltip value, with an optional unit suffix. Uses the same
// magnitude-scaled precision as formatDisplayNumber (metric cards, sliders,
// stat rows) so a value doesn't read differently depending on whether it's
// seen in a tooltip or a metric card.
export function formatTooltipValue(v, unit) {
  // A confidence-band Area's tooltip value is a [low, high] pair (Recharts'
  // "range area" convention — see ResultsChart.jsx's bands prop), not a
  // single number — format it as a range instead of falling through to the
  // array's default (unhelpful) toString join.
  if (Array.isArray(v)) {
    const [lo, hi] = v;
    return `${formatTooltipValue(lo, unit)} – ${formatTooltipValue(hi, unit)}`;
  }
  if (typeof v !== 'number' || !Number.isFinite(v)) return v ?? '—';
  const formatted = formatDisplayNumber(v, { exponentialAbove: 100000 });
  return unit ? `${formatted} ${unit}` : formatted;
}

// Compact display of a constant's value on its canvas node badge. A value
// that fits the badge (~9 bold digits inside the 76px circle) renders
// exactly as typed; anything longer switches to exponential notation so the
// number can't spill past the circle's border — the same overflow the
// long-*name* case already solved via grow-to-fit, closed here for the value
// line. Returns null for non-scalar/non-finite values so the caller can
// omit the badge line entirely (a subscripted constant's per-element object
// would otherwise render as "[object Object]").
export function formatConstantBadgeValue(value, { maxChars = 9 } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const s = String(value);
  return s.length <= maxChars ? s : value.toExponential(2);
}
