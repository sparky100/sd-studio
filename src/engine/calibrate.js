// 4D (FN-12, ADR-035): parameter calibration — search the parameter space
// for the value combination that best fits a model's empirical data.
// Pure — no React/DOM/Supabase; the worker (worker.js) runs this off the
// main thread exactly like runBatch already does.
//
// Nelder-Mead simplex search (nelderMead below) is a generic, derivative-
// free numeric optimiser — no SD-specific knowledge at all, testable on
// any objective function. calibrateModel wraps it with the SD-specific
// plumbing: apply parameter overrides, run the model, score the fit
// against compareEmpiricalData.

import { buildModel } from './index.js';
import { applyOverrides } from './applyOverrides.js';
import { compareEmpiricalData, gatherTargets } from './compareData.js';
import { createPrng } from './distributions.js';

// ── Generic Nelder-Mead simplex search ─────────────────────────────────────
// f: number[] -> number (minimise). x0: initial point (number[]).
// Standard coefficients (Nelder & Mead 1965): reflection alpha=1,
// expansion gamma=2, contraction rho=0.5, shrink sigma=0.5.
// Returns { x, f, evaluations, converged } — converged is false only when
// maxEvaluations was hit before the simplex shrank below `tol`; that's an
// honest "ran out of budget", not a failure, and callers should report it
// as such rather than implying the search found a stable optimum.
export function nelderMead(f, x0, { maxEvaluations = 200, tol = 1e-8, initialStep = 0.1, isCancelled } = {}) {
  const n = x0.length;
  if (n === 0) return { x: [], f: f([]), evaluations: 1, converged: true };

  let evaluations = 0;
  function evaluate(x) {
    evaluations++;
    return f(x);
  }

  // Initial simplex: x0 plus one perturbed point per dimension (the
  // textbook construction) — `initialStep` is a FRACTION of each
  // coordinate's own magnitude (falling back to a small absolute step for
  // a coordinate that starts at exactly 0, which a purely-relative step
  // could never move).
  let simplex = [x0.slice()];
  for (let i = 0; i < n; i++) {
    const point = x0.slice();
    const delta = point[i] !== 0 ? point[i] * initialStep : initialStep;
    point[i] += delta;
    simplex.push(point);
  }
  let values = simplex.map(evaluate);

  function centroid(excludeIdx) {
    const c = new Array(n).fill(0);
    for (let i = 0; i < simplex.length; i++) {
      if (i === excludeIdx) continue;
      for (let j = 0; j < n; j++) c[j] += simplex[i][j];
    }
    return c.map(v => v / n);
  }
  const lerp = (a, b, t) => a.map((v, i) => v + t * (b[i] - v));

  let converged = false;
  while (evaluations < maxEvaluations) {
    if (isCancelled?.()) break;

    // Sort by value (best first) — indices, not a destructive sort of two
    // parallel arrays, so simplex/values stay aligned.
    const order = values.map((v, i) => i).sort((a, b) => values[a] - values[b]);
    simplex = order.map(i => simplex[i]);
    values = order.map(i => values[i]);

    const worstIdx = n;
    const spread = Math.max(...values.map(v => Math.abs(v - values[0])));
    if (spread < tol) { converged = true; break; }

    const c = centroid(worstIdx);
    const reflected = lerp(c, simplex[worstIdx], -1); // c + 1*(c - worst)
    const reflectedVal = evaluate(reflected);

    if (reflectedVal < values[0]) {
      // Better than the best — try expanding further in that direction.
      const expanded = lerp(c, simplex[worstIdx], -2);
      const expandedVal = evaluate(expanded);
      if (expandedVal < reflectedVal) { simplex[worstIdx] = expanded; values[worstIdx] = expandedVal; }
      else { simplex[worstIdx] = reflected; values[worstIdx] = reflectedVal; }
    } else if (reflectedVal < values[n - 1]) {
      // Better than the second-worst — keep the reflection.
      simplex[worstIdx] = reflected; values[worstIdx] = reflectedVal;
    } else {
      // Contract — inside if reflection didn't even beat the worst, outside otherwise.
      const contracted = reflectedVal < values[worstIdx]
        ? lerp(c, simplex[worstIdx], -0.5)
        : lerp(c, simplex[worstIdx], 0.5);
      const contractedVal = evaluate(contracted);
      if (contractedVal < Math.min(reflectedVal, values[worstIdx])) {
        simplex[worstIdx] = contracted; values[worstIdx] = contractedVal;
      } else {
        // Shrink the whole simplex toward the best point.
        for (let i = 1; i < simplex.length; i++) {
          simplex[i] = lerp(simplex[0], simplex[i], 0.5);
          values[i] = evaluate(simplex[i]);
        }
      }
    }
  }

  const bestIdx = values.indexOf(Math.min(...values));
  return { x: simplex[bestIdx], f: values[bestIdx], evaluations, converged };
}

// ── SD-specific payoff ──────────────────────────────────────────────────────
// Weighted sum of per-target NORMALISED rmse — normalised by each target's
// OWN observed value range, so a target in the thousands doesn't drown one
// in fractions (compareEmpiricalData's own `summary.rmse` averages RAW
// rmse's across targets, which is exactly this problem — fine for
// reporting fit quality, wrong as a single scalar to minimise). A target
// with zero observed spread (every data point identical) falls back to
// raw rmse rather than dividing by zero.
export function computeCalibrationPayoff(comparisons) {
  if (!comparisons || comparisons.length === 0) return Infinity;
  let total = 0;
  for (const c of comparisons) {
    let min = Infinity, max = -Infinity;
    for (const p of c.points) { if (p.observed < min) min = p.observed; if (p.observed > max) max = p.observed; }
    const range = max - min;
    total += range > 0 ? c.rmse / range : c.rmse;
  }
  return total / comparisons.length;
}

// Reflects a value back into [min, max] rather than a flat clamp — a flat
// clamp gives Nelder-Mead's simplex a zero-gradient plateau outside bounds
// (nothing to follow back toward the feasible region); reflection keeps a
// usable gradient right up to and past the boundary. Repeats for the rare
// case a single reflection still overshoots (a huge simplex jump), then
// hard-clamps as a backstop so the result is always exactly in range.
function reflectIntoBounds(value, min, max) {
  if (max <= min) return min;
  let v = value;
  let guard = 0;
  while ((v < min || v > max) && guard++ < 20) {
    if (v < min) v = min + (min - v);
    else if (v > max) v = max - (v - max);
  }
  return Math.min(max, Math.max(min, v));
}

// paramSpecs: [{ id, min, max }] — `id` an applyOverrides override key
// (plain 'c1' or per-element 'c1::North'). Bounds are REQUIRED here (the
// caller — the UI panel — defaults to ±10x the current value when a
// constant carries no min/max of its own, per the plan; this function
// itself never guesses a bound).
//
// options: { maxEvaluations = 500, restarts = 3, seed = 42, onProgress,
//   isCancelled } — restarts are jittered around each parameter's midpoint
// (first restart uses the exact midpoint, deterministic; later ones jitter
// via a seeded PRNG so the same seed always reproduces the same search,
// same reproducibility guarantee monteCarlo.js's own runs give).
//
// Returns { bestParams: {id: value}, payoff, comparisons, evaluations,
//   converged, subscriptedTargetsSkipped } — comparisons is the WINNING
// run's compareEmpiricalData().comparisons, for the UI's before/after
// display. `converged` is honest: false means the evaluation budget ran
// out before the simplex actually settled, not that a good fit wasn't
// found — report that state to the user rather than silently implying
// success either way.
export function calibrateModel(model, paramSpecs, config, options = {}) {
  const { maxEvaluations = 500, restarts = 3, seed = 42, onProgress, isCancelled } = options;

  if (paramSpecs.length === 0) {
    return { bestParams: {}, payoff: Infinity, comparisons: [], evaluations: 0, converged: false, subscriptedTargetsSkipped: [] };
  }

  // Known caveat (documented, not silently swallowed): compareEmpiricalData
  // gathers targets from evidence/reference-mode backing links regardless
  // of whether the target variable is subscripted, but its own
  // linearInterpolate assumes a numeric series — a subscripted (object-
  // valued) series' points fail the `Number.isFinite(p.simulated)` filter
  // and quietly drop out with zero contribution to the payoff, which would
  // otherwise look like "this target fits perfectly" when it was never
  // scored at all. Detect and report those separately instead.
  const allVars = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])];
  const subscriptedTargetsSkipped = gatherTargets(model)
    .filter(target => {
      const v = allVars.find(x => x.id === target.variableId);
      return v && (Array.isArray(v.subscripts) ? v.subscripts.length > 0 : !!v.subscript);
    })
    .map(target => target.name);

  const rng = createPrng(seed);
  let evaluationsUsed = 0;
  let best = null; // { rawX, clamped, payoff, comparisons }

  function evaluate(rawX) {
    const clamped = rawX.map((v, i) => reflectIntoBounds(v, paramSpecs[i].min, paramSpecs[i].max));
    const overrides = Object.fromEntries(paramSpecs.map((p, i) => [p.id, clamped[i]]));
    const { model: overriddenModel } = applyOverrides(model, overrides);
    let payoff = Infinity, comparisons = [];
    try {
      const result = buildModel(overriddenModel, config).run();
      comparisons = compareEmpiricalData(model, result).comparisons;
      payoff = computeCalibrationPayoff(comparisons);
    } catch {
      payoff = Infinity; // an infeasible/erroring parameter combination is simply a bad point, not a crash
    }
    evaluationsUsed++;
    onProgress?.(evaluationsUsed, maxEvaluations, best?.payoff ?? Infinity);
    if (!best || payoff < best.payoff) best = { rawX: rawX.slice(), clamped, payoff, comparisons };
    return payoff;
  }

  const evalBudgetPerRestart = Math.max(1, Math.floor(maxEvaluations / restarts));
  let converged = false;
  for (let r = 0; r < restarts && evaluationsUsed < maxEvaluations; r++) {
    if (isCancelled?.()) break;
    const x0 = paramSpecs.map(p => {
      const mid = (p.min + p.max) / 2;
      if (r === 0) return mid; // first restart: exact midpoint, deterministic regardless of seed
      return mid + (rng() - 0.5) * (p.max - p.min) * 0.5;
    });
    const remaining = maxEvaluations - evaluationsUsed;
    const budget = Math.min(evalBudgetPerRestart, remaining);
    if (budget <= 0) break;
    const runResult = nelderMead(evaluate, x0, { maxEvaluations: budget, isCancelled });
    if (runResult.converged) converged = true;
  }

  if (!best) return { bestParams: {}, payoff: Infinity, comparisons: [], evaluations: evaluationsUsed, converged: false, subscriptedTargetsSkipped };

  return {
    bestParams: Object.fromEntries(paramSpecs.map((p, i) => [p.id, best.clamped[i]])),
    payoff: best.payoff,
    comparisons: best.comparisons,
    evaluations: evaluationsUsed,
    converged,
    subscriptedTargetsSkipped,
  };
}
