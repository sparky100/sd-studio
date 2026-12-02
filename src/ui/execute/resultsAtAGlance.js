// The "At a glance" block's data: the curated headline figures at the end of
// the run, and the goal rows. Pure, so the numbers can be tested without a
// browser and the component stays a rendering layer.
//
// Headline figures follow the SEGMENT scope the charts are using. A model with
// East and West charted separately shows East's and West's final values;
// "All segments" shows the combined figure buildAggregateSeries computed. So
// the quick read and the line beside it cannot disagree.

import { formatGoalValue, formatMetricNumber } from '../shared/charts/formatValue.js';
import { seriesValueAt } from './resultsSeries.js';

export function unitsForVariable(model, id) {
  const v = [...(model?.stocks || []), ...(model?.flows || []), ...(model?.auxiliaries || [])]
    .find(x => x.id === id);
  return v?.units ?? v?.outputUnits;
}

// The series the headline strip shows. The author's curated output variables
// come first; with none curated, the stocks (the same fallback the published
// page uses). Either way the list is already segment-scoped by the caller.
export function headlineSeriesFor(seriesList, model, outputVariables) {
  const list = seriesList || [];
  if (Array.isArray(outputVariables) && outputVariables.length > 0) {
    const keep = new Set(outputVariables);
    return list.filter(s => keep.has(s.id));
  }
  const stocks = new Set((model?.stocks || []).map(s => s.id));
  return list.filter(s => stocks.has(s.id));
}

// The last finite value of a series. A missing element at the final stored
// step (a consolidated line with no present elements) falls back to the last
// step that did have one, rather than claiming the run ended empty.
export function finalValueOf(result, series) {
  const steps = result?.timeAxis?.length || 0;
  for (let i = steps - 1; i >= 0; i--) {
    const v = seriesValueAt(result, series, i);
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return null;
}

export function headlineRowsFor(result, seriesList) {
  if (!result) return [];
  return (seriesList || []).map(s => ({
    key: s.key,
    label: s.label,
    unit: s.unit,
    value: finalValueOf(result, s),
  }));
}

// The values that go on the cards and in their hover titles. The card uses the
// same compact ladder as the chart axis and the old metric cards ("202.3B");
// the hover title keeps the exact figure and units ("£202,281,871,053/year"),
// so the short form is not the only number available.
export function headlineValueText(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return formatMetricNumber(value);
}

export function headlineExactText(value, unit) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return formatGoalValue(value, unit);
}

export function isAssertionGoal(goal) {
  return goal?.metric === 'always' || goal?.metric === 'never';
}

// "≥ 5.0%" / "< 1,200 GW": the comparison the goal states. The unit comes from
// the goal's variable, so an actual and its target read on the same scale.
export function goalConditionText(goal, units) {
  const target = Number(goal?.target);
  const text = goal?.target !== '' && goal?.target != null && Number.isFinite(target)
    ? formatGoalValue(target, units)
    : String(goal?.target ?? '');
  return `${goal?.operator || ''} ${text}`.trim();
}

export function goalActualText(goal, units) {
  if (isAssertionGoal(goal)) return '';
  if (typeof goal?.actual !== 'number' || !Number.isFinite(goal.actual)) return '—';
  return formatGoalValue(goal.actual, units);
}

// Why a goal could not be checked. `evaluated: false` is a gap in the check,
// not a failed goal — the same distinction the published page makes.
export function goalNotCheckedReason(goal) {
  if (!goal || goal.evaluated !== false) return '';
  if (goal.elementMissing) return 'that element is not in this run';
  if (goal.subscripted) return 'choose one element for a summary goal';
  return 'not checked';
}
