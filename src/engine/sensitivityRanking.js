// Pure functions — no React/DOM. Ranks each swept parameter's influence on a
// chosen output statistic across a Monte Carlo batch (buildMonteCarloRuns +
// runBatch), for the tornado chart in SensitivityPanel.jsx.
//
// 4F (FN-13, remaining half): Spearman rank correlation — robust to the
// monotone-but-nonlinear responses SD models typically produce (unlike
// Pearson, which only captures linear association) and considerably
// simpler to implement/explain than Partial Rank Correlation Coefficient
// (PRCC), which additionally controls for the OTHER swept parameters'
// influence when they're correlated with each other. Plain paramSpecs are
// drawn independently here (LHS stratifies each marginal but still leaves
// the parameters mutually independent), so PRCC's extra control buys
// little in this codebase's actual sampling scheme — noted as the natural
// upgrade path if correlated/derived parameters are ever swept jointly,
// not implemented now.

// Average-rank Spearman (the standard convention for ties — ρ is only
// well-defined with tied ranks via the average-rank method, not an
// arbitrary tie-break order).
function rankOf(vals) {
  const order = vals.map((v, i) => i).sort((a, b) => vals[a] - vals[b]);
  const ranks = new Array(vals.length);
  let i = 0;
  while (i < order.length) {
    let j = i;
    while (j + 1 < order.length && vals[order[j + 1]] === vals[order[i]]) j++;
    const avgRank = (i + j) / 2 + 1; // 1-based average rank across the tied run
    for (let k = i; k <= j; k++) ranks[order[k]] = avgRank;
    i = j + 1;
  }
  return ranks;
}

// spearmanCorrelation(xs, ys) → ρ in [-1, 1], or null when there's nothing
// to correlate (fewer than 2 paired points). A side with zero variance
// (every x or every y identical — e.g. a parameter that was fixed, or an
// output that never moved) returns 0, not NaN: "no measurable relationship"
// is the honest answer, not an undefined one.
export function spearmanCorrelation(xs, ys) {
  if (!xs || !ys || xs.length !== ys.length || xs.length < 2) return null;
  const n = xs.length;
  const rx = rankOf(xs);
  const ry = rankOf(ys);
  const meanRank = (n + 1) / 2; // ranks 1..n (average-rank ties preserve this mean)
  let cov = 0, varX = 0, varY = 0;
  for (let i = 0; i < n; i++) {
    const dx = rx[i] - meanRank;
    const dy = ry[i] - meanRank;
    cov += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }
  if (varX === 0 || varY === 0) return 0;
  return cov / Math.sqrt(varX * varY);
}

// The output statistics a ranking can be computed against — final/peak/mean
// echo the same three GoalsPanel/HEATMAP_STATS already offer elsewhere, kept
// as separate small functions here so this module has no dependency on
// either. Not Math.max/min(...vals): a long time series spread as call
// arguments blows V8's call-stack limit past roughly 100k elements (same
// guard HEATMAP_STATS/GoalsPanel's 'stock peak' already need).
export const OUTPUT_STATS = {
  final: series => series.at(-1),
  peak: series => series.reduce((a, b) => Math.max(a, b), -Infinity),
  mean: series => series.reduce((a, b) => a + b, 0) / series.length,
};

// paramSpecs: [{ id, name, distribution }] (buildMonteCarloRuns' own input).
// draws: [{ [paramId]: value }] per run, buildMonteCarloRuns' structural
// return — same order/length as runResults.
// runResults: runBatch's own [{ label, result, error }].
// element: optional composite-element key for a subscripted output (same
// convention as computePercentileBands) — omit for a scalar output.
//
// Returns rows sorted by |ρ| descending (tornado order), each
// { id, name, rho, n }. A run that failed, or whose output series is
// missing/empty/non-finite at the chosen statistic, is excluded from the
// correlation (same "don't let one poison the rest" spirit
// computePercentileBands already has) — n on every row is the actual
// surviving pair count, not the nominal run count, so the UI can be honest
// about how much data the ranking rests on. Fewer than 2 surviving runs
// (nothing to correlate) returns [].
export function rankParameterSensitivity(paramSpecs, draws, runResults, outputId, statKey = 'final', element = null) {
  const statFn = OUTPUT_STATS[statKey] || OUTPUT_STATS.final;
  const stats = [];
  const survivingDraws = [];
  for (let i = 0; i < (runResults || []).length; i++) {
    const r = runResults[i];
    if (!r?.result) continue;
    const raw = r.result.timeSeries?.[outputId];
    if (!raw || raw.length === 0) continue;
    const series = element ? raw.map(v => v?.[element]).filter(v => typeof v === 'number') : raw;
    if (series.length === 0) continue;
    const stat = statFn(series);
    if (!Number.isFinite(stat)) continue;
    stats.push(stat);
    survivingDraws.push(draws[i]);
  }
  if (stats.length < 2) return [];

  return (paramSpecs || []).map(spec => {
    const xs = survivingDraws.map(d => d[spec.id]);
    const rho = spearmanCorrelation(xs, stats);
    return { id: spec.id, name: spec.name, rho, n: stats.length };
  }).sort((a, b) => Math.abs(b.rho ?? 0) - Math.abs(a.rho ?? 0));
}
