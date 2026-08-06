// Shared number/unit formatting for chart axes and tooltips.

import dayjs from 'dayjs';

// Calendar-mode tick/tooltip label — `ms` is an epoch-ms number (see
// chartRow.js). Falls back to '' for non-numeric input so Recharts never
// renders "Invalid Date".
export function formatDateTick(ms) {
  return typeof ms === 'number' && Number.isFinite(ms) ? dayjs(ms).format('MMM D, YYYY') : '';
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

// Full-precision tooltip value, with an optional unit suffix.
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
  const formatted = round(v, 4);
  return unit ? `${formatted} ${unit}` : String(formatted);
}

function round(v, decimals = 1) {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}
