import React from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { buildResultsCsv, expandOutputColumns } from '../../reports/csvExport.js';

function downloadText(text, filename, mimeType) {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ResultsTable({ result, model }) {
  const { C: d } = useTheme();
  if (!result || !result.timeAxis || result.timeAxis.length === 0) return null;
  const columns = expandOutputColumns(result, model);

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

  return React.createElement('div', null,
    React.createElement('div', { style: { display: 'flex', justifyContent: 'flex-end', marginBottom: t.space.sm } },
      React.createElement('button', {
        onClick: handleDownload,
        style: { padding: '5px 12px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text },
      }, '⬇ Download CSV'),
    ),
    React.createElement('div', { style: { overflow: 'auto', maxHeight: '360px', border: `1px solid ${d.border}`, borderRadius: t.radius.md } },
      React.createElement('table', { style: { borderCollapse: 'collapse', width: '100%', fontSize: t.fontSize.xs } },
        React.createElement('thead', null,
          React.createElement('tr', null,
            React.createElement('th', { style: thStyle }, 'Time'),
            ...columns.map((c, i) => React.createElement('th', { key: `${c.id}::${c.element ?? ''}::${i}`, style: thStyle }, c.label)),
          ),
        ),
        React.createElement('tbody', null,
          ...result.timeAxis.map((time, i) => React.createElement('tr', { key: i },
            React.createElement('td', { style: tdStyle }, Math.round(time * 1000) / 1000),
            ...columns.map((c, ci) => {
              const raw = result.timeSeries[c.id][i];
              const v = c.element !== null ? raw?.[c.element] : raw;
              return React.createElement('td', { key: `${c.id}::${c.element ?? ''}::${ci}`, style: tdStyle }, typeof v === 'number' ? Math.round(v * 10000) / 10000 : '');
            }),
          )),
        ),
      ),
    ),
  );
}
