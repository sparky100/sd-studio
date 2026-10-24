import { useState, Fragment } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { buildResultsCsv, expandOutputColumns, columnHeaderLabel } from '../../reports/csvExport.js';
import { orderColumnsBySection } from './resultsSeries.js';
import { buildRunAnalysisJson, buildRunAnalysisMarkdown } from '../../reports/runAnalysisExport.js';
import { IconDownload, IconClipboard } from '../shared/Icon.jsx';
import { downloadText } from '../shared/downloadText.js';
import { isCalendarModeEnabled, dateForTime } from '../../engine/calendarTime.js';
import { formatDateAtStep, stepMsOf } from '../shared/charts/formatValue.js';

// `comparisons` (4A/FN-25, optional): [{ id, label, chartData, runAt, seed,
// config, model, result }] — each chartData built via resultsSeries.js's
// buildChartData against that run's OWN model/experimentDefaults (so a
// comparison run with a different SAVEPER/time axis still aligns correctly
// — see mergeComparisonData's own header). One extra column per base
// column per comparison, grouped immediately after it and labelled with
// the run's name. The trailing runAt/seed/config/model/result fields are
// only read by the JSON/Markdown export below (see `runs`) — every other
// consumer of `comparisons` only ever reads id/label/chartData.
//
// `runMeta` (optional): { id, label, runAt, seed, config, model } —
// describes the PRIMARY run `result` belongs to, for the same JSON/
// Markdown export. Omitted callers just get a less-described export (a
// bare "Untitled run" entry using the `model`/`result` props already
// passed) rather than losing the CSV export, which doesn't need it.
export default function ResultsTable({ result, model, hiddenKeys, dateMode, comparisons = [], runMeta = null }) {
  const { C: d } = useTheme();
  const [copyStatus, setCopyStatus] = useState(null); // 'copied' | 'failed' | null
  if (!result || !result.timeAxis || result.timeAxis.length === 0) return null;
  // Date column matches the charts' own axis decision: only when the user's
  // toggle is on AND the run's experiment config can actually produce dates
  // (isCalendarModeEnabled — a unitless/no-Start-Date model never shows it,
  // whatever dateMode says). The CSV download/copy stays a full dump with its
  // own date column regardless (csvExport.js already emits it).
  const showDates = dateMode && isCalendarModeEnabled(model?.experimentDefaults);
  const startDate = model?.experimentDefaults?.startDate;
  const timeUnit = model?.experimentDefaults?.timeUnit;
  const dateStepMs = showDates ? stepMsOf(result.timeAxis, time => dateForTime(startDate, time, timeUnit)?.valueOf()) : undefined;
  const allColumns = expandOutputColumns(result, model);
  // Same curation as Overlay/Per variable (see resultsSeries.js's
  // computeDefaultHiddenKeys) — a model can record dozens of columns, so
  // the table starts on the curated outputVariables set too, not every one.
  // The CSV export intentionally stays a full dump regardless (see
  // handleDownload below, which calls expandOutputColumns itself again) —
  // download is a "give me all the data" action, distinct from the
  // on-screen curated default.
  const columns = hiddenKeys
    ? allColumns.filter(c => !hiddenKeys.has(c.element !== null ? `${c.id}::${c.element}` : c.id))
    : allColumns;

  // The modeller's output sections, when they have arranged any: columns are
  // reordered to match and the header gains a group row. Null (nothing to
  // separate) leaves the flat table exactly as it was.
  const grouped = orderColumnsBySection(columns, model);
  const shownColumns = grouped ? grouped.items : columns;

  // Index each comparison's chartData rows by time so a lookup per table
  // row is O(1) — same time-value alignment as mergeComparisonData (not
  // row index), since a comparison run can have a different SAVEPER/time
  // axis (3D).
  const comparisonsByTime = comparisons.map(c => {
    const byTime = new Map();
    for (const row of c.chartData || []) byTime.set(row.time, row);
    return { id: c.id, label: c.label, byTime };
  });

  // The primary + comparison runs, in the shape runAnalysisExport.js's
  // buildRunAnalysisJson/Markdown expect — a run's parameters must come
  // from ITS OWN model (runMeta.model / c.model), not this component's
  // `model` prop, which is only ever the CURRENT run's snapshot; falling
  // back to it for an entry missing its own model is still better than
  // dropping that run's parameters entirely.
  const runs = [
    runMeta
      ? { ...runMeta, model: runMeta.model || model, result }
      : { label: 'Untitled run', model, result },
    ...comparisons.filter(c => c.result).map(c => ({
      id: c.id, label: c.label, runAt: c.runAt, seed: c.seed,
      config: c.config, model: c.model || model, result: c.result,
    })),
  ];

  const thStyle = {
    textAlign: 'right', padding: '6px 10px', borderBottom: `1px solid ${d.border}`,
    position: 'sticky', top: 0, background: d.surfaceAlt, color: d.text, fontWeight: t.fontWeight.semibold,
  };
  const tdStyle = { textAlign: 'right', padding: '4px 10px', borderBottom: `1px solid ${d.border}`, color: d.textMuted };

  const safeName = (model.name || 'model').replace(/[^a-z0-9]+/gi, '_').toLowerCase();

  function handleDownload() {
    const timeUnit = model?.experimentDefaults?.timeUnit;
  const dateStepMs = showDates ? stepMsOf(result.timeAxis, time => dateForTime(startDate, time, timeUnit)?.valueOf()) : undefined;
    const csv = buildResultsCsv(result, model, timeUnit, comparisons);
    downloadText(csv, `${safeName}_results.csv`, 'text/csv');
  }

  // JSON/Markdown exports (unlike the CSV above) bundle each run's
  // PARAMETERS alongside its results, one entry per run — the CSV only
  // ever contained output values, silently dropping the seed/settings/
  // constants that produced them (user report: "it exports the results
  // not the parameters associated with each run").
  function handleDownloadJson() {
    downloadText(buildRunAnalysisJson(runs), `${safeName}_runs.json`, 'application/json');
  }

  function handleDownloadMarkdown() {
    downloadText(buildRunAnalysisMarkdown(runs), `${safeName}_runs.md`, 'text/markdown');
  }

  // Same CSV the download button produces, straight to the clipboard for
  // pasting into an already-open spreadsheet instead of a file round-trip.
  function handleCopy() {
    const timeUnit = model?.experimentDefaults?.timeUnit;
  const dateStepMs = showDates ? stepMsOf(result.timeAxis, time => dateForTime(startDate, time, timeUnit)?.valueOf()) : undefined;
    const csv = buildResultsCsv(result, model, timeUnit, comparisons);
    if (!navigator.clipboard?.writeText) { setCopyStatus('failed'); return; }
    navigator.clipboard.writeText(csv).then(
      () => { setCopyStatus('copied'); setTimeout(() => setCopyStatus(null), 1500); },
      () => setCopyStatus('failed'),
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: t.space.sm, marginBottom: t.space.sm }}>
        {copyStatus === 'failed' && <span style={{ fontSize: t.fontSize.xs, color: d.danger }}>Clipboard unavailable</span>}
        <button
          onClick={handleCopy}
          style={{ padding: '5px 12px', display: 'flex', alignItems: 'center', gap: '5px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text }}
        ><IconClipboard size={13} />{copyStatus === 'copied' ? 'Copied!' : 'Copy CSV'}</button>
        <button
          onClick={handleDownload}
          style={{ padding: '5px 12px', display: 'flex', alignItems: 'center', gap: '5px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text }}
        ><IconDownload size={13} />Download CSV</button>
        {/* JSON/Markdown: each run's parameters (seed, settings, model
            constants) bundled together with its results — for analysis
            tooling or pasting a run's full context into an LLM, which the
            results-only CSV above can't provide. */}
        <button
          onClick={handleDownloadJson}
          style={{ padding: '5px 12px', display: 'flex', alignItems: 'center', gap: '5px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text }}
        ><IconDownload size={13} />Download JSON</button>
        <button
          onClick={handleDownloadMarkdown}
          style={{ padding: '5px 12px', display: 'flex', alignItems: 'center', gap: '5px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text }}
        ><IconDownload size={13} />Download Markdown</button>
      </div>
      <div style={{ overflow: 'auto', maxHeight: '360px', border: `1px solid ${d.border}`, borderRadius: t.radius.md }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: t.fontSize.xs }}>
          <thead>
            {grouped && (
              <tr>
                <th style={{ ...thStyle, rowSpan: 2 }}>{showDates ? 'Date' : 'Time'}</th>
                {grouped.groups.map(g => (
                  <th
                    key={g.key ?? 'other'}
                    colSpan={g.items.length * (1 + comparisonsByTime.length)}
                    style={{ ...thStyle, textAlign: 'center', borderLeft: `1px solid ${d.border}` }}
                  >
                    {g.section?.name || 'Other'}
                  </th>
                ))}
              </tr>
            )}
            <tr>
              {!grouped && <th style={thStyle}>{showDates ? 'Date' : 'Time'}</th>}
              {shownColumns.map((c, i) => (
                <Fragment key={`${c.id}::${c.element ?? ''}::${i}`}>
                  <th style={grouped ? { ...thStyle, top: 28 } : thStyle}>{columnHeaderLabel(c)}</th>
                  {comparisonsByTime.map(cmp => (
                    <th key={`cmp::${cmp.id}`} style={{ ...thStyle, top: grouped ? 28 : 0, color: d.textMuted, fontWeight: t.fontWeight.normal }}>
                      {`${columnHeaderLabel(c)} (${cmp.label})`}
                    </th>
                  ))}
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.timeAxis.map((time, i) => {
              // Same time-value join key as mergeComparisonData/buildRow's
              // rounding — matches the display value already computed below
              // for the non-date case, so the join key IS the on-screen time.
              const joinTime = Math.round(time * 1000) / 1000;
              return (
                <tr key={i}>
                  <td style={tdStyle}>
                    {showDates
                      ? formatDateAtStep(dateForTime(startDate, time, timeUnit).valueOf(), dateStepMs, timeUnit)
                      : joinTime}
                  </td>
                  {shownColumns.map((c, ci) => {
                    const raw = result.timeSeries[c.id][i];
                    const v = c.element !== null ? raw?.[c.element] : raw;
                    const key = c.element !== null ? `${c.id}::${c.element}` : c.id;
                    return (
                      <Fragment key={`${c.id}::${c.element ?? ''}::${ci}`}>
                        <td style={tdStyle}>{typeof v === 'number' ? Math.round(v * 10) / 10 : ''}</td>
                        {comparisonsByTime.map(cmp => {
                          const cmpRow = cmp.byTime.get(joinTime);
                          const cv = cmpRow?.[key];
                          return (
                            <td key={`cmp::${cmp.id}`} style={{ ...tdStyle, color: d.textMuted }}>
                              {typeof cv === 'number' ? Math.round(cv * 10) / 10 : ''}
                            </td>
                          );
                        })}
                      </Fragment>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
