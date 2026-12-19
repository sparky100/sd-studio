// Pure goal/assertion evaluation — no React/DOM/Supabase. Moved out of
// ui/execute/GoalsPanel.jsx (4I/FN-29) so llm/prompts.js can ground the AI
// prompts in the SAME goal outcomes the Goals panel shows, without an
// engine-or-llm module ever importing from src/ui/ (the layering this
// codebase's src/llm/ has consistently kept — it imports from engine/,
// shared/, db/, never ui/). GoalsPanel.jsx re-exports these unchanged so
// every existing import site (ExecutePanel.jsx, RealityChecksPanel.jsx,
// ResultsSummaryPanel.jsx, the GoalsPanel test suite) keeps working exactly
// as before — this is a pure relocation, not a behaviour change.

// Whitelisted comparison operators — never eval()/new Function() user data.
// `goals` lives inside the freeform model_json blob and is writable directly
// via the DB layer, so it cannot be trusted just because the UI only offers
// these five choices in a <select>.
export const COMPARATORS = {
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b,
  '>': (a, b) => a > b,
  '>=': (a, b) => a >= b,
  '=': (a, b) => a === b,
};

// The metrics a goal may use, in the order the authoring prompts list them.
// Every prompt that asks an AI for a goal (Describe, Interview, the prompt
// pack) builds its list from here, and evaluateGoals reports any other
// metric as not evaluated rather than reading it as "final value".
export const GOAL_METRICS = ['always', 'never', 'stock final value', 'stock peak', 'stock mean', 'auxiliary final', 'flow mean'];
export const GOAL_OPERATORS = ['<', '<=', '=', '>=', '>'];

// 4E (FN-15): `always`/`never` assertion goals — the condition is checked
// at EVERY recorded step (not just a single summary statistic like
// final/mean/peak), returning the first violating time (and, for a
// subscripted variable, the first violating element too — evaluated per
// element since one region drifting out of bounds shouldn't be averaged
// away by the others). 'always' fails on the first step the condition does
// NOT hold; 'never' fails on the first step it DOES hold (the direct way
// to assert "this condition must never occur" — there's no clean
// always-phrasing for that using this operator set, which has no `!=`).
//
// A goal may name one element (`element: "East"`). Then only that element
// is checked; without one, every element is checked and the first
// violation names the element it occurred in.
function evaluateAssertion(g, series, timeAxis) {
  const isAlways = g.metric === 'always';
  const compare = COMPARATORS[g.operator];
  const target = Number(g.target);
  if (!compare || Number.isNaN(target)) return { actual: null, pass: false, evaluated: true, violatedAt: null, violatedElement: null };

  const element = g.element || null;
  const sample = series.find(v => v !== undefined && v !== null);
  const isObjectValued = sample !== undefined && typeof sample === 'object';

  // A goal pinned to an element the run does not carry (renamed or
  // removed) is a stale goal, not a violated one.
  const hasElement = !element || (isObjectValued
    && series.some(row => row && typeof row === 'object' && Object.prototype.hasOwnProperty.call(row, element)));
  if (!hasElement) return { actual: null, pass: false, evaluated: false, elementMissing: true, violatedAt: null, violatedElement: null };

  function checkValue(v, time, which) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return null;
    const holds = compare(v, target);
    const violates = isAlways ? !holds : holds;
    return violates ? { actual: v, pass: false, evaluated: true, violatedAt: time, violatedElement: which } : null;
  }

  for (let i = 0; i < series.length; i++) {
    const row = series[i];
    const time = timeAxis?.[i];
    if (isObjectValued) {
      if (!row || typeof row !== 'object') continue;
      if (element) {
        const violation = checkValue(row[element], time, element);
        if (violation) return violation;
      } else {
        for (const [which, v] of Object.entries(row)) {
          const violation = checkValue(v, time, which);
          if (violation) return violation;
        }
      }
    } else {
      const violation = checkValue(row, time, null);
      if (violation) return violation;
    }
  }
  return { actual: null, pass: true, evaluated: true, violatedAt: null, violatedElement: null };
}

// The series a summary metric is read from, or why it has none. A scalar
// series is itself. A subscripted series needs an element; without one
// there is no single value, and with an absent one the goal is stale.
function metricSeries(series, element) {
  const objectValued = series.some(v => v !== null && typeof v === 'object');
  if (!objectValued) {
    return element ? { values: null, elementMissing: true } : { values: series };
  }
  if (!element) return { values: null, subscripted: true };
  const present = series.some(row => row && typeof row === 'object' && Object.prototype.hasOwnProperty.call(row, element));
  if (!present) return { values: null, elementMissing: true };
  return { values: series.map(row => (row && typeof row === 'object' ? row[element] : undefined)) };
}

// Pure function: evaluate goal conditions against simulation results.
// Exported so ExecutePanel can compute `goalsEval` once (from `displayResult`)
// and pass it down alongside `model`/`onChange`.
export function evaluateGoals(goals, result, model) {
  if (!goals || !result) return [];
  return goals.map(g => {
    const series = result.timeSeries[g.variableId];
    if (!series || series.length === 0) return { ...g, actual: null, pass: false, evaluated: false };
    // A metric this evaluator does not know (an AI wrote "max" or "final")
    // is not scored: reading it as "final value" gave a confident wrong answer.
    if (!GOAL_METRICS.includes(g.metric)) return { ...g, actual: null, pass: false, evaluated: false, unknownMetric: true };

    if (g.metric === 'always' || g.metric === 'never') {
      return { ...g, ...evaluateAssertion(g, series, result.timeAxis) };
    }

    const { values, subscripted, elementMissing } = metricSeries(series, g.element || null);
    if (elementMissing) return { ...g, actual: null, pass: false, evaluated: false, elementMissing: true };
    if (subscripted) return { ...g, actual: null, pass: false, evaluated: false, subscripted: true };

    let actual;
    if (g.metric === 'stock final value' || g.metric === 'auxiliary final') actual = values.at(-1);
    else if (g.metric === 'stock mean' || g.metric === 'flow mean') actual = values.reduce((a, b) => a + b, 0) / values.length;
    // Not Math.max(...series): spreading a long time series as call
    // arguments blows V8's call-stack limit past roughly 100k elements.
    else actual = values.reduce((a, b) => Math.max(a, b), -Infinity); // 'stock peak'

    const compare = COMPARATORS[g.operator];
    const target = Number(g.target);
    if (!compare || typeof actual !== 'number' || Number.isNaN(target)) return { ...g, actual, pass: false, evaluated: true };
    return { ...g, actual, pass: compare(actual, target), evaluated: true };
  });
}

// 4E: assertions must hold across a BATCH of runs too (a scenario/
// sensitivity sweep), not just the single displayed run — a swept run that
// violates an assertion needs to be flagged in ITS results, not silently
// treated the same as one that never got checked. Pure post-pass over
// runBatch's own output shape ([{ label, result, error }]); the engine
// itself stays untouched, evaluation lives entirely in this shared helper.
// Returns the same array shape with `goalsEval` added per entry (an error
// entry — no `result` — gets `goalsEval: []`, nothing to evaluate against).
export function evaluateGoalsAcrossRuns(goals, runResults, model) {
  if (!goals || goals.length === 0) return runResults.map(r => ({ ...r, goalsEval: [] }));
  return runResults.map(r => ({ ...r, goalsEval: r.result ? evaluateGoals(goals, r.result, model) : [] }));
}
