import { useEffect, useMemo, useRef, useState } from 'react';
import { useBatchSimulation } from '../execute/useBatchSimulation.js';
import { buildComparisonRuns } from '../execute/comparisonRuns.js';
import { expandSeries, buildAggregateSeries, buildChartData, mergeComparisonData, filterChartDataToSeries, seriesForSegment, groupBySubModel } from '../execute/resultsSeries.js';
import { groupItemsBySections, hasAuthoredSections } from '../../engine/outputGroups.js';
import ResultsPerVariableGrid, { ResultsGridToolbar } from '../execute/ResultsPerVariableGrid.jsx';
import ResultsSubGroup from '../execute/ResultsSubGroup.jsx';
import { formatModelValue, describeSwitch } from './readableValues.js';
import { applyOverrides, parseOverrideKey } from '../../engine/applyOverrides.js';
import { caseComparisonHtml, seriesPointsFromResult } from '../../reports/caseComparisonReport.js';
import { robustnessFor } from '../../reports/robustnessSummary.js';
import RunRobustNotice from '../execute/RunRobustNotice.jsx';
import { openAndPrintHtml, downloadBlob, safeFileStem } from '../../reports/reportDownload.js';
import { evaluateGoals } from '../../engine/goalsEvaluation.js';
import { runConfigFor } from '../execute/FitToDataPanel.jsx';
import { findVariable } from '../../engine/modelExplanation.js';
import { formatGoalValue, labelWithUnit } from '../shared/charts/formatValue.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { plainName, plainSeriesLabel } from './plainNames.js';
import { useMediaQuery } from '../shared/useMediaQuery.js';
import SegmentPicker from '../shared/SegmentPicker.jsx';

// The published case comparison — the second tier of the published
// simulator.
//
// The cases are the deliverable: a client wants the cases the
// consultant ran for them, side by side, with the results and whether
// each met its goal. This is the isee Exchange / AnyLogic Cloud tier,
// and where the simulator stops being a page you poke and becomes
// something you can read.
//
// It runs the baseline and every published case as one worker batch
// (the same machinery the Run tab's Scenarios panel uses), shared between
// a few workers on a multi-core machine, then:
//
//   - charts each exposed output with the baseline and one line per
//     case, so the difference between the cases is the shape of the
//     chart rather than something the reader has to remember;
//   - a goals table — every goal, every case, met or missed, with the
//     actual value — which is the part a client actually reads.
//
// Nothing here can change the owner's model: it is the same model JSON
// the simulator already has, run with the cases' overrides applied.

const NO_HIDDEN = new Set();
// What a visitor reads when a grid has nothing to chart. Not app wording.
const VISITOR_EMPTY = 'This model has no outputs to show.';

function cloneModel(model) {
  return JSON.parse(JSON.stringify(model));
}

// How many workers share the cases. A phone or an old laptop has two
// cores and gets one worker, so the page stays responsive; a desktop runs
// up to four cases at once. Each worker holds its own copy of the model,
// so more than four costs memory for little gain on a seven-run batch.
export function comparisonWorkerCount(runCount, cores) {
  const available = Math.max(1, (Number(cores) || 2) - 1);
  return Math.max(1, Math.min(runCount, available, 4));
}

// The runs that can be drawn so far: the leading run of finished entries.
// A case's line style comes from its position among the drawn cases, so
// drawing case 3 before case 2 would restyle case 3 the moment case 2
// arrived. Drawing only the finished PREFIX keeps every line as it first
// appeared. Null until the baseline is in — every chart is drawn from it.
export function drawableResults(partial) {
  if (!partial || !partial[0]) return null;
  const out = [];
  for (const entry of partial) {
    if (!entry) break;
    out.push(entry);
  }
  return out;
}

// What a case sets, by name — "Carbon price = 80, Demand growth[North] = 0.02".
export function describeCaseChanges(model, overrides) {
  const nameById = new Map([
    ...(model?.constants || []).map(c => [c.id, plainName(c.name)]),
    ...(model?.stocks || []).map(st => [st.id, `${plainName(st.name)} (starting value)`]),
  ]);
  const constantById = new Map((model?.constants || []).map(c => [c.id, c]));
  return Object.entries(overrides || {}).map(([key, value]) => {
    const { id, element } = parseOverrideKey(key);
    const constant = constantById.get(id);
    // A switch reads as an event ("Supplier failed: on from Aug 2027").
    if (constant?.isBoolean && !element) return describeSwitch(constant, value, model);
    const name = nameById.get(id) || plainName(id);
    return `${element ? `${name}[${element.split('|').join(', ')}]` : name} = ${formatModelValue(value, constant)}`;
  }).join(', ');
}

// A goal's condition in words — "at the end ≥ 250,000 accounts" — rather
// than the engine's metric codes ("auxiliary final >= 250000"), which is
// what the goals table used to print to a client.
const GOAL_METRIC_WORDS = {
  final: 'at the end',
  'stock final value': 'at the end',
  'auxiliary final': 'at the end',
  always: 'at all times',
  never: 'never',
  'stock mean': 'on average',
  'flow mean': 'on average',
  'stock peak': 'at its peak',
};
const GOAL_OPERATOR_WORDS = { '>=': '≥', '<=': '≤', '>': '>', '<': '<', '==': '=', '=': '=', '!=': '≠' };
export function describeGoalCondition(metric, operator, targetText) {
  const when = GOAL_METRIC_WORDS[metric] ?? metric ?? '';
  const op = GOAL_OPERATOR_WORDS[operator] ?? operator ?? '';
  return [when, op, targetText].filter(Boolean).join(' ');
}

// How many charts a visitor sees before "Show all". A dozen is what a person
// reads before they stop comparing; the rest sit behind one button.
export const FIRST_CHART_COUNT = 12;

// Keeps the first `limit` charts across the groups, in order, dropping the
// groups that end up empty. `hidden` counts what was left out.
export function limitChartGroups(groups, limit = FIRST_CHART_COUNT) {
  let left = limit;
  let hidden = 0;
  const shown = [];
  for (const g of groups) {
    const take = Math.max(0, Math.min(g.items.length, left));
    if (take > 0) shown.push({ ...g, items: g.items.slice(0, take) });
    left -= take;
    hidden += g.items.length - take;
  }
  return { groups: shown, hidden };
}

// The "Show all" button under a capped set of charts. Nothing when none are
// hidden.
export function ShowAllCharts({ hidden, onShow }) {
  const { C: d } = useTheme();
  if (hidden <= 0) return null;
  return (
    <div style={{ display: 'flex', justifyContent: 'center', margin: '12px 0 4px' }}>
      <button
        type="button"
        onClick={onShow}
        style={{ padding: '7px 14px', minHeight: '36px', background: 'transparent', color: d.accent, border: `1px solid ${d.accent}`, borderRadius: t.radius.md, cursor: 'pointer', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold }}
      >
        {`Show all charts (${hidden} more)`}
      </button>
    </div>
  );
}

// The charts grouped the way the author arranged the outputs: by the
// author's output sections when the model has them (the same sections the
// financial table and the PDF use), otherwise by sub-model. Null renders
// flat. Each group is shaped like a sub-model so ResultsSubGroup can draw it.
export function publishedOutputGroups(items, model) {
  if (!model) return null;
  if (hasAuthoredSections(model)) {
    // Authored sections are the arrangement: when they do not separate
    // anything the charts render flat, rather than falling back to
    // sub-models and disagreeing with the table.
    const bySection = groupItemsBySections(items, model);
    return bySection && bySection.map(g => ({
      subModel: g.section ? { id: g.section.id ?? g.key, name: g.section.name } : null,
      items: g.items,
    }));
  }
  return groupBySubModel(items, model);
}

// The period the runs cover, in a sentence a client reads: "Runs from
// 1 Oct 2026 for 5 years." Null when the model does not say.
export function describeRunPeriod(model) {
  const ed = model?.experimentDefaults || {};
  if (!ed.startDate || ed.stopTime == null) return null;
  const start = new Date(`${ed.startDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) return null;
  const from = start.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const unit = ed.timeUnit || 'years';
  return `Runs from ${from} for ${ed.stopTime} ${unit}.`;
}

// A run's value for a series at the end of the run: the last point, or null
// when the run has none there.
export function finalValueOf(result, series) {
  const points = seriesPointsFromResult(result, series);
  return points.length > 0 ? points[points.length - 1][1] : null;
}

// A headline column's header: the output's name with its unit in brackets,
// "Waiting time (year)". A percent output's cells already end in "%", so
// its header does not repeat it.
export function headlineHeader(series, variable) {
  if (variable?.displayAsPercent) return series.label;
  return labelWithUnit(series.label, series.unit ?? variable?.units);
}

// The headline table: one row per run (the baseline, then each case), one
// column per headline output, each cell the value at the end of that run.
// A run still going is a pending cell.
function HeadlineNumbers({ runs, results, headlines, model }) {
  const { C: d } = useTheme();
  const varById = new Map([...(model?.stocks || []), ...(model?.flows || []), ...(model?.auxiliaries || [])].map(v => [v.id, v]));
  const cell = { padding: `${t.space.xs} ${t.space.sm}`, borderBottom: `1px solid ${d.border}`, textAlign: 'right', whiteSpace: 'nowrap', fontSize: t.fontSize.sm };
  return (
    <div style={{ overflowX: 'auto', marginBottom: t.space.md }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', color: d.text }}>
        <caption style={{ textAlign: 'left', fontSize: t.fontSize.sm, color: d.textMuted, padding: `0 0 ${t.space.xs}`, captionSide: 'top' }}>
          Headline numbers, at the end of each run
        </caption>
        <thead>
          <tr>
            <th style={{ ...cell, textAlign: 'left', color: d.textMuted, fontWeight: 600 }}>Case</th>
            {headlines.map(s => (
              <th key={s.key} style={{ ...cell, color: d.textMuted, fontWeight: 600 }}>{headlineHeader(s, varById.get(s.id))}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {runs.map((run, i) => (
            <tr key={`${i}-${run.label}`}>
              <td style={{ ...cell, textAlign: 'left' }}>{run.label}</td>
              {headlines.map(s => {
                const r = results?.[i]?.result;
                const v = r ? finalValueOf(r, s) : null;
                return (
                  <td key={s.key} style={{ ...cell, fontVariantNumeric: 'tabular-nums' }}>
                    {!r ? '…' : v == null ? '—' : formatModelValue(v, varById.get(s.id))}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function PublishedCaseComparison({ model, cases, exposedOutputIds, headlineOutputIds = [], config, download = null, onBaselineResult = null, onResults = null, initialResults = null, segment = null, segmentChoices = [], onSegmentChange = null }) {
  const { C: d } = useTheme();
  const [downloadNote, setDownloadNote] = useState(null);
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);
  const batch = useBatchSimulation();
  // A finished batch the page kept from an earlier visit to this view. The
  // view unmounts when the visitor opens the financial table or "Try it", so
  // without this, coming back ran every case again.
  const kept = Array.isArray(initialResults) && initialResults.length > 0 ? initialResults : null;
  const [started, setStarted] = useState(!!kept);
  // One "Start at zero" switch for every group of charts below, not one each.
  const [startAtZero, setStartAtZero] = useState(false);

  // The runs: the baseline (the model as published) and one per case.
  // Every variant shares ONE config — so one seed, one time horizon —
  // because a comparison where the cases differ by more than their
  // overrides is not a comparison.
  const runs = useMemo(() => {
    if (!model || !config) return [];
    const list = [{ label: 'Baseline', modelJson: cloneModel(model), config }];
    for (const c of cases || []) {
      list.push({
        label: c.name,
        modelJson: applyOverrides(cloneModel(model), c.overrides || {}).model,
        config,
      });
    }
    return list;
  }, [model, cases, config]);

  // Run the batch once. The public page does not edit, so the results
  // do not go stale — there is nothing to re-run for.
  useEffect(() => {
    if (started || runs.length === 0) return;
    setStarted(true);
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined;
    batch.run(runs, { progressive: true, workers: comparisonWorkerCount(runs.length, cores) });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the batch is
    // run once, when the runs are first available; `runs` is a fresh array
    // every render and would re-run the whole batch.
  }, [runs, started]);

  // The finished runs. While the batch is running these are the ones
  // that have landed, so the baseline's charts appear as soon as it is
  // done and each case's line joins them as it finishes, instead of the
  // visitor watching a progress line until the slowest case is in.
  const complete = !!kept || batch.status === 'complete';
  const results = useMemo(
    () => (kept || (complete ? batch.results : drawableResults(batch.partial))),
    [kept, complete, batch.results, batch.partial],
  );
  const pendingCount = complete ? 0 : (runs.length - (results?.length || 0));
  const baseResult = results?.[0]?.result || null;

  // The baseline is handed up as soon as it lands, so the page's "Try it"
  // view can open on it without running the model again.
  useEffect(() => {
    if (baseResult && onBaselineResult) onBaselineResult(baseResult);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the callback
    // is a state setter; the result is the only dependency.
  }, [baseResult]);

  // The whole batch is handed up too, so the financial table can offer the
  // cases without running the model a second time when the visitor switches
  // to it (the comparison view unmounts, so its state alone would not do).
  // Guarded by a signature: the batch hook returns a fresh array on every
  // render, and reporting each one would set state on the page and re-render
  // it in a loop.
  const reportedSignature = useRef('');
  useEffect(() => {
    if (!complete || !results?.length || !onResults) return;
    const signature = results.map(entry => entry.label).join('|');
    if (signature === reportedSignature.current) return;
    reportedSignature.current = signature;
    onResults(results);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- state setter
  }, [complete, results]);

  const seriesList = useMemo(
    () => (baseResult ? expandSeries(baseResult, model) : []),
    [baseResult, model],
  );
  // One consolidated series per subscripted output, available when "All
  // segments" is chosen. Built from the baseline so a comparison run computes
  // its own combined line for every case too.
  const aggregateSeries = useMemo(
    () => (baseResult ? buildAggregateSeries(baseResult, model) : []),
    [baseResult, model],
  );
  const allSeries = useMemo(() => [...seriesList, ...aggregateSeries], [seriesList, aggregateSeries]);
  const chartData = useMemo(
    () => (baseResult ? buildChartData(baseResult, allSeries, model?.experimentDefaults) : []),
    [baseResult, allSeries, model],
  );
  const comparisonRuns = useMemo(
    () => buildComparisonRuns(results, cases || [], allSeries, model?.experimentDefaults),
    [results, cases, allSeries, model],
  );
  const merged = useMemo(
    () => mergeComparisonData(chartData, comparisonRuns),
    [chartData, comparisonRuns],
  );

  // Only the outputs the owner exposed are charted — the same rule the
  // interactive view follows.
  const exposedSeries = useMemo(
    () => (exposedOutputIds && exposedOutputIds.size > 0
      ? seriesList.filter(s => exposedOutputIds.has(s.id))
      : seriesList).map(s => ({ ...s, label: plainSeriesLabel(s.label) })),
    [seriesList, exposedOutputIds],
  );
  const exposedAggregates = useMemo(
    () => (exposedOutputIds && exposedOutputIds.size > 0
      ? aggregateSeries.filter(s => exposedOutputIds.has(s.id))
      : aggregateSeries).map(s => ({ ...s, label: plainSeriesLabel(s.label) })),
    [aggregateSeries, exposedOutputIds],
  );
  // The segment choice is owned by the published page (see SimulatorPage):
  // the data table below the charts filters to the same segment, so the two
  // readings cannot disagree. Whole-variable series always stay.
  const visibleSeries = useMemo(
    () => seriesForSegment(exposedSeries, exposedAggregates, segment),
    [exposedSeries, exposedAggregates, segment],
  );
  const visibleChartData = useMemo(
    () => filterChartDataToSeries(merged, visibleSeries, comparisonRuns),
    [merged, visibleSeries, comparisonRuns],
  );
  // The charts by the author's sections (or sub-models), each group
  // collapsible. Null (render flat) when there is nothing to separate.
  const outputGroups = useMemo(
    () => publishedOutputGroups(visibleSeries, model),
    [visibleSeries, model],
  );
  const [allCharts, setAllCharts] = useState(false);
  // The headline numbers: the picked outputs that are exposed, in the
  // publisher's order. A whole-variable series, not one segment of it.
  const headlines = useMemo(
    () => (headlineOutputIds || []).map(id => exposedSeries.find(s => s.id === id && s.element == null)).filter(Boolean),
    [headlineOutputIds, exposedSeries],
  );
  const chartLimit = useMemo(
    () => limitChartGroups(outputGroups || [{ subModel: null, items: visibleSeries }], allCharts ? Infinity : FIRST_CHART_COUNT),
    [outputGroups, visibleSeries, allCharts],
  );

  // The goals table. Every goal, every variant, with the actual value
  // and whether it was met.
  const goalRows = useMemo(() => {
    if (!model) return [];
    const goals = model.goals || [];
    if (goals.length === 0) return [];
    // One column per run, in run order. A case still running is a pending
    // cell, so the scorecard is there from the first finished run.
    const perVariant = runs.map((_, i) => (results?.[i]?.result ? evaluateGoals(goals, results[i].result, model) : null));
    return goals.map((g, gi) => {
      // The goal's variable units drive the number format — "$1.2M"-style
      // money, "45.0%", "1,234 GW" — for both the actual and the target.
      const units = findVariable(model, g.variableId)?.variable?.units;
      const fmt = v => (typeof v === 'number' && Number.isFinite(v) ? formatGoalValue(v, units) : '');
      const targetNum = Number(g.target);
      return {
        id: g.id || g.variableId,
        label: g.label || g.variableId,
        metric: g.metric || 'final',
        operator: g.operator || '',
        target: g.target,
        targetText: g.target !== '' && g.target != null && Number.isFinite(targetNum) ? fmt(targetNum) : String(g.target ?? ''),
        cells: perVariant.map(evs => {
          if (!evs) return { state: 'pending', detail: null };
          const ev = evs[gi];
          if (!ev) return { state: 'error', detail: null };
          if (!ev.evaluated) return { state: 'unknown', detail: null };
          return { state: ev.pass ? 'met' : 'missed', detail: ev.actual, detailText: fmt(ev.actual) };
        }),
      };
    });
  }, [results, runs, model]);

  const variantLabels = useMemo(
    () => runs.map((r, i) => (i === 0 ? 'Baseline' : r.label)),
    [runs],
  );

  // Cases whose run shows a clamped stock or non-finite values. Ringing is not
  // claimed here: it needs the half-step comparison, which this page does not
  // run (and the old period-only heuristic false-positived on data-driven
  // waves). Shared with the comparison PDF, so the page and the download say
  // the same thing.
  const flaggedCases = useMemo(() => (results || []).flatMap((r, i) => {
    const flagged = robustnessFor(model, r?.result);
    return flagged ? [{ label: variantLabels[i] ?? `Case ${i + 1}`, flagged }] : [];
  }), [results, model, variantLabels]);

  if (batch.status === 'error') {
    return (
      <p role="alert" style={{ color: d.danger, fontSize: t.fontSize.sm, margin: 0 }}>
        {`The cases could not be run: ${batch.error}`}
      </p>
    );
  }

  const p = batch.progress;
  const progressLine = p?.total
    ? `Running the cases — ${p.done || 0} of ${p.total} done…`
    : 'Running the cases…';

  if (!results) {
    // Nothing to draw until the baseline is in. A big model takes seconds
    // per case, and a phone several times that, so the charts' places are
    // held by placeholders the size of the charts to come: the page does
    // not jump when they arrive, and it is visibly working.
    return (
      <div aria-busy="true">
        <p role="status" style={{ color: d.textMuted, fontSize: t.fontSize.sm, margin: '0 0 12px' }}>{progressLine}</p>
        <ChartPlaceholders
          count={Math.min(Math.max(exposedOutputIds?.size || 0, 2), isMobile ? 2 : 6)}
          isMobile={isMobile}
          status={p?.total ? `Building the charts: ${p.done || 0} of ${p.total} cases finished` : 'Building the charts'}
        />
      </div>
    );
  }

  const failed = (results || []).filter(r => !r?.result);

  // The comparison as a PDF: the browser's print window, built from the
  // same runs this view is showing. `download` is null when the owner has
  // switched downloads off.
  function handleDownload() {
    setDownloadNote(null);
    const timeUnit = model?.experimentDefaults?.timeUnit;
    const html = caseComparisonHtml({
      title: download.title,
      description: download.description,
      sourceUrl: download.sourceUrl,
      generatedAt: new Date().toISOString(),
      variants: variantLabels,
      cases: (cases || []).map(c => ({ name: c.name, description: c.description || '', changes: describeCaseChanges(model, c.overrides) })),
      // Grouped the same way as the page, so the PDF has a heading per
      // sub-model; `group` is null when the page is not grouped.
      charts: (outputGroups || [{ subModel: undefined, items: visibleSeries }]).flatMap(g => g.items.map(s => ({
        group: g.subModel === undefined ? null : (g.subModel ? g.subModel.name : 'Ungrouped'),
        label: s.label,
        unit: s.unit || '',
        lines: (results || []).map(r => (r?.result ? seriesPointsFromResult(r.result, s) : [])),
      }))),
      goals: goalRows,
      robustness: flaggedCases.map(c => ({ label: c.label, ...c.flagged })),
      xLabel: `Time${timeUnit ? ` (${timeUnit})` : ''}`,
    });
    const title = `${download.title} — Case comparison`;
    if (!openAndPrintHtml(html, title)) {
      downloadBlob(new Blob([html], { type: 'text/html' }), `${safeFileStem(download.title)}-case-comparison.html`);
      setDownloadNote('Your browser blocked the print window, so the comparison was downloaded instead — open it and print to PDF.');
    }
  }

  return (
    <div aria-busy={!complete}>
      {!complete && (
        <p role="status" style={{ color: d.textMuted, fontSize: t.fontSize.sm, margin: '0 0 12px' }}>
          {`${progressLine} The charts fill in as each case finishes; ${pendingCount} still to come.`}
        </p>
      )}
      {describeRunPeriod(model) && (
        <p style={{ color: d.textMuted, fontSize: t.fontSize.xs, margin: '0 0 8px' }}>{describeRunPeriod(model)}</p>
      )}
      {download && complete && (
        <div style={{ marginBottom: t.space.md }}>
          <button
            type="button"
            onClick={handleDownload}
            style={{ background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: '5px 12px', color: d.text, cursor: 'pointer', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold }}
          >Download the comparison (PDF)</button>
          {downloadNote && <p role="status" style={{ margin: '6px 0 0', fontSize: '11px', color: d.textMuted }}>{downloadNote}</p>}
        </div>
      )}
      {failed.length > 0 && (
        <p role="alert" style={{ color: d.danger, fontSize: t.fontSize.xs, margin: '0 0 12px' }}>
          {`${failed.length} case${failed.length === 1 ? '' : 's'} could not be run: ${failed.map(f => f.label).join(', ')}.`}
        </p>
      )}
      {flaggedCases.map(c => <RunRobustNotice key={c.label} flagged={c.flagged} label={c.label} />)}

      {/* The scorecard: the verdict a client came for, so it comes before
          the charts. A case still running is a pending cell, which fills in
          as it lands. On a wide screen it is a matrix; on a phone the cards
          below replace it (a matrix does not fit). */}
      {!isMobile && goalRows.length > 0 && (
        <div style={{ marginTop: t.space.lg }}>
          <h3 style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.bold, margin: '0 0 6px' }}>How each case meets its goals</h3>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', fontSize: t.fontSize.xs, width: '100%' }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '6px 10px', borderBottom: `1px solid ${d.border}`, color: d.textMuted, fontWeight: t.fontWeight.semibold }}>Goal</th>
                  {/* Keyed by position: two cases can share a name. */}
                  {variantLabels.map((label, i) => (
                    <th key={i} style={{ textAlign: 'left', padding: '6px 10px', borderBottom: `1px solid ${d.border}`, color: d.textMuted, fontWeight: t.fontWeight.semibold, whiteSpace: 'nowrap' }}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {goalRows.map(row => (
                  <tr key={row.id}>
                    <td style={{ padding: '6px 10px', borderBottom: `1px solid ${d.border}`, color: d.text }}>
                      {row.label}
                      <span style={{ color: d.textMuted }}>
                        {` — ${describeGoalCondition(row.metric, row.operator, row.targetText)}`}
                      </span>
                    </td>
                    {row.cells.map((cell, i) => {
                      const color = cell.state === 'met' ? d.success : cell.state === 'missed' ? d.danger : d.textMuted;
                      const mark = cell.state === 'met' ? '✓' : cell.state === 'missed' ? '✗' : cell.state === 'pending' ? '…' : '—';
                      const detail = cell.state === 'pending'
                        ? 'running'
                        : cell.state === 'unknown'
                          ? 'not evaluated'
                          : cell.state === 'error'
                            ? 'did not run'
                            : cell.detailText;
                      return (
                        <td key={`${row.id}-${i}`} style={{ padding: '6px 10px', borderBottom: `1px solid ${d.border}`, color, whiteSpace: 'nowrap' }}>
                          <span style={{ fontWeight: t.fontWeight.semibold }}>{mark}</span>
                          {detail ? <span style={{ color: d.textMuted }}>{` ${detail}`}</span> : null}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isMobile && goalRows.length > 0 && (
        <div style={{ marginTop: t.space.lg }}>
          <h3 style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.bold, margin: '0 0 6px' }}>How each case meets its goals</h3>
          {goalRows.map(row => (
            <div key={row.id} style={{ background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: '8px 10px', marginBottom: t.space.sm }}>
              <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.text }}>{row.label}</div>
              <div style={{ fontSize: '11px', color: d.textMuted, marginBottom: 4 }}>
                {describeGoalCondition(row.metric, row.operator, row.targetText)}
              </div>
              {row.cells.map((cell, i) => {
                const color = cell.state === 'met' ? d.success : cell.state === 'missed' ? d.danger : d.textMuted;
                const mark = cell.state === 'met' ? '✓' : cell.state === 'missed' ? '✗' : cell.state === 'pending' ? '…' : '—';
                const detail = cell.state === 'pending'
                  ? 'running'
                  : cell.state === 'unknown'
                    ? 'not evaluated'
                    : cell.state === 'error'
                      ? 'did not run'
                      : cell.detailText;
                return (
                  <div key={`${row.id}-${i}`} style={{ display: 'flex', alignItems: 'baseline', gap: 6, fontSize: t.fontSize.xs }}>
                    <span style={{ fontWeight: t.fontWeight.semibold, color, minWidth: 12 }}>{mark}</span>
                    <span style={{ color: d.textMuted, flex: 1, minWidth: 0 }}>{variantLabels[i]}</span>
                    <span style={{ color }}>{detail}</span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {segmentChoices.length > 0 && (
        <SegmentPicker choices={segmentChoices} value={segment} onChange={onSegmentChange} />
      )}

      {visibleSeries.length > 0 ? (
        <>
          {headlines.length > 0 && <HeadlineNumbers runs={runs} results={results} headlines={headlines} model={model} />}
          <ResultsGridToolbar
            comparisonRuns={comparisonRuns}
            currentRunLabel="Baseline"
            startAtZero={startAtZero}
            onToggleStartAtZero={() => setStartAtZero(z => !z)}
          />
          {outputGroups ? chartLimit.groups.map(g => (
            <ResultsSubGroup key={g.subModel?.id ?? 'ungrouped'} subModel={g.subModel} count={g.items.length}>
              <ResultsPerVariableGrid
                model={model}
                seriesList={g.items}
                chartData={visibleChartData}
                comparisonRuns={comparisonRuns}
                hiddenKeys={NO_HIDDEN}
                emptyMessage={VISITOR_EMPTY}
                currentRunLabel="Baseline"
                showToolbar={false}
                startAtZero={startAtZero}
              />
            </ResultsSubGroup>
          )) : (
            <ResultsPerVariableGrid
              model={model}
              seriesList={chartLimit.groups[0]?.items ?? []}
              chartData={visibleChartData}
              comparisonRuns={comparisonRuns}
              hiddenKeys={NO_HIDDEN}
              emptyMessage={VISITOR_EMPTY}
              currentRunLabel="Baseline"
              showToolbar={false}
              startAtZero={startAtZero}
            />
          )}
          <ShowAllCharts hidden={chartLimit.hidden} onShow={() => setAllCharts(true)} />
        </>
      ) : (
        <p style={{ color: d.textMuted, fontSize: t.fontSize.sm }}>
          This model has no outputs to show.
        </p>
      )}

    </div>
  );
}

// Grey blocks in the shape of the chart grid, held while the baseline runs.
// Each frame says what it is waiting for, so a large model reads as
// "building" rather than as a page that has stalled.
function ChartPlaceholders({ count, isMobile, status }) {
  const { C: d } = useTheme();
  return (
    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(320px, 1fr))', gap: t.space.md }}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} data-testid="chart-placeholder" aria-hidden="true" style={{ background: d.surface, border: `1px dashed ${d.border}`, borderRadius: t.radius.md, padding: t.space.md, position: 'relative' }}>
          <div style={{ height: 12, width: '45%', background: d.border, borderRadius: 4, marginBottom: 12, opacity: 0.6 }} />
          <div style={{ height: 180, background: d.border, borderRadius: 4, opacity: 0.25 }} />
          {i === 0 && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: t.fontSize.xs, color: d.textMuted, textAlign: 'center', padding: t.space.md }}>
              {status}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
