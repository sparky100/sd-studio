import { useEffect, useMemo, useRef, useState } from 'react';
import { useBatchSimulation } from '../execute/useBatchSimulation.js';
import { buildComparisonRuns } from '../execute/comparisonRuns.js';
import { expandSeries, buildChartData, mergeComparisonData, filterChartDataToSeries, groupBySubModel } from '../execute/resultsSeries.js';
import ResultsPerVariableGrid, { ResultsGridToolbar } from '../execute/ResultsPerVariableGrid.jsx';
import ResultsSubGroup from '../execute/ResultsSubGroup.jsx';
import { applyOverrides, parseOverrideKey } from '../../engine/applyOverrides.js';
import { caseComparisonHtml, seriesPointsFromResult } from '../../reports/caseComparisonReport.js';
import { openAndPrintHtml, downloadBlob, safeFileStem } from '../../reports/reportDownload.js';
import { evaluateGoals } from '../../engine/goalsEvaluation.js';
import { runConfigFor } from '../execute/FitToDataPanel.jsx';
import { findVariable } from '../../engine/modelExplanation.js';
import { formatGoalValue } from '../shared/charts/formatValue.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { useMediaQuery } from '../shared/useMediaQuery.js';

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
    ...(model?.constants || []).map(c => [c.id, c.name]),
    ...(model?.stocks || []).map(st => [st.id, `${st.name} (starting value)`]),
  ]);
  return Object.entries(overrides || {}).map(([key, value]) => {
    const { id, element } = parseOverrideKey(key);
    const name = nameById.get(id) || id;
    return `${element ? `${name}[${element.split('|').join(', ')}]` : name} = ${value}`;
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

export default function PublishedCaseComparison({ model, cases, exposedOutputIds, config, download = null, onBaselineResult = null, onResults = null, initialResults = null }) {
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
  const chartData = useMemo(
    () => (baseResult ? buildChartData(baseResult, seriesList, model?.experimentDefaults) : []),
    [baseResult, seriesList, model],
  );
  const comparisonRuns = useMemo(
    () => buildComparisonRuns(results, cases || [], seriesList, model?.experimentDefaults),
    [results, cases, seriesList, model],
  );
  const merged = useMemo(
    () => mergeComparisonData(chartData, comparisonRuns),
    [chartData, comparisonRuns],
  );

  // Only the outputs the owner exposed are charted — the same rule the
  // interactive view follows.
  const visibleSeries = useMemo(
    () => (exposedOutputIds && exposedOutputIds.size > 0
      ? seriesList.filter(s => exposedOutputIds.has(s.id))
      : seriesList),
    [seriesList, exposedOutputIds],
  );
  const visibleChartData = useMemo(
    () => filterChartDataToSeries(merged, visibleSeries, comparisonRuns),
    [merged, visibleSeries, comparisonRuns],
  );
  // The outputs by sub-model, each group collapsible — the same grouping
  // the Run tab uses. Null (render flat) when the model has no sub-models
  // or everything shown sits in one.
  const outputGroups = useMemo(
    () => (model ? groupBySubModel(visibleSeries, model) : null),
    [visibleSeries, model],
  );

  // The goals table. Every goal, every variant, with the actual value
  // and whether it was met.
  const goalRows = useMemo(() => {
    if (!results || !model) return [];
    const goals = model.goals || [];
    if (goals.length === 0) return [];
    const perVariant = results.map(r => (r?.result ? evaluateGoals(goals, r.result, model) : []));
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
          const ev = evs[gi];
          if (!ev) return { state: 'error', detail: null };
          if (!ev.evaluated) return { state: 'unknown', detail: null };
          return { state: ev.pass ? 'met' : 'missed', detail: ev.actual, detailText: fmt(ev.actual) };
        }),
      };
    });
  }, [results, model]);

  const variantLabels = useMemo(
    () => (results || []).map((r, i) => (i === 0 ? 'Baseline' : r.label)),
    [results],
  );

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

      {visibleSeries.length > 0 ? (
        <>
          <ResultsGridToolbar
            comparisonRuns={comparisonRuns}
            currentRunLabel="Baseline"
            startAtZero={startAtZero}
            onToggleStartAtZero={() => setStartAtZero(z => !z)}
          />
          {outputGroups ? outputGroups.map(g => (
            <ResultsSubGroup key={g.subModel?.id ?? 'ungrouped'} subModel={g.subModel} count={g.items.length}>
              <ResultsPerVariableGrid
                model={model}
                seriesList={g.items}
                chartData={visibleChartData}
                comparisonRuns={comparisonRuns}
                hiddenKeys={NO_HIDDEN}
                currentRunLabel="Baseline"
                showToolbar={false}
                startAtZero={startAtZero}
              />
            </ResultsSubGroup>
          )) : (
            <ResultsPerVariableGrid
              model={model}
              seriesList={visibleSeries}
              chartData={visibleChartData}
              comparisonRuns={comparisonRuns}
              hiddenKeys={NO_HIDDEN}
              currentRunLabel="Baseline"
              showToolbar={false}
              startAtZero={startAtZero}
            />
          )}
        </>
      ) : (
        <p style={{ color: d.textMuted, fontSize: t.fontSize.sm }}>
          This model has no outputs to show.
        </p>
      )}

      {/* The matrix on a wide screen; on a phone the cards below replace
          it (both used to render on a phone). Only once every case is in:
          a table with columns missing reads as a verdict that is not. */}
      {complete && !isMobile && goalRows.length > 0 && (
        <div style={{ marginTop: t.space.lg }}>
          <h3 style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.bold, margin: '0 0 6px' }}>Goals</h3>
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
                      const mark = cell.state === 'met' ? '✓' : cell.state === 'missed' ? '✗' : '—';
                      const detail = cell.state === 'unknown'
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

      {/* On a phone the matrix does not fit: a goal label plus a column
          per case, with the numbers beside it, is a sideways scroll. So
          on a phone each goal becomes a card, with the cases listed
          under it. The same verdicts, read top to bottom instead of
          across. */}
      {complete && isMobile && goalRows.length > 0 && (
        <div style={{ marginTop: t.space.lg }}>
          <h3 style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.bold, margin: '0 0 6px' }}>Goals</h3>
          {goalRows.map(row => (
            <div key={row.id} style={{ background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: '8px 10px', marginBottom: t.space.sm }}>
              <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.text }}>{row.label}</div>
              <div style={{ fontSize: '11px', color: d.textMuted, marginBottom: 4 }}>
                {describeGoalCondition(row.metric, row.operator, row.targetText)}
              </div>
              {row.cells.map((cell, i) => {
                const color = cell.state === 'met' ? d.success : cell.state === 'missed' ? d.danger : d.textMuted;
                const mark = cell.state === 'met' ? '✓' : cell.state === 'missed' ? '✗' : '—';
                const detail = cell.state === 'unknown'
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
