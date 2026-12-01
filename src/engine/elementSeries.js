// One run's series, split per element for a subscripted variable.
//
// The engine records a scalar variable as one number per step and a
// subscripted one as an { [element]: number } object per step (ADR-004), so
// every reader has to decide what to do with that. The app's Results table,
// CSV and statement table each expand it per element; the MCP's digest and
// chart data did too, but its sweep, comparison and Monte Carlo summaries did
// not, and reported a subscripted output as "failed".
//
// This is the one answer: a variable always reads as a list of element
// series, the scalar case being a list of one with `element: null`. The
// element order is the variable's own declared order (the same order the
// Results table and the statement table use), and an empty list means the run
// recorded nothing for that id — callers must keep reporting that as absent
// rather than as zero.
//
// Pure: no React, no DOM, no model mutation, so the MCP bundles it.

import { elementsOfVariable, elementVariableName } from './subscriptUtils.js';

function findVariable(model, id) {
  return [...(model?.stocks || []), ...(model?.flows || []), ...(model?.auxiliaries || []), ...(model?.constants || [])]
    .find(v => v.id === id) || null;
}

// [{ id, name, element, label, units, values }] — one entry per element of a
// subscripted variable, one entry with `element: null` for a scalar, [] when
// the run has no series for this variable.
//
// `label` is "Customers[East]" (the convention tests, goals, reports and the
// statement table already share). `values` is a number per step; a step with
// no value is NaN, so a gap reads as missing rather than as zero.
export function seriesByElement(result, model, variableId) {
  const rows = result?.timeSeries?.[variableId];
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const v = findVariable(model, variableId);
  const name = v?.name || variableId;
  const units = v?.units ?? null;
  const rangeById = Object.fromEntries((model?.subscriptRanges || []).map(r => [r.id, r]));
  // Declared elements win: a run can only record elements the model declares,
  // and this keeps the order the model author wrote them in. Rows of objects
  // for a variable the model no longer carries (a renamed id in a stored run)
  // fall back to the keys the run actually recorded.
  const declared = v ? elementsOfVariable(v, rangeById) : [];
  const recorded = rows[0] && typeof rows[0] === 'object' ? Object.keys(rows[0]) : [];
  const elements = declared.length ? declared : recorded;
  if (elements.length === 0) {
    // Number(), not a typeof guard, so the scalar path behaves exactly as the
    // callers' old `vals.map(Number)` did (a stored null reads as 0, as the
    // engine's own records always have).
    return [{ id: variableId, name, element: null, label: name, units, values: rows.map(Number) }];
  }
  return elements.map(element => ({
    id: variableId,
    name,
    element,
    label: elementVariableName(name, element),
    units,
    values: rows.map(row => (row && typeof row === 'object' ? Number(row[element]) : NaN)),
  }));
}
