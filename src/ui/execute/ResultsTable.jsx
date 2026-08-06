import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { buildResultsCsv, expandOutputColumns } from '../../reports/csvExport.js';
import { IconDownload } from '../shared/Icon.jsx';

function downloadText(text, filename, mimeType) {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ResultsTable({ result, model, hiddenKeys }) {
  const { C: d } = useTheme();
  if (!result || !result.timeAxis || result.timeAxis.length === 0) return null;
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

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: t.space.sm }}>
        <button
          onClick={handleDownload}
          style={{ padding: '5px 12px', display: 'flex', alignItems: 'center', gap: '5px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text }}
        ><IconDownload size={13} />Download CSV</button>
      </div>
      <div style={{ overflow: 'auto', maxHeight: '360px', border: `1px solid ${d.border}`, borderRadius: t.radius.md }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: t.fontSize.xs }}>
          <thead>
            <tr>
              <th style={thStyle}>Time</th>
              {columns.map((c, i) => <th key={`${c.id}::${c.element ?? ''}::${i}`} style={thStyle}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {result.timeAxis.map((time, i) => (
              <tr key={i}>
                <td style={tdStyle}>{Math.round(time * 1000) / 1000}</td>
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
