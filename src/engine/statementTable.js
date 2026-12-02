// The financial table: the modeller's output sections as rows, reporting
// periods as columns.
//
// This is a different question from the results charts. A chart answers "how
// did this behave"; a statement answers "what was each line in each period".
// The arithmetic is therefore not a detail — it is the whole feature:
//
//   - a rate (units with a time unit in the denominator: £/year, accounts/year)
//     is INTEGRATED over the period, so a weekly model's 52 values become one
//     year's total rather than 52× it;
//   - a level (a stock, £, accounts, anything without a denominator) takes the
//     value at the END of the period;
//   - a per-unit figure (£/MWh, £/account, a dimensionless ratio) is a MEAN,
//     because adding or taking the last one of a ratio is meaningless.
//
// Every row carries its rule, so a reader can check it instead of trusting it.
//
// Pure: no React, no DOM. The panel and, later, the exports all read this.

import { canonicalTimeSymbol } from './units.js';
import { dateForTime, isCalendarModeEnabled, dayCountForTime } from './calendarTime.js';
import { buildOutputSections } from './outputGroups.js';

const TIME_WORDS = ['year', 'years', 'month', 'months', 'week', 'weeks', 'day', 'days', 'quarter', 'quarters', 'hour', 'hours', 'minute', 'minutes', 'second', 'seconds'];

// canonicalTimeSymbol() canonicalises ANY symbol ('MWh' → 'MWh'), so it cannot
// be used as a test on its own — a price in £/MWh would look like a rate. The
// set is built from the time words instead.
const TIME_SYMBOLS = new Set(TIME_WORDS.map(w => canonicalTimeSymbol(w)));

function isTimeUnitToken(token) {
  const t = String(token || '').trim().toLowerCase();
  if (!t) return false;
  if (TIME_WORDS.includes(t)) return true;
  const canonical = canonicalTimeSymbol(t);
  return Boolean(canonical) && TIME_SYMBOLS.has(canonical);
}

// The aggregation rule for a row, from its units. Deliberately conservative:
// when the units cannot be read, the value is treated as a level (a level is
// the safer wrong answer than a sum).
export function ruleForUnits(units) {
  const text = String(units || '').trim();
  if (!text) return 'end';
  const parts = text.split('/').map(s => s.trim()).filter(Boolean);
  if (parts.length > 1 && parts.slice(1).some(isTimeUnitToken)) return 'integral';
  if (parts.length > 1) return 'mean';
  // A bare time unit as the whole unit (e.g. "years") is a duration, not a
  // stock: the last value is the right reading, so it stays a level.
  return 'end';
}

// The rule for combining segments (subscript elements) into one line. A
// different question from ruleForUnits, which is about time: a price is read
// at period end over time, but across segments it is averaged, not added.
// Levels and rates add up (population, £/year); per-unit figures, ratios and
// durations are averaged. A line with no units is treated as a level and
// summed — the common case for a segmented stock or flow — and money or a
// count with no denominator sums for the same reason.
export function aggregateRuleForUnits(units) {
  const text = String(units || '').trim();
  if (!text) return 'sum';
  if (/^(%|percent|percentage|dmnl|dimensionless|ratio|1)$/i.test(text)) return 'mean';
  const parts = text.split('/').map(s => s.trim()).filter(Boolean);
  if (parts.length > 1 && parts.slice(1).some(isTimeUnitToken)) return 'sum';
  if (parts.length > 1) return 'mean';
  if (isTimeUnitToken(text)) return 'mean';
  return 'sum';
}

// The time unit a rate is expressed in: £/year → 'years', MWh/month → 'months'.
// null when the units are not a rate.
export function rateTimeUnitOf(units) {
  const parts = String(units || '').split('/').map(s => s.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  for (const token of parts.slice(1)) {
    const t = token.toLowerCase();
    if (TIME_WORDS.includes(t)) return t.endsWith('s') ? t : `${t}s`;
  }
  return null;
}

const RULE_LABELS = {
  integral: 'sum over the period',
  end: 'value at period end',
  mean: 'average over the period',
};

// The periods a table can be built in. Calendar periods need a Start Date and
// a real time unit; without them the run is sliced evenly.
export function periodChoices(model) {
  return isCalendarModeEnabled(model?.experimentDefaults || {})
    ? ['year', 'quarter', 'month']
    : ['slices'];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function calendarPeriods(model, result) {
  const ed = model?.experimentDefaults || {};
  const dates = result.timeAxis.map(t => dateForTime(ed.startDate, t, ed.timeUnit));
  if (dates.some(d => !d)) return null;
  return dates;
}

function calendarColumns(model, result, unit) {
  const dates = calendarPeriods(model, result);
  if (!dates) return null;
  const byKey = new Map();
  dates.forEach((d, index) => {
    const key = unit === 'year' ? String(d.year())
      : unit === 'quarter' ? `${d.year()}-Q${Math.floor(d.month() / 3) + 1}`
        : `${d.year()}-${String(d.month() + 1).padStart(2, '0')}`;
    const label = unit === 'year' ? String(d.year())
      : unit === 'quarter' ? `Q${Math.floor(d.month() / 3) + 1} ${d.year()}`
        : `${MONTHS[d.month()]} ${d.year()}`;
    if (!byKey.has(key)) {
      const start = unit === 'year' ? d.startOf('year')
        : unit === 'quarter' ? d.startOf('month').subtract(d.month() % 3, 'month')
          : d.startOf('month');
      const end = unit === 'year' ? d.endOf('year')
        : unit === 'quarter' ? start.add(3, 'month').subtract(1, 'day')
          : d.endOf('month');
      byKey.set(key, { key, label, start, end, indices: [] });
    }
    byKey.get(key).indices.push(index);
  });
  const columns = [...byKey.values()].sort((a, b) => a.start.valueOf() - b.start.valueOf());
  for (const column of columns) {
    const first = dates[column.indices[0]];
    const lastIndex = column.indices[column.indices.length - 1];
    const last = dates[lastIndex];
    // A step stands for the time until the next one, so the period is covered
    // up to the end of its last step, not to the start of it — otherwise a
    // monthly series would make every full year look 8% short.
    const previous = lastIndex > 0 ? dates[lastIndex - 1] : last;
    const stepMs = last.valueOf() - previous.valueOf();
    const span = column.end.valueOf() - column.start.valueOf();
    const covered = (last.valueOf() + stepMs) - first.valueOf();
    // A run that starts in October has a first "year" of three months, and a
    // run that ends in November a last year of eleven. Say so rather than
    // letting a reader compare them with a full year.
    column.short = span > 0 && covered < span * 0.98;
    column.coveredFrom = first.format('D MMM YYYY');
    column.coveredTo = last.format('D MMM YYYY');
  }
  return columns;
}

function sliceColumns(result, slices) {
  const axis = result.timeAxis;
  if (!axis.length) return [];
  const first = axis[0];
  const last = axis[axis.length - 1];
  const n = Math.max(1, Math.min(24, Math.round(slices) || 10));
  const width = (last - first) / n;
  const columns = [];
  for (let k = 0; k < n; k++) {
    const start = first + k * width;
    const end = k === n - 1 ? last : first + (k + 1) * width;
    columns.push({
      key: `slice-${k + 1}`,
      label: `${round(start)}–${round(end)}`,
      startValue: start,
      endValue: end,
      indices: [],
      short: false,
    });
  }
  axis.forEach((t, index) => {
    const k = width > 0 ? Math.min(n - 1, Math.floor((t - first) / width)) : 0;
    columns[k].indices.push(index);
  });
  return columns;
}

function round(v) {
  return Number.isInteger(v) ? String(v) : String(Number(v.toFixed(2)));
}

function indexColumns(result, columns) {
  // Calendar columns already carry their indices; slices do too.
  return columns.filter(c => c.indices.length > 0);
}

// Series for one variable, per element. `result.timeSeries[id]` is either a
// number array or an array of {element: value} objects.
function seriesFor(result, id) {
  const raw = result?.timeSeries?.[id];
  if (!Array.isArray(raw)) return [];
  const head = raw.find(v => v !== null && v !== undefined);
  if (head && typeof head === 'object' && !Array.isArray(head)) {
    return Object.keys(head).map(element => ({
      element,
      values: raw.map(row => (row && typeof row === 'object' ? Number(row[element]) : NaN)),
    }));
  }
  return [{ element: null, values: raw.map(v => Number(v)) }];
}

// One line for a subscripted variable, its elements combined step by step.
// A missing element at a step is left out of that step's total rather than
// turning the line into NaN.
function combineSegments(series, units) {
  if (series.length <= 1) return series;
  const rule = aggregateRuleForUnits(units);
  const values = series[0].values.map((_, i) => {
    const present = series.map(s => s.values[i]).filter(Number.isFinite);
    if (present.length === 0) return NaN;
    const total = present.reduce((sum, v) => sum + v, 0);
    return rule === 'mean' ? total / present.length : total;
  });
  return [{ element: null, values, aggregate: true, aggregateRule: rule }];
}

function aggregate(values, indices, rule, axis, factor = 1) {
  const picked = indices.filter(i => Number.isFinite(values[i]));
  if (picked.length === 0) return null;
  if (rule === 'integral') {
    // Stored-step integration: value × the time it applies for, never
    // interpolating across a gap. The factor converts the rate's time unit
    // into the model's: £/year in a model stepped in days is multiplied by
    // 1/365.25, so a year's revenue is the annual figure, not 365 days of it.
    let total = 0;
    for (let k = 0; k < picked.length; k++) {
      const i = picked[k];
      const next = picked[k + 1];
      const span = next !== undefined
        ? axis[next] - axis[i]
        : (i > 0 ? axis[i] - axis[i - 1] : (axis[1] ?? axis[0]) - axis[0]);
      total += values[i] * Math.max(0, span);
    }
    return total * factor;
  }
  if (rule === 'mean') {
    return picked.reduce((sum, i) => sum + values[i], 0) / picked.length;
  }
  const lastIndex = picked[picked.length - 1];
  return values[lastIndex];
}

/**
 * Build the table.
 *
 * @param model   the model (sections come from model.outputGroups)
 * @param result  a run result ({ timeAxis, timeSeries })
 * @param options { period: 'year'|'quarter'|'month'|'slices', slices: number,
 *                  sectionIds: string[]|null, onlyVariableIds: string[]|null,
 *                  element: string, aggregate: boolean }
 *                  — sectionIds null/omitted = all; element keeps only that
 *                  segment (plus whole-variable lines); aggregate replaces a
 *                  subscripted variable's element rows with one combined row.
 */
export function buildStatement(model, result, options = {}) {
  if (!result?.timeAxis?.length) {
    return { columns: [], rows: [], warnings: [], period: options.period || 'year', choices: periodChoices(model), sections: [] };
  }

  const ed = model?.experimentDefaults || {};
  const calendar = isCalendarModeEnabled(ed);
  const choices = periodChoices(model);
  const requested = options.period && choices.includes(options.period) ? options.period : choices[0];
  // How long one unit of the model's own time is, in days — the bridge between
  // a rate's time unit and the integration step. Null for an undated model,
  // where no conversion is possible and the factor stays 1.
  const modelDaysPerStepUnit = dayCountForTime(1, ed.timeUnit || 'unitless');
  const columns = indexColumns(result, calendar
    ? calendarColumns(model, result, requested) || []
    : sliceColumns(result, options.slices ?? 10));

  const allSections = buildOutputSections(model);
  const allowed = Array.isArray(options.sectionIds) ? new Set(options.sectionIds) : null;
  const onlyIds = Array.isArray(options.onlyVariableIds) ? new Set(options.onlyVariableIds) : null;
  const sections = allSections
    .filter(section => !allowed || allowed.has(section.id))
    .map(section => (onlyIds
      ? { ...section, variableIds: section.variableIds.filter(id => onlyIds.has(id)) }
      : section))
    // A section whose every line is excluded (a published model exposes only
    // some outputs) would otherwise render as a heading with nothing under it.
    .filter(section => !onlyIds || section.variableIds.length > 0);
  const byId = new Map(
    [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || [])].map(v => [v.id, v]),
  );

  const warnings = [];
  for (const column of columns) {
    if (column.short) {
      warnings.push(`${column.label} covers only ${column.coveredFrom} to ${column.coveredTo} — not a full ${requested}.`);
    }
  }

  const rows = [];
  for (const section of sections) {
    const lines = [];
    for (const id of section.variableIds) {
      const variable = byId.get(id);
      if (!variable) continue;
      const allSeries = seriesFor(result, id);
      if (allSeries.length === 0) {
        warnings.push(`${variable.name} was not recorded in this run.`);
        continue;
      }
      // The segment scope: a chosen element keeps that element's rows (and a
      // whole-variable line, if the variable has one); aggregate replaces the
      // elements with one combined line. Omitted, every element is a row.
      const series = options.aggregate
        ? combineSegments(allSeries, variable.units)
        : options.element != null
          ? allSeries.filter(s => s.element == null || s.element === options.element)
          : allSeries;
      if (series.length === 0) continue;
      const rule = ruleForUnits(variable.units);
      const rateUnit = rule === 'integral' ? rateTimeUnitOf(variable.units) : null;
      const rateDays = rateUnit ? dayCountForTime(1, rateUnit) : null;
      const factor = (modelDaysPerStepUnit && rateDays) ? modelDaysPerStepUnit / rateDays : 1;
      for (const { element, values, aggregate: isAggregate } of series) {
        lines.push({
          kind: 'line',
          variableId: id,
          element,
          label: isAggregate ? `${variable.name} (all segments)` : (element ? `${variable.name}[${element}]` : variable.name),
          units: variable.units || '',
          rule,
          rateUnit,
          factor,
          ...(isAggregate ? { aggregate: true } : {}),
          cells: columns.map(column => aggregate(values, column.indices, rule, result.timeAxis, factor)),
        });
      }
    }
    // A section with no line the run recorded has nothing to head.
    if (lines.length === 0) continue;
    rows.push({ kind: 'section', id: section.id, name: section.name || 'Untitled section', lineCount: lines.length });
    rows.push(...lines);
  }

  return {
    columns: columns.map(c => ({ key: c.key, label: c.label, short: Boolean(c.short) })),
    rows,
    warnings,
    period: requested,
    choices,
    sections: allSections.map(s => ({ id: s.id, name: s.name || 'Untitled section', count: s.variableIds.length })),
    calendar,
  };
}

export const ALL_SECTIONS = '__all';

// Difference of two statements of the same model: `other` (the run selected)
// minus `base` (the baseline), cell by cell. Columns and rows follow `other`;
// a cell whose baseline counterpart is missing (a different periodisation, or
// a line the baseline did not record) is null rather than a misleading zero.
//
// A difference is a difference, not a change over time: for a stock it is the
// gap between two period-end values, which is not the same as the stock's
// movement. The caller labels it accordingly.
export function differenceStatement(base, other) {
  if (!other) return base;
  if (!base) return other;
  const baseByLine = new Map();
  for (const row of base.rows) {
    if (row.kind !== 'line') continue;
    baseByLine.set(`${row.variableId}::${row.element ?? ''}`, row);
  }
  const baseColumnIndex = new Map(base.columns.map((c, i) => [c.key, i]));
  const missingColumn = other.columns.some(c => !baseColumnIndex.has(c.key));
  const rows = other.rows.map(row => {
    if (row.kind !== 'line') return row;
    const counterpart = baseByLine.get(`${row.variableId}::${row.element ?? ''}`);
    return {
      ...row,
      cells: other.columns.map((column, index) => {
        const baseIndex = baseColumnIndex.get(column.key);
        if (baseIndex === undefined || !counterpart) return null;
        const a = counterpart.cells[baseIndex];
        const b = row.cells[index];
        return (typeof a === 'number' && typeof b === 'number') ? b - a : null;
      }),
    };
  });
  const warnings = [...other.warnings];
  if (missingColumn) {
    warnings.push('The two runs cover different periods; cells with no counterpart are blank.');
  }
  return { ...other, rows, warnings, comparedWith: base };
}
