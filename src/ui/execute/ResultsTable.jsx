import React from 'react';
import t from '../shared/tokens.js';
import { buildResultsCsv } from '../../reports/csvExport.js';

function getVariableName(id, model) {
  const all = [
    ...(model.stocks || []),
    ...(model.flows || []),
    ...(model.auxiliaries || []),
    ...(model.constants || []),
  ];
  return all.find(v => v.id === id)?.name || id;
}

function downloadText(text, filename, mimeType) {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const thStyle = {
  textAlign: 'right', padding: '6px 10px', borderBottom: `1px solid ${t.surface.border}`,
  position: 'sticky', top: 0, background: t.white, fontWeight: t.fontWeight.semibold,
};
const tdStyle = { textAlign: 'right', padding: '4px 10px', borderBottom: '1px solid #f0f0f0' };

export default function ResultsTable({ result, model }) {
  if (!result || !result.timeAxis || result.timeAxis.length === 0) return null;
  const ids = Object.keys(result.timeSeries);

  function handleDownload() {
    const csv = buildResultsCsv(result, model);
    const safeName = (model.name || 'model').replace(/[^a-z0-9]+/gi, '_').toLowerCase();
    downloadText(csv, `${safeName}_results.csv`, 'text/csv');
  }

  return React.createElement('div', null,
    React.createElement('div', { style: { display: 'flex', justifyContent: 'flex-end', marginBottom: t.space.sm } },
      React.createElement('button', {
        onClick: handleDownload,
        style: { padding: '5px 12px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs },
      }, '⬇ Download CSV'),
    ),
    React.createElement('div', { style: { overflow: 'auto', maxHeight: '360px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md } },
      React.createElement('table', { style: { borderCollapse: 'collapse', width: '100%', fontSize: t.fontSize.xs } },
        React.createElement('thead', null,
          React.createElement('tr', null,
            React.createElement('th', { style: thStyle }, 'Time'),
            ...ids.map(id => React.createElement('th', { key: id, style: thStyle }, getVariableName(id, model))),
          ),
        ),
        React.createElement('tbody', null,
          ...result.timeAxis.map((time, i) => React.createElement('tr', { key: i },
            React.createElement('td', { style: tdStyle }, Math.round(time * 1000) / 1000),
            ...ids.map(id => {
              const v = result.timeSeries[id][i];
              return React.createElement('td', { key: id, style: tdStyle }, typeof v === 'number' ? Math.round(v * 10000) / 10000 : '');
            }),
          )),
        ),
      ),
    ),
  );
}
