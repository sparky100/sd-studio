// Compare empirical data (evidence.dataPoints and reference-mode sketchData)
// against a simulation result. Produces fit metrics per target variable.

function linearInterpolate(timeAxis, series, t) {
  if (!timeAxis || !series || timeAxis.length === 0 || series.length === 0) return null;
  if (t <= timeAxis[0]) return series[0];
  const last = timeAxis.length - 1;
  if (t >= timeAxis[last]) return series[last];

  // Find the rightmost index where timeAxis[i] <= t
  let i = 0;
  while (i < last && timeAxis[i + 1] <= t) i++;
  const t0 = timeAxis[i], t1 = timeAxis[i + 1];
  const v0 = series[i], v1 = series[i + 1];
  if (t1 === t0) return v0;
  const frac = (t - t0) / (t1 - t0);
  return v0 + (v1 - v0) * frac;
}

function computeMetrics(observed, simulated) {
  const pairs = observed.map((obs, i) => ({ obs, sim: simulated[i] })).filter(p => Number.isFinite(p.obs) && Number.isFinite(p.sim));
  if (pairs.length === 0) return null;

  const n = pairs.length;
  const errors = pairs.map(p => p.sim - p.obs);
  const squared = errors.map(e => e * e);
  const absErrors = errors.map(e => Math.abs(e));
  const rmse = Math.sqrt(squared.reduce((a, b) => a + b, 0) / n);
  const mae = absErrors.reduce((a, b) => a + b, 0) / n;
  const mape = pairs.reduce((sum, p) => sum + (p.obs !== 0 ? Math.abs((p.sim - p.obs) / p.obs) : 0), 0) / n;

  const meanObs = pairs.reduce((sum, p) => sum + p.obs, 0) / n;
  const ssTot = pairs.reduce((sum, p) => sum + (p.obs - meanObs) ** 2, 0);
  const ssRes = squared.reduce((a, b) => a + b, 0);
  const r2 = ssTot > 0 ? 1 - ssRes / ssTot : null;

  return { rmse, mae, mape, r2, count: n };
}

// Exported for calibrate.js (4D): it needs the target LIST — which
// variables have empirical backing at all — independent of any particular
// run's results, to detect subscripted targets before spending an
// evaluation budget on them (compareEmpiricalData itself only ever
// answers "how well did THIS result fit", which needs a real result).
export function gatherTargets(model) {
  const targets = new Map(); // variableId -> { name, kind, points, source }
  const evidenceById = Object.fromEntries((model.evidence || []).map(e => [e.id, e]));

  // Evidence records backing a variable/stock/flow/reference_mode
  for (const bl of model.backingLinks || []) {
    if (bl.recordType !== 'evidence') continue;
    const ev = evidenceById[bl.recordId];
    if (!ev || !ev.dataPoints || ev.dataPoints.length === 0) continue;

    let variableId = null;
    let name = null;
    let kind = null;

    if (bl.targetType === 'stock' || bl.targetType === 'flow' || bl.targetType === 'variable') {
      variableId = bl.targetId;
      const allVars = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])];
      const v = allVars.find(x => x.id === variableId);
      if (v) { name = v.name; kind = bl.targetType; }
    } else if (bl.targetType === 'reference_mode') {
      const rm = (model.referenceModes || []).find(r => r.id === bl.targetId);
      if (rm?.variableId) {
        variableId = rm.variableId;
        const allVars = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])];
        const v = allVars.find(x => x.id === variableId);
        if (v) { name = v.name; kind = 'reference_mode'; }
      }
    }

    if (!variableId || !name) continue;
    if (!targets.has(variableId)) {
      targets.set(variableId, { variableId, name, kind, points: [], sources: [] });
    }
    const target = targets.get(variableId);
    target.points.push(...ev.dataPoints.map(p => ({ time: p.time, value: p.value, source: ev.id })));
    target.sources.push(ev.id);
  }

  // Reference modes with their own sketchData or linked empirical evidence
  for (const rm of model.referenceModes || []) {
    if (!rm.variableId) continue;
    let points = [];
    if (rm.sketchData && rm.sketchData.length > 0) {
      points = rm.sketchData.map(p => ({ time: p.time, value: p.value, source: rm.id }));
    } else if (rm.evidenceId && evidenceById[rm.evidenceId]?.dataPoints) {
      points = evidenceById[rm.evidenceId].dataPoints.map(p => ({ time: p.time, value: p.value, source: rm.evidenceId }));
    }
    if (points.length === 0) continue;

    const allVars = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])];
    const v = allVars.find(x => x.id === rm.variableId);
    if (!v) continue;

    if (!targets.has(rm.variableId)) {
      targets.set(rm.variableId, { variableId: rm.variableId, name: v.name, kind: 'reference_mode', points: [], sources: [] });
    }
    const target = targets.get(rm.variableId);
    target.points.push(...points);
    if (rm.evidenceId) target.sources.push(rm.evidenceId);
  }

  // Deduplicate by (time, source)
  for (const target of targets.values()) {
    const seen = new Set();
    target.points = target.points.filter(p => {
      const key = `${p.time}:${p.value}:${p.source}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    target.points.sort((a, b) => a.time - b.time);
  }

  return [...targets.values()];
}

// Targets whose variable has a value per subscript element. Fitting
// compares one number per time point, so these can't be scored yet —
// callers list them up front instead of letting them vanish.
export function subscriptedTargets(model) {
  const allVars = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])];
  return gatherTargets(model).filter(target => {
    const v = allVars.find(x => x.id === target.variableId);
    return v && (Array.isArray(v.subscripts) ? v.subscripts.length > 0 : !!v.subscript);
  });
}

export function compareEmpiricalData(model, result) {
  if (!result?.timeSeries || !result?.timeAxis) return { comparisons: [], summary: null };

  const targets = gatherTargets(model);
  const comparisons = [];

  for (const target of targets) {
    const series = result.timeSeries[target.variableId];
    if (!series) continue;
    // A subscripted series holds one object per step ({ North: 3, … }),
    // which has no single value to compare — skipped, not scored as NaN.
    if (series.some(v => v !== null && typeof v === 'object')) continue;

    const points = target.points.map(p => {
      const simulated = linearInterpolate(result.timeAxis, series, p.time);
      return { time: p.time, observed: p.value, simulated };
    }).filter(p => Number.isFinite(p.observed) && p.simulated !== null);

    if (points.length === 0) continue;

    const observed = points.map(p => p.observed);
    const simulated = points.map(p => p.simulated);
    const metrics = computeMetrics(observed, simulated);
    if (!metrics) continue;

    comparisons.push({
      variableId: target.variableId,
      name: target.name,
      kind: target.kind,
      points,
      ...metrics,
    });
  }

  const summary = comparisons.length > 0
    ? {
        rmse: comparisons.reduce((sum, c) => sum + c.rmse, 0) / comparisons.length,
        mae: comparisons.reduce((sum, c) => sum + c.mae, 0) / comparisons.length,
        mape: comparisons.reduce((sum, c) => sum + c.mape, 0) / comparisons.length,
        count: comparisons.reduce((sum, c) => sum + c.count, 0),
      }
    : null;

  return { comparisons, summary };
}

export default compareEmpiricalData;
