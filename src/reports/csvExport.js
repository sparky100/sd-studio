// Pure formatting functions — build CSV strings from simulation results
// (buildResultsCsv) and from model-definition rows (buildDefinitionsCsv).
// No React, no DOM — the download trigger (Blob + anchor) lives in the UI
// component that calls these, consistent with reportGenerator.js's split
// between pure formatting and browser-only output triggering.

import { dateForTime, isCalendarModeEnabled } from '../engine/calendarTime.js';
import { getSubscripts, elementsOfSubscripts } from '../engine/subscriptUtils.js';
import { orderItemsBySections } from '../engine/outputGroups.js';
import { ALL_SEGMENTS } from '../engine/segments.js';
import { aggregateRuleForUnits } from '../engine/statementTable.js';

function getVariable(id, model) {
  const all = [
    ...(model.stocks || []),
    ...(model.flows || []),
    ...(model.auxiliaries || []),
    ...(model.constants || []),
  ];
  return all.find(v => v.id === id);
}

export function csvField(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Subscripted (array) outputs record one value per element per time step
// (see docs/decisions/ADR-004-subscripts.md) — expand each into its own
// column "Var[Element]" instead of one "Var" column. Shared by the CSV
// export and ResultsTable so both present array output the same way.
// `unit` (v.units, undefined for a dangling id) rides along on every
// column — same field ResultsPerVariableGrid/ResultsMetricCards already
// read off resultsSeries.js's expandSeries, just resolved here instead
// since these two callers work from columns, not a series list.
// `options` (optional): { element, aggregate } — the segment scope the
// results views use. `element` keeps one element's column (plus whole-
// variable columns); `aggregate` replaces every subscripted variable's
// element columns with one combined column, "Name (all segments)". Omitted,
// every element gets its own column, exactly as before.
export function expandOutputColumns(result, model, options = {}) {
  if (!result) return [];
  const ranges = Object.fromEntries((model.subscriptRanges || []).map(r => [r.id, r]));
  const columns = [];
  const wantAggregate = options.aggregate === true;
  const onlyElement = options.element;
  for (const id of Object.keys(result.timeSeries)) {
    const v = getVariable(id, model);
    // getSubscripts reads both the legacy `subscript` and the current
    // `subscripts: []` shape — reading `.subscript` alone treated every
    // `subscripts` variable as a scalar, so its column rendered blank
    // (each step's value is an { element: number } object, not a number).
    // Same element keys and labels as resultsSeries.js's expandSeries.
    const subs = getSubscripts(v);
    if (subs.length > 0) {
      const elements = elementsOfSubscripts(subs, ranges);
      if (wantAggregate) {
        columns.push({
          id,
          element: ALL_SEGMENTS,
          label: `${v?.name || id} (all segments)`,
          unit: v?.units,
          aggregate: aggregateRuleForUnits(v?.units),
          elements,
        });
      } else {
        for (const element of elements) {
          if (onlyElement != null && element !== onlyElement) continue;
          columns.push({ id, element, label: `${v.name}[${element.split('|').join(', ')}]`, unit: v.units });
        }
      }
    } else {
      columns.push({ id, element: null, label: v?.name || id, unit: v?.units });
    }
  }
  return columns;
}

// The value of one column at one step. An element reads its value; a
// whole-variable column reads the number; an aggregate sums (or averages,
// for a per-unit line) the elements present at that step.
export function columnValue(raw, column) {
  if (!column) return undefined;
  if (column.aggregate) {
    const present = (column.elements || [])
      .map(element => raw?.[element])
      .filter(n => typeof n === 'number' && Number.isFinite(n));
    if (present.length === 0) return null;
    const total = present.reduce((sum, n) => sum + n, 0);
    return column.aggregate === 'mean' ? total / present.length : total;
  }
  return column.element !== null ? raw?.[column.element] : raw;
}

// The chart-data key for a column: the same key expandSeries/buildChartData
// and mergeComparisonData use, so a table cell and a chart line can never
// point at different data.
export function columnKey(column) {
  return column.element !== null && column.element !== undefined ? `${column.id}::${column.element}` : column.id;
}

// "Label (unit)" when a unit is present, else the bare label — same
// optional-suffix convention as ResultsMetricCards.jsx's own card title.
// Exported so ResultsTable.jsx's on-screen headers and this file's own
// CSV header build from the exact same rule — a column header and a
// metric card (and now the CSV you'd paste it into) never disagree on how
// to present the same variable.
export function columnHeaderLabel(c) {
  return c.unit ? `${c.label} (${c.unit})` : c.label;
}

// `comparisons` (optional, [{id, label, chartData}]): the same comparison
// runs ResultsTable.jsx already renders on screen (its own comparisonsByTime
// join, ResultsTable.jsx's own header/cell rendering) — the on-screen table
// showed both runs' columns while this export silently only ever dumped the
// primary run's (user report: "if I compare 2 runs can I export the data
// for both of them"). Mirrors that on-screen layout exactly: each base
// column immediately followed by one column per compared run, header
// "<label> (<run label>)" — the same string ResultsTable.jsx's <th> already
// renders, so an exported column reads identically to its on-screen one.
// Defaults to [] so every pre-existing 3-arg call is byte-identical to
// before this parameter existed.
export function buildResultsCsv(result, model, timeUnit, comparisons = [], options = {}) {
  if (!result || !result.timeAxis) return '';
  const ed = model?.experimentDefaults || {};
  const calMode = isCalendarModeEnabled(ed);
  const columns = expandOutputColumns(result, model, options);
  // The modeller's output sections, when they have arranged any: columns are
  // reordered into section order and each header carries its section name,
  // "Section — Name (unit)". A separate group column would repeat the same
  // section on every time row, which is noise in a spreadsheet; the header
  // keeps the grouping where a reader (or a pivot) looks for it, and a model
  // with no sections produces byte-identical output to before.
  const grouped = orderItemsBySections(columns, model);
  const ordered = grouped ? grouped.items : columns;
  const sectionOf = new Map();
  if (grouped) {
    for (const group of grouped.groups) {
      for (const column of group.items) sectionOf.set(column, group.section?.name || '');
    }
  }
  const labelOf = column => {
    const base = columnHeaderLabel(column);
    const section = sectionOf.get(column);
    return section ? `${section} — ${base}` : base;
  };
  // Same time-value join key mergeComparisonData/ResultsTable.jsx's own
  // comparisonsByTime standardize on — a comparison run can have a
  // different SAVEPER/time axis (3D), so index-based pairing would
  // silently mismatch rows.
  const comparisonsByTime = comparisons.map(c => {
    const byTime = new Map();
    for (const row of c.chartData || []) byTime.set(row.time, row);
    return { label: c.label, byTime };
  });
  const timeLabel = timeUnit && timeUnit !== 'unitless' ? `time (${timeUnit})` : 'time';
  const header = [
    timeLabel, ...(calMode ? ['date'] : []),
    ...ordered.flatMap(c => [labelOf(c), ...comparisonsByTime.map(cmp => `${labelOf(c)} (${cmp.label})`)]),
  ].map(csvField).join(',');
  const rows = result.timeAxis.map((time, i) => {
    // dateForTime can still return null in an edge case isCalendarModeEnabled
    // didn't catch (e.g. a non-finite `time`) — falling back to an empty
    // cell keeps the row shape intact instead of throwing on .format(null).
    const dateCell = calMode ? [dateForTime(ed.startDate, time, ed.timeUnit)?.format('YYYY-MM-DD') ?? ''] : [];
    const joinTime = Math.round(time * 1000) / 1000;
    const cells = [time, ...dateCell, ...ordered.flatMap(c => {
      const raw = result.timeSeries[c.id][i];
      const key = columnKey(c);
      // Full precision (not rounded like ResultsTable.jsx's on-screen
      // cells) — this export is deliberately a full dump, same convention
      // the primary-run column already followed before comparisons existed.
      return [columnValue(raw, c), ...comparisonsByTime.map(cmp => cmp.byTime.get(joinTime)?.[key])];
    })];
    return cells.map(csvField).join(',');
  });
  return [header, ...rows].join('\n');
}

// Builds a CSV of the Table (Design) tab's flattened variable rows
// (stocks/flows/auxiliaries/constants). `rows` is shaped like TableTab's
// own buildRows() output: { name, typeLabel, formulaText, inflows,
// outflows, influences, dependents, units, description, min, max } — this
// function only formats whatever it's given; filtering (e.g. TableTab's
// name/type filter) and sorting are entirely the caller's responsibility.
//
// Inflows/Outflows are two separate columns rather than one merged list —
// unlike the on-screen "In: a, b · Out: c" cell (a space-saving affordance),
// a CSV has no such constraint, and merging both directions would lose
// directional information a spreadsheet user could otherwise filter/sort
// on. Missing values (e.g. Min/Max on non-constant kinds, which have no
// such fields at all) render as a blank cell, not a placeholder like '—' —
// same precedent buildResultsCsv already sets, since a CSV consumer
// (Excel/pandas) shouldn't have to know to strip a placeholder string.
export function buildDefinitionsCsv(rows) {
  const header = [
    'Name', 'Type', 'Formula / Initial', 'Inflows', 'Outflows',
    'Influences (Outputs)', 'Dependents (Inputs)', 'Units', 'Description', 'Min', 'Max',
  ];
  const lines = rows.map(row => [
    row.name, row.typeLabel, row.formulaText,
    row.inflows.join(', '), row.outflows.join(', '),
    row.influences.join(', '), row.dependents.join(', '),
    row.units, row.description, row.min, row.max,
  ].map(csvField).join(','));
  return [header.map(csvField).join(','), ...lines].join('\n');
}

// The financial table as a spreadsheet: lines down, periods across.
//
// Deliberately RAW numbers (251000000, not "£251m"): a formatted string is a
// picture of a number, and Excel cannot sum it. Units and the aggregation rule
// are their own columns so the file explains itself once it is away from Loop.
// `statement` is the object engine/statementTable.js returns, so the file and
// the screen cannot disagree about a cell.
export function buildStatementCsv(statement) {
  if (!statement || !Array.isArray(statement.columns) || statement.columns.length === 0) return '';
  // The same words the table shows, not the engine's identifiers: a file
  // someone opens in six months should say "sum", not "integral".
  const RULE_WORDS = { integral: 'sum', end: 'end', mean: 'mean' };
  const header = ['Line', 'Units', 'Rule', ...statement.columns.map(c => c.label)].map(csvField).join(',');
  const lines = [];
  for (const row of statement.rows || []) {
    if (row.kind === 'section') {
      lines.push([row.name, '', '', ...statement.columns.map(() => '')].map(csvField).join(','));
      continue;
    }
    lines.push([
      row.label,
      row.units || '',
      RULE_WORDS[row.rule] || row.rule || '',
      ...row.cells.map(value => (typeof value === 'number' && Number.isFinite(value) ? value : '')),
    ].map(csvField).join(','));
  }
  return [header, ...lines].join('\n');
}
