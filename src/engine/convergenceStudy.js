// Pure, deterministic convergence analysis. Running simulations belongs to the caller.
// Each entry is { dt, result } with the same model, horizon and integration method.

// Why a study gave no DT recommendation, in words. Shared by Run Settings'
// DT assessment and the MCP server's loop_check_step_size.
export const CONVERGENCE_REASON_TEXT = {
  'axes-differ': 'Output timestamps do not align across DT values. Set a save interval that is a whole multiple of each tested DT.',
  'step-budget': 'The assessment reached its execution limit.',
  'run-budget': 'Results did not stabilise within the tested DT values.',
  'run-failed': 'A simulation could not complete.',
  'need-three-resolutions': 'At least three DT values are needed.',
  'non-finite': 'One or more results were not finite.',
  'nothing-comparable': 'No comparable output variables were found.',
};

function flatten(result) {
  const out = new Map();
  for (const [id, rows] of Object.entries(result?.timeSeries || {})) {
    if (!Array.isArray(rows) || !rows.length) continue;
    if (rows[0] !== null && typeof rows[0] === 'object') {
      for (const key of Object.keys(rows[0])) out.set(`${id}[${key}]`, rows.map(r => Number(r?.[key])));
    } else out.set(id, rows.map(Number));
  }
  return out;
}

function matchingAxes(a, b) {
  const x = a?.timeAxis, y = b?.timeAxis;
  return Array.isArray(x) && Array.isArray(y) && x.length >= 2 &&
    x.length === y.length && x.every((t, i) =>
      Number.isFinite(t) && Number.isFinite(y[i]) &&
      Math.abs(t - y[i]) <= 1e-9 * Math.max(1, Math.abs(t), Math.abs(y[i])));
}

export function compareConvergenceRuns(coarse, fine, { relativeTolerance = 0.01, absoluteTolerance = 1e-9, include = null } = {}) {
  if (!(relativeTolerance > 0) || !(absoluteTolerance >= 0))
    return { compared: false, reason: 'invalid-tolerance' };
  if (!matchingAxes(coarse, fine)) return { compared: false, reason: 'axes-differ' };
  // `include(id)` limits the comparison to chosen variables (the study judges
  // stocks, so an on/off flow that chatters does not block convergence).
  const keep = key => !include || include(key.replace(/\[[^\]]*\]$/, ''));
  const a = new Map([...flatten(coarse)].filter(([key]) => keep(key)));
  const b = new Map([...flatten(fine)].filter(([key]) => keep(key)));
  const variables = [];
  const missing = [];
  for (const [key, x] of a) {
    const y = b.get(key);
    if (!y || x.length !== y.length || x.length !== coarse.timeAxis.length) {
      missing.push(key);
      continue;
    }
    if (x.some((v, i) => !Number.isFinite(v) || !Number.isFinite(y[i]))) {
      return { compared: false, reason: 'non-finite', variable: key };
    }
    const scale = Math.max(...x.map(Math.abs), ...y.map(Math.abs), 0);
    const maxAbsolute = x.reduce((m, v, i) => Math.max(m, Math.abs(v - y[i])), 0);
    const maxIndex = x.findIndex((v, i) => Math.abs(v - y[i]) === maxAbsolute);
    const rmsAbsolute = Math.sqrt(x.reduce((s, v, i) => s + (v - y[i]) ** 2, 0) / x.length);
    const threshold = absoluteTolerance + relativeTolerance * scale;
    variables.push({
      variable: key, scale, maxAbsolute, rmsAbsolute,
      relativeDifference: scale > 0 ? maxAbsolute / scale : 0,
      time: coarse.timeAxis[maxIndex], coarseValue: x[maxIndex], fineValue: y[maxIndex],
      normalizedError: threshold > 0 ? maxAbsolute / threshold : (maxAbsolute === 0 ? 0 : Infinity),
      acceptable: maxAbsolute <= threshold,
    });
  }
  // A missing series in either direction invalidates the comparison.
  for (const key of b.keys()) if (!a.has(key)) missing.push(key);
  if (!variables.length) return { compared: false, reason: 'nothing-comparable' };
  variables.sort((x, y) => y.normalizedError - x.normalizedError);
  return {
    compared: true,
    acceptable: missing.length === 0 && variables.every(v => v.acceptable),
    worst: variables[0],
    // Percentage ranking is separate from tolerance ranking: an absolute
    // tolerance can legitimately accept a large percentage of a tiny output.
    worstRelative: variables.reduce((a, b) => b.relativeDifference > a.relativeDifference ? b : a),
    variables,
    missing,
    relativeTolerance,
    absoluteTolerance,
  };
}

/**
 * Requires at least three resolutions to avoid treating a single DT/2 agreement
 * as proof. Successive differences must not increase materially. This is a
 * convergence diagnostic, not an analytic error bound.
 */
export function evaluateConvergenceStudy(runs, options = {}) {
  if (!Array.isArray(runs) || runs.length < 3)
    return { status: 'inconclusive', reason: 'need-three-resolutions', comparisons: [] };
  const ordered = [...runs].sort((a, b) => b.dt - a.dt);
  if (ordered.some(r => !(r.dt > 0) || !r.result) ||
      new Set(ordered.map(r => r.dt)).size !== ordered.length)
    return { status: 'inconclusive', reason: 'invalid-runs', comparisons: [] };
  const comparisons = [];
  for (let i = 0; i < ordered.length - 1; i++) {
    const metrics = compareConvergenceRuns(ordered[i].result, ordered[i + 1].result, options);
    comparisons.push({ coarseDt: ordered[i].dt, fineDt: ordered[i + 1].dt, ...metrics });
    if (!metrics.compared)
      return { status: 'inconclusive', reason: metrics.reason, comparisons };
  }
  // The finest two comparisons must agree and refinement must not worsen
  // the worst normalized discrepancy beyond numerical noise.
  const latest = comparisons.at(-1), previous = comparisons.at(-2);
  const decreasing = latest.worst.normalizedError <= previous.worst.normalizedError * 1.05 + 1e-12;
  const acceptable = latest.acceptable && decreasing;
  return {
    status: acceptable ? 'converged' : 'not-converged',
    reason: acceptable ? 'refinement-within-tolerance' : 'refinement-not-sufficient',
    recommendedDt: acceptable ? latest.coarseDt : null,
    comparisons,
    limitingVariables: latest.variables.filter(v => !v.acceptable).slice(0, 5),
    // Recommendation is only the largest DT confirmed by this refinement
    // pair, not a claim of globally optimal DT.
  };
}

/**
 * For each halving (DT → DT/2) of the completed runs, the series that moved
 * most and by how much, as a share of its largest value. Works with any
 * number of runs, so a study stopped early still shows what it saw.
 */
export function halvingComparisons(runs, options = {}) {
  const ordered = [...(runs || [])].filter(r => r?.result && r.dt > 0).sort((a, b) => b.dt - a.dt);
  return ordered.slice(1).map((fine, i) => {
    const coarse = ordered[i];
    const { variables, ...metrics } = compareConvergenceRuns(coarse.result, fine.result, options);
    return { coarseDt: coarse.dt, fineDt: fine.dt, ...metrics };
  });
}

export function halvingDifferences(runs, options = {}) {
  const out = [];
  for (const m of halvingComparisons(runs, options)) {
    const { coarseDt, fineDt } = m;
    if (!m.compared) { out.push({ coarseDt, fineDt, compared: false, reason: m.reason }); continue; }
    const { variable, scale, maxAbsolute } = m.worstRelative;
    out.push({ coarseDt, fineDt, compared: true, acceptable: m.acceptable, variable,
      relative: scale > 0 ? maxAbsolute / scale : 0 });
  }
  return out;
}

// A halving's change (a share, 0.02) as the app and the MCP server show it.
export function formatPercentChange(share) {
  const p = share * 100;
  if (!Number.isFinite(p)) return '—';
  if (p < 0.001) return 'under 0.001%';
  return `${p < 0.1 ? Number(p.toPrecision(2)) : p.toFixed(1)}%`;
}
