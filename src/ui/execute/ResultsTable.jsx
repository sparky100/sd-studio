import { useState } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { buildResultsCsv, expandOutputColumns, columnHeaderLabel } from '../../reports/csvExport.js';
import { IconDownload, IconClipboard } from '../shared/Icon.jsx';
import { downloadText } from '../shared/downloadText.js';
import { isCalendarModeEnabled, dateForTime } from '../../engine/calendarTime.js';
import { formatDateTick } from '../shared/charts/formatValue.js';

export default function ResultsTable({ result, model, hiddenKeys, dateMode }) {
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

  const thStyle = {
    textAlign: 'right', padding: '6px 10px', borderBottom: `1px solid ${d.border}`,
    position: 'sticky', top: 0, background: d.surfaceAlt, color: d.text, fontWeight: t.fontWeight.semibold,
  };
  const tdStyle = { textAlign: 'right', padding: '4px 10px', borderBottom: `1px solid ${d.border}`, color: d.textMuted };

  function handleDownload() {
    const timeUnit = model?.experimentDefaults?.timeUnit;
    const csv = buildResultsCsv(result, model, timeUnit);
    const safeName = (model.name || 'model').replace(/[^a-z0-9]+/gi, '_').toLowerCase();
    downloadText(csv, `${safeName}_results.csv`, 'text/csv');
  }

  // Same CSV the download button produces, straight to the clipboard for
  // pasting into an already-open spreadsheet instead of a file round-trip.
  function handleCopy() {
    const timeUnit = model?.experimentDefaults?.timeUnit;
    const csv = buildResultsCsv(result, model, timeUnit);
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
      </div>
      <div style={{ overflow: 'auto', maxHeight: '360px', border: `1px solid ${d.border}`, borderRadius: t.radius.md }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: t.fontSize.xs }}>
          <thead>
            <tr>
              <th style={thStyle}>{showDates ? 'Date' : 'Time'}</th>
              {columns.map((c, i) => <th key={`${c.id}::${c.element ?? ''}::${i}`} style={thStyle}>{columnHeaderLabel(c)}</th>)}
            </tr>
          </thead>
          <tbody>
            {result.timeAxis.map((time, i) => (
              <tr key={i}>
                <td style={tdStyle}>
                  {showDates
                    ? formatDateTick(dateForTime(startDate, time, timeUnit).valueOf(), timeUnit)
                    : Math.round(time * 1000) / 1000}
                </td>
                {columns.map((c, ci) => {
                  const raw = result.timeSeries[c.id][i];
                  const v = c.element !== null ? raw?.[c.element] : raw;
                  return <td key={`${c.id}::${c.element ?? ''}::${ci}`} style={tdStyle}>{typeof v === 'number' ? Math.round(v * 10) / 10 : ''}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
