// Plain-language reading of compareEmpiricalData's fit metrics for the Run →
// Fit to data tab, so a modeller sees "typically 8% off the data — a close
// fit" first and RMSE/MAE/MAPE/R² only if they ask for the numbers. Pure.

// How far off the model typically is, as a fraction of the data's own size.
// MAPE when no observed value is zero (it's then exactly "average % off");
// otherwise RMSE relative to the mean observed magnitude, since MAPE skips
// zero observations and would flatter the fit. null when there's nothing
// to scale by (all observations zero).
export function typicalGap(comparison) {
  const obs = (comparison?.points || []).map(p => p.observed).filter(Number.isFinite);
  if (obs.length && obs.every(v => v !== 0) && Number.isFinite(comparison.mape)) return comparison.mape;
  const meanAbs = obs.length ? obs.reduce((a, v) => a + Math.abs(v), 0) / obs.length : 0;
  if (meanAbs > 0 && Number.isFinite(comparison?.rmse)) return comparison.rmse / meanAbs;
  return null;
}

export function gapVerdict(gap) {
  if (gap == null) return null;
  if (gap <= 0.1) return 'close';
  if (gap <= 0.25) return 'fair';
  return 'far';
}

const VERDICT_WORDS = { close: 'a close fit', fair: 'a fair fit, with room to improve', far: 'not a good fit yet' };

export function formatGap(gap) {
  if (gap == null) return '—';
  const pct = gap * 100;
  return pct < 1 ? '<1%' : `${pct < 10 ? pct.toFixed(1).replace(/\.0$/, '') : Math.round(pct)}%`;
}

// R² in words: does the run rise and fall when the data does?
export function shapeWords(r2) {
  if (r2 == null || !Number.isFinite(r2)) return null;
  if (r2 >= 0.9) return 'follows the ups and downs closely';
  if (r2 >= 0.6) return 'follows the general shape';
  if (r2 >= 0) return 'only loosely follows the shape';
  return 'doesn’t follow the shape';
}

// One line per variable, e.g. "typically 8% off · follows the ups and
// downs closely".
export function variableFitWords(comparison) {
  const gap = typicalGap(comparison);
  const parts = [gap == null ? 'gap can’t be expressed as a %' : `typically ${formatGap(gap)} off`];
  // Any steadily rising (or falling) series scores a high R² against
  // another, so with a large gap "follows the ups and downs closely" would
  // contradict the verdict. Say what R² actually shows there.
  const shape = gapVerdict(gap) === 'far' && comparison?.r2 >= 0.6
    ? 'roughly the right shape, but off in size or timing'
    : shapeWords(comparison?.r2);
  if (shape) parts.push(shape);
  return parts.join(' · ');
}

// The overall gap (mean of the per-variable gaps that could be scaled) and
// a sentence saying it plainly.
export function overallFit(comparisons) {
  const gaps = (comparisons || []).map(typicalGap).filter(g => g != null);
  const gap = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null;
  const points = (comparisons || []).reduce((n, c) => n + (c.count || 0), 0);
  const n = (comparisons || []).length;
  const scope = `${n} variable${n === 1 ? '' : 's'}, ${points} data point${points === 1 ? '' : 's'}`;
  const verdict = gapVerdict(gap);
  const sentence = gap == null
    ? `Compared against ${scope}. The data is all zero, so the gap can’t be shown as a percentage — see the numbers below.`
    : `Across ${scope}, the model is typically ${formatGap(gap)} away from the data — ${VERDICT_WORDS[verdict]}.`;
  return { gap, verdict, sentence };
}
