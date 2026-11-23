// Reproduce Run — re-running a stored run and checking it against the
// original.
//
// A run record already carries everything needed to repeat a run exactly:
// an immutable `model_snapshot` of the model as it was at the time, the
// `experiment_config` that was used, the `base_seed`, and the
// `engine_version` that produced it. This module turns that record back
// into an engine config, and compares a fresh run's results against the
// stored ones.
//
// The comparison is deliberately exact. The engine is deterministic for a
// given model, config and seed (mulberry32; there is no Math.random()
// anywhere in src/engine/), so a faithful reproduction on the same engine
// version produces bit-identical numbers. Any difference at all is
// therefore meaningful — most often an engine version change between the
// run and today — which is exactly the answer someone asking "can I trust
// this number?" needs.
//
// Pure module: no DOM, no Supabase, no worker. The worker/UI wiring lives
// in src/ui/execute/ReproduceRunDialog.jsx.

import { ENGINE_VERSION } from './engineVersion.js';

// How many individual differing points to report. A reproduction that
// diverges usually diverges everywhere, so the point is not to list every
// mismatch but to show the worst few and say how many there were.
export const MAX_REPORTED_DIFFERENCES = 10;

// ── Config ─────────────────────────────────────────────────────────────────────

// Rebuilds the engine config for a stored run record.
//
// Deliberately *sparse*: only the keys the record's `experiment_config`
// actually carries are passed, so anything else (startTime, savePer — which
// the engine reads but `experiment_config` does not persist) falls through
// to the model snapshot's own `experimentDefaults`. buildModel() merges
// `{...experimentDefaults, ...config}`, so passing a value the record
// never stored would silently overwrite the snapshot's own setting with a
// default — which is how a reproduction stops matching the original.
//
// The seed comes from `base_seed` (the immutable record of the seed that
// was actually used), not from `experiment_config`, which does not carry
// it.
export function runConfigFromRecord(record) {
  const cfg = (record && record.experiment_config) || {};
  const out = {};

  if (cfg.stopTime != null) out.stopTime = cfg.stopTime;
  if (cfg.dt != null) out.dt = cfg.dt;
  if (cfg.integrationMethod) out.integrationMethod = cfg.integrationMethod;
  if (cfg.warmupPeriod != null) out.warmupPeriod = cfg.warmupPeriod;
  if (cfg.stochasticTerms != null) out.stochasticTerms = !!cfg.stochasticTerms;
  if (cfg.outputVariables) out.outputVariables = cfg.outputVariables;
  if (cfg.timeUnit != null) out.timeUnit = cfg.timeUnit;
  if (cfg.startDate != null) out.startDate = cfg.startDate;
  // A run stopped by the model's rule must reproduce as a stopped run, not
  // run on to stopTime.
  if (cfg.stopWhen != null) out.stopWhen = cfg.stopWhen;

  if (record && record.base_seed != null) out.seed = record.base_seed;

  return out;
}

// ── Comparison ────────────────────────────────────────────────────────────────

// A result's timeSeries is `{ [variableId]: value[] }` — one entry per
// recorded time point. Each entry is either a number (a scalar variable) or
// an object keyed by subscript element (a subscripted variable). This
// normalises a whole series into per-time-point lists of { element, value }
// pairs so the two shapes can be compared with the same code.
function timePointsOf(series) {
  if (!Array.isArray(series)) return [];
  return series.map(point => {
    if (point != null && typeof point === 'object') {
      return Object.keys(point).sort().map(element => ({ element, value: point[element] }));
    }
    return [{ element: null, value: point }];
  });
}

// The scale a difference is measured against: the largest magnitude in the
// stored series. A modeller wants to know "how far off is this, as a
// fraction of the thing itself" — a difference of 0.01 means something
// very different on a series that peaks at 1,000 than on one that peaks at
// 0.01. Falls back to 1 for an all-zero series so the ratio stays finite.
function seriesScale(timePoints) {
  let max = 0;
  for (const point of timePoints) {
    for (const p of point) {
      const v = Math.abs(p.value);
      if (Number.isFinite(v) && v > max) max = v;
    }
  }
  return max > 0 ? max : 1;
}

// Compares one recorded value against its counterpart.
function comparePoint(storedValue, freshValue, scale) {
  const a = storedValue;
  const b = freshValue;

  // NaN in one run and NaN in the other is the *same* outcome — the run
  // reproduced faithfully, broken value and all. (NaN !== NaN, so the
  // ordinary equality check below would call this a difference.)
  if (typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b)) {
    return { equal: true, absDiff: 0, relDiff: 0, stored: a, fresh: b };
  }
  // A STORED run cannot hold NaN or Infinity: results are saved as JSON,
  // which has neither, so they come back as null. A stored null against a
  // fresh non-finite number is therefore the same outcome too — without
  // this, any run that ever produced a NaN could never reproduce exactly.
  if (a === null && typeof b === 'number' && !Number.isFinite(b)) {
    return { equal: true, absDiff: 0, relDiff: 0, stored: a, fresh: b };
  }

  const aNum = typeof a === 'number' && Number.isFinite(a);
  const bNum = typeof b === 'number' && Number.isFinite(b);

  if (!aNum || !bNum) {
    if (a === b) return { equal: true, absDiff: 0, relDiff: 0, stored: a, fresh: b };
    // A value that was there and now isn't (or is NaN against a number) is
    // a difference whose size is the value itself.
    const magnitude = aNum ? Math.abs(a) : (bNum ? Math.abs(b) : 0);
    return { equal: false, absDiff: magnitude, relDiff: magnitude / scale, stored: a, fresh: b };
  }

  if (a === b) return { equal: true, absDiff: 0, relDiff: 0, stored: a, fresh: b };

  const absDiff = Math.abs(b - a);
  return { equal: false, absDiff, relDiff: absDiff / scale, stored: a, fresh: b };
}

/**
 * Compares a stored run's results against a fresh re-run of the same
 * snapshot, config and seed.
 *
 * Returns:
 *   status: 'identical'   — every compared value is bit-identical.
 *   status: 'diverged'    — the re-run produced different numbers.
 *   status: 'incomparable'— there is nothing meaningful to compare
 *                           (no stored results, no fresh results, or no
 *                           shared series). `reason` says why.
 *
 * Along with the status:
 *   seriesCompared   — how many variable series were compared.
 *   seriesDiffering  — how many of them differed at all.
 *   maxAbsDiff       — largest absolute difference found.
 *   maxRelDiff       — largest difference as a fraction of the series' own
 *                      largest magnitude.
 *   worst            — { varId, element, time, stored, fresh, absDiff,
 *                      relDiff } for the single largest relative
 *                      difference, or null when nothing differed.
 *   differences      — up to MAX_REPORTED_DIFFERENCES differing points,
 *                      largest relative difference first.
 *   timeAxisMismatch — true when the two runs recorded a different number
 *                      of points (different DT or save interval).
 */
export function compareRunResults(stored, fresh) {
  const storedSeries = stored && stored.timeSeries;
  const freshSeries = fresh && fresh.timeSeries;

  if (!storedSeries || typeof storedSeries !== 'object') {
    return { status: 'incomparable', reason: 'This run has no stored results to compare against.', seriesCompared: 0, seriesDiffering: 0, maxAbsDiff: 0, maxRelDiff: 0, worst: null, differences: [] };
  }
  if (!freshSeries || typeof freshSeries !== 'object') {
    return { status: 'incomparable', reason: 'The re-run produced no results to compare.', seriesCompared: 0, seriesDiffering: 0, maxAbsDiff: 0, maxRelDiff: 0, worst: null, differences: [] };
  }

  const storedIds = Object.keys(storedSeries);
  const freshIds = new Set(Object.keys(freshSeries));
  const sharedIds = storedIds.filter(id => freshIds.has(id));

  if (sharedIds.length === 0) {
    return {
      status: 'incomparable',
      reason: 'The re-run recorded no variables in common with the original run.',
      seriesCompared: 0, seriesDiffering: 0, maxAbsDiff: 0, maxRelDiff: 0, worst: null, differences: [],
    };
  }

  const storedTimeAxis = Array.isArray(stored.timeAxis) ? stored.timeAxis : [];
  const freshTimeAxis = Array.isArray(fresh.timeAxis) ? fresh.timeAxis : [];

  let seriesCompared = 0;
  let seriesDiffering = 0;
  let maxAbsDiff = 0;
  let maxRelDiff = 0;
  let worst = null;
  const differences = [];

  for (const varId of sharedIds) {
    const storedTP = timePointsOf(storedSeries[varId]);
    const freshTP = timePointsOf(freshSeries[varId]);
    if (storedTP.length === 0 && freshTP.length === 0) continue;

    seriesCompared += 1;
    const scale = seriesScale(storedTP);

    const n = Math.min(storedTP.length, freshTP.length);
    for (let i = 0; i < n; i += 1) {
      const freshByElement = new Map(freshTP[i].map(p => [p.element, p.value]));

      for (const sp of storedTP[i]) {
        // A subscript element the re-run did not record at all (undefined)
        // is a difference, and comparePoint handles it as one.
        const fv = freshByElement.has(sp.element) ? freshByElement.get(sp.element) : undefined;
        const cmp = comparePoint(sp.value, fv, scale);
        if (cmp.equal) continue;

        if (cmp.absDiff > maxAbsDiff) maxAbsDiff = cmp.absDiff;
        if (cmp.relDiff > maxRelDiff) maxRelDiff = cmp.relDiff;

        const time = storedTimeAxis[i] ?? null;
        const entry = {
          varId,
          element: sp.element,
          time,
          stored: cmp.stored,
          fresh: cmp.fresh,
          absDiff: cmp.absDiff,
          relDiff: cmp.relDiff,
        };
        if (!worst || entry.relDiff > worst.relDiff) worst = entry;
        differences.push(entry);
      }
    }
  }

  // Count the differing series separately from the point scan: a series
  // counts as differing if any of its recorded points changed, and the
  // per-series count is what a reader wants ("3 of 12 series moved"),
  // not the raw number of differing points.
  seriesDiffering = sharedIds.filter(id => {
    const sp = timePointsOf(storedSeries[id]);
    const fp = timePointsOf(freshSeries[id]);
    return sp.some((point, i) => {
      const freshByElement = new Map((fp[i] || []).map(p => [p.element, p.value]));
      return point.some(p => {
        const fv = freshByElement.get(p.element);
        return !(p.value === fv) && !(Number.isNaN(p.value) && Number.isNaN(fv));
      });
    });
  }).length;

  differences.sort((a, b) => b.relDiff - a.relDiff);

  return {
    status: differences.length === 0 ? 'identical' : 'diverged',
    seriesCompared,
    seriesDiffering,
    maxAbsDiff,
    maxRelDiff,
    worst,
    differences: differences.slice(0, MAX_REPORTED_DIFFERENCES),
    totalDifferingPoints: differences.length,
    timeAxisMismatch: storedTimeAxis.length !== freshTimeAxis.length,
  };
}

// Whether the engine that would run a reproduction today is the same one
// that produced the stored run. A mismatch does not mean the numbers are
// wrong — it means they are no longer guaranteed to match, which is worth
// saying out loud.
export function engineVersionDiffers(record) {
  if (!record || !record.engine_version) return false;
  return record.engine_version !== ENGINE_VERSION;
}

// A one-line, plain-language summary of a comparison — the sentence a user
// reads first.
export function summarizeComparison(comparison) {
  if (!comparison) return '';
  if (comparison.status === 'incomparable') return comparison.reason || 'The two runs could not be compared.';
  if (comparison.status === 'identical') {
    return `Reproduced exactly — all ${comparison.seriesCompared} recorded series match the original run to the last bit.`;
  }
  const pct = (comparison.maxRelDiff * 100);
  const shown = Number.isFinite(pct) ? pct.toFixed(pct < 0.001 ? 6 : 3) : '?';
  return `Reproduced with differences — ${comparison.seriesDiffering} of ${comparison.seriesCompared} series differ, by up to ${shown}% of their own magnitude.`;
}
