// Pure formatting functions — build a JSON- or Markdown-ready structure
// bundling MULTIPLE runs' parameters AND results together, one entry per
// run. Complements buildResultsCsv/buildDefinitionsCsv (csvExport.js),
// which only ever export time-series values: a CSV export left everything
// about HOW a run was configured (seed, integration settings, and above
// all the model's parameter values that actually produced those numbers)
// out of the file entirely (user report: "it exports the results not the
// parameters associated with each run"). No React, no DOM — same
// pure/browser-trigger split csvExport.js already documents.

import { expandOutputColumns, columnHeaderLabel } from './csvExport.js';
import { listOverridableVariables } from '../engine/applyOverrides.js';
import { dateForTime, isCalendarModeEnabled } from '../engine/calendarTime.js';
import { buildRows } from './modelDefinitionRows.js';
import { formatDisplayNumber } from '../ui/shared/charts/formatValue.js';

// Same row shape TableTab.jsx's own "Download CSV" button already exports
// (buildDefinitionsCsv, csvExport.js) — reused here so a run's MODEL
// STRUCTURE (formula/equation, physical flow topology, causal links) rides
// alongside its parameter VALUES and results, not just the values on their
// own (user follow-up: "should we export the model in the pack too?").
// Drops id/key/colorKey/editable — internal bookkeeping TableTab.jsx's own
// UI needs (row identity, group color, whether the cell is editable) that
// mean nothing outside it — and renames typeLabel/formulaText to
// type/formula, the vocabulary buildDefinitionsCsv's own header already
// uses.
function buildVariableEntries(model) {
  return buildRows(model || {}).map(r => ({
    name: r.name, type: r.typeLabel, formula: r.formulaText,
    inflows: r.inflows, outflows: r.outflows, influences: r.influences, dependents: r.dependents,
    units: r.units ?? null, description: r.description ?? null, min: r.min ?? null, max: r.max ?? null,
  }));
}

// `runs`: [{ id, label, runAt, seed, config, model, result }] — `config` is
// an experiment_config-shaped object (integrationMethod, dt, stopTime,
// warmupPeriod, stochasticTerms, timeUnit, startDate); `model` is THAT
// run's own model snapshot (parameters are read from the model that
// actually produced `result`, not a shared primary model — same per-run
// principle buildResultsCsv's comparisons already follow); `result` is the
// raw { timeAxis, timeSeries } object, not a pre-merged chartData row list,
// so each run's own output columns can be computed independently.
//
// A run with no `result` is skipped — callers already filter these out
// (e.g. a comparison run still being fetched), this is just a defensive
// mirror of that same guard.
export function buildRunAnalysisBundle(runs) {
  const out = { exportedAt: new Date().toISOString(), runs: [] };
  for (const run of runs || []) {
    if (!run || !run.result || !run.result.timeAxis) continue;
    const { id, label, runAt, seed, config = {}, model = {}, result } = run;
    const calMode = isCalendarModeEnabled(config);
    const columns = expandOutputColumns(result, model);
    const variables = buildVariableEntries(model);
    const parameters = listOverridableVariables(model).map(v => ({ name: v.name, value: v.value }));

    const rows = result.timeAxis.map((time, i) => {
      const row = { time };
      if (calMode) row.date = dateForTime(config.startDate, time, config.timeUnit)?.format('YYYY-MM-DD') ?? null;
      for (const c of columns) {
        const raw = result.timeSeries[c.id][i];
        row[columnHeaderLabel(c)] = c.element !== null ? raw?.[c.element] : raw;
      }
      return row;
    });

    out.runs.push({
      id: id ?? null, label: label ?? 'Untitled run', runAt: runAt ?? null, seed: seed ?? null,
      settings: {
        integrationMethod: config.integrationMethod ?? null, dt: config.dt ?? null, stopTime: config.stopTime ?? null,
        warmupPeriod: config.warmupPeriod ?? null, stochasticTerms: !!config.stochasticTerms,
        timeUnit: config.timeUnit ?? null, startDate: config.startDate ?? null,
      },
      variables,
      parameters,
      results: { timeUnit: config.timeUnit ?? null, rows },
    });
  }
  return out;
}

export function buildRunAnalysisJson(runs) {
  return JSON.stringify(buildRunAnalysisBundle(runs), null, 2);
}

function formatSetting(v) {
  return v === null || v === undefined ? '—' : String(v);
}

// Values are formatted via formatDisplayNumber — same magnitude-scaled
// on-screen convention ResultsTable.jsx's cells (and every other numeric
// display surface in the app) use. Markdown is for reading or pasting
// into an LLM conversation, not exact re-import, so this deliberately
// trades precision for readability; buildRunAnalysisJson keeps full
// precision for that latter use case instead.
function roundForDisplay(v) {
  return typeof v === 'number' ? formatDisplayNumber(v) : v;
}

function mdTableRow(cells) {
  return `| ${cells.map(c => (c === null || c === undefined || c === '' ? ' ' : String(c))).join(' | ')} |`;
}

export function buildRunAnalysisMarkdown(runs) {
  const bundle = buildRunAnalysisBundle(runs);
  const sections = bundle.runs.map(run => {
    const lines = [];
    lines.push(`## ${run.label}`);
    lines.push('');
    lines.push(`- Run at: ${run.runAt ? new Date(run.runAt).toLocaleString() : '—'}`);
    lines.push(`- Seed: ${formatSetting(run.seed)}`);
    lines.push(`- Integration method: ${formatSetting(run.settings.integrationMethod)}`);
    lines.push(`- DT: ${formatSetting(run.settings.dt)}`);
    lines.push(`- Stop time: ${formatSetting(run.settings.stopTime)}`);
    lines.push(`- Warmup period: ${formatSetting(run.settings.warmupPeriod)}`);
    lines.push(`- Stochastic terms: ${run.settings.stochasticTerms ? 'Yes' : 'No'}`);
    lines.push(`- Time unit: ${formatSetting(run.settings.timeUnit)}`);
    lines.push(`- Start date: ${formatSetting(run.settings.startDate)}`);
    lines.push('');

    // Structure before values before output: what the model IS, then what
    // it was set to, then what it produced — same header row
    // buildDefinitionsCsv (csvExport.js) already establishes for this
    // exact row shape, so a Model table here reads identically to the
    // Table tab's own "Download CSV".
    lines.push('### Model');
    lines.push('');
    if (run.variables.length > 0) {
      const header = ['Name', 'Type', 'Formula / Initial', 'Inflows', 'Outflows', 'Influences (Outputs)', 'Dependents (Inputs)', 'Units', 'Description', 'Min', 'Max'];
      lines.push(mdTableRow(header));
      lines.push(mdTableRow(header.map(() => '---')));
      for (const v of run.variables) {
        lines.push(mdTableRow([
          v.name, v.type, v.formula, v.inflows.join(', '), v.outflows.join(', '),
          v.influences.join(', '), v.dependents.join(', '), v.units, v.description, v.min, v.max,
        ]));
      }
    } else {
      lines.push('_No variables._');
    }
    lines.push('');

    lines.push('### Parameters');
    lines.push('');
    if (run.parameters.length > 0) {
      lines.push(mdTableRow(['Parameter', 'Value']));
      lines.push(mdTableRow(['---', '---']));
      for (const p of run.parameters) lines.push(mdTableRow([p.name, roundForDisplay(p.value)]));
    } else {
      lines.push('_No parameters._');
    }
    lines.push('');

    lines.push('### Results');
    lines.push('');
    const rows = run.results.rows;
    if (rows.length > 0) {
      const columnKeys = Object.keys(rows[0]).filter(k => k !== 'time' && k !== 'date');
      const header = ['Time', ...(rows[0].date !== undefined ? ['Date'] : []), ...columnKeys];
      lines.push(mdTableRow(header));
      lines.push(mdTableRow(header.map(() => '---')));
      for (const row of rows) {
        const cells = [row.time, ...(row.date !== undefined ? [row.date] : []), ...columnKeys.map(k => roundForDisplay(row[k]))];
        lines.push(mdTableRow(cells));
      }
    } else {
      lines.push('_No results recorded._');
    }

    return lines.join('\n');
  });

  return [`# Run export — ${new Date(bundle.exportedAt).toLocaleString()}`, '', ...sections].join('\n\n');
}
