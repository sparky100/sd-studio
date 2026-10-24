// 4E (FN-15): the extreme-conditions battery — Sterman's standard structural
// validation ritual, automated. For each selected constant, run the model
// twice: forced to zero, and forced to an extreme (that constant's own
// saved `max`, else 10x its current value, falling back to 1 when the
// current value is exactly zero — 10x zero is a zero-width, meaningless
// "extreme", same convention CalibrationPanel's default bounds use). A
// structurally sound model should behave sensibly at these edges — finite
// output, no unintended protective clamp, no failed assertion — even where
// the extreme value itself is economically implausible; a case that blows
// up (or a division that throws outright) is a structural finding about the
// model, not something to be tuned away.
//
// Pure engine-layer functions only — no React, no goals model. The UI panel
// composes these with GoalsPanel's evaluateGoalsAcrossRuns (assertion
// checks) on top of the same runBatch output; that composition deliberately
// stays out of this file so the engine layer never imports from ui/.

import { applyOverrides } from './applyOverrides.js';
import { buildSubModelHarness } from './subModelHarness.js';
import { defaultDrivers } from './subModelTests.js';

const DEFAULT_EXTREME_MULTIPLIER = 10;

// value: the constant's current value; max: its own saved max, if any
// (nullable — most constants have none).
export function extremeValueFor(value, max) {
  if (typeof max === 'number' && Number.isFinite(max)) return max;
  const v = Number(value) || 0;
  if (v === 0) return 1;
  return v * DEFAULT_EXTREME_MULTIPLIER;
}

// variables: a subset of listOverridableVariables(modelJson)'s output,
// filtered by the caller to kind === 'constant' (a stock's initial
// condition isn't a "parameter" in Sterman's sense, and isn't in scope
// here — same filter CalibrationPanel applies to its own parameter list).
//
// Returns { runs, cases }: `runs` is runBatch-ready ([{label, modelJson,
// config}]); `cases` is the same length and order, carrying the structured
// metadata (variableId, variableName, edge, value) the UI's result matrix
// needs — kept separate from the display label so nothing has to be parsed
// back out of text.
export function buildExtremeConditionsRuns(modelJson, config, variables) {
  const runs = [];
  const cases = [];
  const constantById = Object.fromEntries((modelJson.constants || []).map(c => [c.id, c]));

  for (const v of variables) {
    const baseConstant = constantById[v.baseId];
    const extreme = extremeValueFor(v.value, baseConstant?.max);

    for (const [edge, value] of [['zero', 0], ['extreme', extreme]]) {
      const label = `${v.name} = ${value} (${edge})`;
      runs.push({ label, modelJson: applyOverrides(modelJson, { [v.id]: value }).model, config });
      cases.push({ variableId: v.id, variableName: v.name, edge, value, label });
    }
  }

  return { runs, cases };
}

// ADR-042 Phase 2: the same battery on a sub-model run on its own. Its
// input ports are the parameters: each is pushed to zero and to an extreme
// (ten times the value it is driven at, or 1 when that is zero) while the
// others stay at their base drivers. `drivers` are the base drivers by
// input port id (default: defaultDrivers, constants at their source's
// value). Returns the same { runs, cases } shape as above, so
// analyzeExtremeConditionsResults applies unchanged (a case's variableId
// and variableName are the port's), or { ok: false, reason, message } when
// there is no harness to build.
export function buildSubModelExtremeConditionsRuns(model, subModelId, config, drivers) {
  const base = { ...defaultDrivers(model, subModelId), ...(drivers || {}) };
  const first = buildSubModelHarness(model, subModelId, base);
  if (!first.ok) return first;
  const runs = [];
  const cases = [];
  for (const input of first.inputs.filter(i => !i.boundaryFlow)) {
    const driver = base[input.id];
    const baseValue = driver?.kind === 'constant' ? Number(driver.value) : 0;
    for (const [edge, value] of [['zero', 0], ['extreme', extremeValueFor(baseValue, null)]]) {
      const harness = buildSubModelHarness(model, subModelId, { ...base, [input.id]: { kind: 'constant', value } });
      const label = `${input.name} = ${value} (${edge})`;
      runs.push({ label, modelJson: harness.model, config });
      cases.push({ variableId: input.id, variableName: input.name, edge, value, label });
    }
  }
  return { ok: true, runs, cases, unbound: first.unbound };
}

function seriesHasNonFinite(series) {
  for (const v of series) {
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) return true;
    } else if (v && typeof v === 'object') {
      for (const el of Object.values(v)) {
        if (typeof el === 'number' && !Number.isFinite(el)) return true;
      }
    }
  }
  return false;
}

// The engine's own nonNegative-stock clamp pushes one of these two exact
// warning strings (integrator.js) when a protected stock hits its floor —
// matched loosely enough to survive either wording, never on the unrelated
// uniflow-clamp warning (which fires on ordinary healthy runs too, so
// including it here would drown real findings in noise).
const NON_NEGATIVE_WARNING = /nonNegative|non-negative, conservation-safe/i;

// Pure post-pass over runBatch's own [{label, result, error}] output,
// zipped positionally with `cases` (runBatch preserves input order 1:1,
// same length). Per case, flags what Sterman's ritual asks for
// structurally; the caller layers goal-assertion checks
// (evaluateGoalsAcrossRuns) on top of this same runBatch output separately.
//  - error: the run failed outright (runBatch's own error slot) — e.g. a
//    bare division that hit exactly zero
//  - nonFinite: any NaN/Infinity anywhere in any output series — a
//    structural blow-up even in a run that technically "succeeded"
//  - nonNegativeViolation: the engine's own nonNegative-stock clamp fired
//    for this run — the parameter pushed a protected stock to a boundary
//    it isn't supposed to cross under normal operation
export function analyzeExtremeConditionsResults(cases, runResults) {
  return cases.map((c, i) => {
    const r = runResults[i];
    if (!r || r.error) {
      return { ...c, error: (r && r.error) || 'no result', nonFinite: false, nonNegativeViolation: false, result: null };
    }
    const series = Object.values(r.result.timeSeries || {});
    const nonFinite = series.some(seriesHasNonFinite);
    const nonNegativeViolation = (r.result.warnings || []).some(w => NON_NEGATIVE_WARNING.test(w));
    return { ...c, error: null, nonFinite, nonNegativeViolation, result: r.result };
  });
}
