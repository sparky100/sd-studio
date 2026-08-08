// Pure formatting functions — build CSV strings from simulation results
// (buildResultsCsv) and from model-definition rows (buildDefinitionsCsv).
// No React, no DOM — the download trigger (Blob + anchor) lives in the UI
// component that calls these, consistent with reportGenerator.js's split
// between pure formatting and browser-only output triggering.

import { dateForTime, isCalendarModeEnabled } from '../engine/calendarTime.js';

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
export function expandOutputColumns(result, model) {
  if (!result) return [];
  const ranges = Object.fromEntries((model.subscriptRanges || []).map(r => [r.id, r]));
  const columns = [];
  for (const id of Object.keys(result.timeSeries)) {
    const v = getVariable(id, model);
    if (v?.subscript && ranges[v.subscript]) {
      for (const element of ranges[v.subscript].elements) {
        columns.push({ id, element, label: `${v.name}[${element}]` });
      }
    } else {
      columns.push({ id, element: null, label: v?.name || id });
    }
  }
  return columns;
}

export function buildResultsCsv(result, model, timeUnit) {
  if (!result || !result.timeAxis) return '';
  const ed = model?.experimentDefaults || {};
  const calMode = isCalendarModeEnabled(ed);
  const columns = expandOutputColumns(result, model);
  const timeLabel = timeUnit && timeUnit !== 'unitless' ? `time (${timeUnit})` : 'time';
  const header = [timeLabel, ...(calMode ? ['date'] : []), ...columns.map(c => c.label)].map(csvField).join(',');
  const rows = result.timeAxis.map((time, i) => {
    // dateForTime can still return null in an edge case isCalendarModeEnabled
    // didn't catch (e.g. a non-finite `time`) — falling back to an empty
    // cell keeps the row shape intact instead of throwing on .format(null).
    const dateCell = calMode ? [dateForTime(ed.startDate, time, ed.timeUnit)?.format('YYYY-MM-DD') ?? ''] : [];
    const cells = [time, ...dateCell, ...columns.map(c => {
      const raw = result.timeSeries[c.id][i];
      return c.element !== null ? raw?.[c.element] : raw;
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
