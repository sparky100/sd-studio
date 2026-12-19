import React, { useRef, useState } from 'react';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';
import { timeSeriesToCsv } from './csvParse.js';
import { readWorkbook, readFileText, rowsFromCsvText, isExcelFile } from './spreadsheetImport.js';
import DataImportPanel from './DataImportPanel.jsx';
import { IconFile, IconDownload } from './Icon.jsx';
import { buildImportProvenance, editedSinceImport } from '../../engine/dataSeries.js';
import { isCalendarModeEnabled, dateForTime } from '../../engine/calendarTime.js';

// Reusable inline editor for an array of {time, value} points.
// Used for evidence dataPoints and reference-mode sketchData.
// Provides: point table, CSV import, CSV export, mini sparkline preview.
// `onChange(points, meta)`: after an import, `meta` carries the record fields
// that say where the numbers came from (`import`, `asOf`), so the caller saves
// them with the points in one update. `provenance` is the record's `import`
// block, shown under the table.
export default function DataPointsEditor({ points = [], onChange, label = 'Data points', stopTime, experimentDefaults, provenance = null }) {
  const { C: d } = useTheme();
  const csvRef = useRef(null);
  const [csvMsg, setCsvMsg] = useState(null);
  // A file waiting for its columns to be chosen: { fileName, sheets }.
  const [pending, setPending] = useState(null);

  const inStyle = {
    width: '100%', boxSizing: 'border-box', padding: '4px 6px',
    border: `1px solid ${d.border}`, borderRadius: t.radius.sm,
    background: d.inputBg, color: d.text, fontSize: t.fontSize.sm,
  };

  function updateRow(idx, field, value) {
    const v = Number(value);
    onChange(points.map((p, i) => i === idx ? { ...p, [field]: Number.isFinite(v) ? v : 0 } : p));
  }

  function addRow() {
    const lastTime = points.length > 0 ? points[points.length - 1].time : 0;
    const nextTime = Number.isFinite(lastTime) ? Math.round((lastTime + 1) * 100) / 100 : 0;
    onChange([...points, { time: nextTime, value: 0 }]);
  }

  function deleteRow(idx) {
    onChange(points.filter((_, i) => i !== idx));
  }

  async function handleFile(file) {
    setCsvMsg(null);
    try {
      let sheets;
      if (isExcelFile(file)) {
        sheets = await readWorkbook(file);
        if (sheets.length === 0) throw new Error('empty');
      } else {
        const text = await readFileText(file);
        sheets = [{ name: file.name, rows: rowsFromCsvText(text) }];
      }
      setPending({ fileName: file.name, sheets });
    } catch {
      setCsvMsg({ ok: false, text: isExcelFile(file) ? 'Could not read this Excel file. Only .xlsx workbooks are supported (save older .xls files as .xlsx).' : 'Failed to read file.' });
    }
  }

  function applyImport(data, info = {}) {
    const meta = {
      import: buildImportProvenance({ fileName: pending?.fileName, sheet: info.sheet, column: info.column, points: data }),
    };
    // The date of the newest point, when the model has a calendar to give one.
    if (data.length > 0 && isCalendarModeEnabled(experimentDefaults)) {
      const last = dateForTime(experimentDefaults.startDate, Math.max(...data.map(p => p.time)), experimentDefaults.timeUnit);
      if (last) meta.asOf = last.format('YYYY-MM-DD');
    }
    onChange(data, meta);
    setPending(null);
    setCsvMsg({ ok: true, text: `Imported ${data.length} points.` });
  }

  function handleExport() {
    const csv = timeSeriesToCsv(points);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'data.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  // Mini SVG sparkline
  const sparkH = 32;
  const sparkW = 120;
  const spark = (() => {
    if (points.length === 0) return null;
    const ts = points.map(p => p.time);
    const vs = points.map(p => p.value);
    const tMin = Math.min(...ts), tMax = Math.max(...ts);
    let vMin = Math.min(...vs), vMax = Math.max(...vs);
    if (vMin === vMax) { vMin -= 1; vMax += 1; }
    const pad = 4;
    const toX = t => pad + ((t - tMin) / (tMax - tMin || 1)) * (sparkW - 2 * pad);
    const toY = v => pad + (1 - (v - vMin) / (vMax - vMin || 1)) * (sparkH - 2 * pad);
    const dPath = points
      .sort((a, b) => a.time - b.time)
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.time).toFixed(1)} ${toY(p.value).toFixed(1)}`)
      .join(' ');
    return (
      <svg width={sparkW} height={sparkH} style={{ flexShrink: 0, marginLeft: 'auto' }}>
        <path d={dPath} fill="none" stroke={d.accent} strokeWidth={2} />
      </svg>
    );
  })();

  const outOfRange = stopTime != null && points.some(p => p.time > stopTime);

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, marginBottom: t.space.xs }}>
        <span style={{ fontSize: t.fontSize.xs, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</span>
        {spark}
      </div>

      {pending && (
        <DataImportPanel
          sheets={pending.sheets} fileName={pending.fileName} experimentDefaults={experimentDefaults}
          onImport={applyImport} onCancel={() => setPending(null)}
        />
      )}

      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: t.space.sm, fontSize: t.fontSize.xs }}>
        <thead>
          <tr>
            <th style={{ textAlign: 'left', padding: '4px', borderBottom: `1px solid ${d.border}`, color: d.textMuted }}>Time</th>
            <th style={{ textAlign: 'left', padding: '4px', borderBottom: `1px solid ${d.border}`, color: d.textMuted }}>Value</th>
            <th style={{ width: '24px' }}></th>
          </tr>
        </thead>
        <tbody>
          {points.map((row, i) => (
            <tr key={i}>
              <td style={{ padding: '2px 4px' }}>
                <input type="number" step="any" value={row.time} onChange={e => updateRow(i, 'time', e.target.value)} style={inStyle} />
              </td>
              <td style={{ padding: '2px 4px' }}>
                <input type="number" step="any" value={row.value} onChange={e => updateRow(i, 'value', e.target.value)} style={inStyle} />
              </td>
              <td style={{ padding: '2px 4px' }}>
                <button onClick={() => deleteRow(i)} aria-label="Delete row" style={{ background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '14px' }}>×</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {provenance && (
        <div style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginBottom: t.space.xs }}>
          Imported from <strong style={{ color: d.text }}>{provenance.fileName}</strong>
          {provenance.sheet ? `, sheet ${provenance.sheet}` : ''}{provenance.column ? `, column ${provenance.column}` : ''}
          {`, ${provenance.rows} rows, ${String(provenance.importedAt || '').slice(0, 10)}`}.
          {editedSinceImport({ import: provenance, dataPoints: points }) && <span style={{ color: d.warning }}> Edited since the import.</span>}
        </div>
      )}

      {outOfRange && (
        <div style={{ fontSize: t.fontSize.xs, color: d.warning, marginBottom: t.space.xs }}>
          One or more points are beyond the current stop time ({stopTime}).
        </div>
      )}

      <div style={{ display: 'flex', gap: t.space.sm, alignItems: 'center', flexWrap: 'wrap' }}>
        <button onClick={addRow} style={{ fontSize: t.fontSize.xs, color: d.accent, background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: '4px 8px', cursor: 'pointer' }}>
          + Add row
        </button>
        <button onClick={() => csvRef.current?.click()} style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: t.fontSize.xs, color: d.accent, background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: '4px 8px', cursor: 'pointer' }}>
          <IconFile size={12} />Import CSV / Excel
        </button>
        <button onClick={handleExport} disabled={points.length === 0} style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: t.fontSize.xs, color: points.length ? d.accent : d.textMuted, background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: '4px 8px', cursor: points.length ? 'pointer' : 'default' }}>
          <IconDownload size={12} />Export CSV
        </button>
        <input
          ref={csvRef} type="file" accept=".csv,.tsv,.txt,.xlsx"
          style={{ display: 'none' }}
          onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) handleFile(file);
          }}
        />
        {csvMsg && <span style={{ fontSize: t.fontSize.xs, color: csvMsg.ok ? d.success : d.danger }}>{csvMsg.text}</span>}
      </div>
    </div>
  );
}
