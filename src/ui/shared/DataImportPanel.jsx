import React, { useMemo, useState } from 'react';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';
import { analyseTable, suggestColumns, buildPoints, firstUsableSheet } from './spreadsheetImport.js';

// Mapping step for an imported CSV or Excel file: pick the sheet (Excel), the
// time column and the value column, see what will be imported, then confirm.
// `sheets` is [{ name, rows }]; a CSV is a single sheet.
export default function DataImportPanel({ sheets, fileName, experimentDefaults, onImport, onCancel }) {
  const { C: d } = useTheme();
  const [sheetIdx, setSheetIdx] = useState(() => firstUsableSheet(sheets));
  const sheet = sheets[sheetIdx] || sheets[0];
  const analysis = useMemo(() => analyseTable(sheet.rows), [sheet]);
  const suggestion = useMemo(() => suggestColumns(analysis.columns), [analysis]);
  // A column choice belongs to a sheet; switching sheets drops it.
  const [choice, setChoice] = useState({ sheetIdx, timeCol: suggestion.timeCol, valueCol: suggestion.valueCol });
  const current = choice.sheetIdx === sheetIdx ? choice : { sheetIdx, ...suggestion };
  const { timeCol, valueCol } = current;

  const { points, issues } = useMemo(
    () => buildPoints(sheet.rows, { timeCol, valueCol, experimentDefaults }),
    [sheet, timeCol, valueCol, experimentDefaults],
  );
  const error = issues.find(i => i.level === 'error');
  const isWorkbook = /\.xlsx$/i.test(fileName || '');
  const timeIsDate = analysis.columns.find(c => c.index === timeCol)?.kind === 'date';

  const selStyle = {
    padding: '4px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm,
    background: d.inputBg, color: d.text, fontSize: t.fontSize.sm, maxWidth: '100%',
  };
  const label = { display: 'flex', flexDirection: 'column', gap: '2px', fontSize: t.fontSize.xs, color: d.textMuted };
  const btn = { fontSize: t.fontSize.xs, background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: '4px 10px', cursor: 'pointer' };

  const colOption = c => <option key={c.index} value={c.index}>{c.label} ({c.kind === 'date' ? 'dates' : c.kind === 'number' ? 'numbers' : 'text'})</option>;
  const setCol = (key, v) => setChoice({ ...current, [key]: v === '' ? null : Number(v) });

  return (
    <div role="group" aria-label="Import data" style={{ border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: t.space.sm, marginBottom: t.space.sm, background: d.surface }}>
      <div style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginBottom: t.space.xs }}>
        Importing <strong style={{ color: d.text }}>{fileName}</strong>. Nothing leaves your browser.
      </div>
      <div style={{ display: 'flex', gap: t.space.sm, flexWrap: 'wrap', marginBottom: t.space.xs }}>
        {sheets.length > 1 && (
          <label style={label}>Sheet
            <select aria-label="Sheet" value={sheetIdx} onChange={e => setSheetIdx(Number(e.target.value))} style={selStyle}>
              {sheets.map((s, i) => <option key={i} value={i}>{s.name}</option>)}
            </select>
          </label>
        )}
        <label style={label}>Date or time column
          <select aria-label="Time column" value={timeCol ?? ''} onChange={e => setCol('timeCol', e.target.value)} style={selStyle}>
            <option value="">Choose…</option>
            {analysis.columns.filter(c => c.kind !== 'text').map(colOption)}
          </select>
        </label>
        <label style={label}>Value column
          <select aria-label="Value column" value={valueCol ?? ''} onChange={e => setCol('valueCol', e.target.value)} style={selStyle}>
            <option value="">Choose…</option>
            {analysis.columns.filter(c => c.kind === 'number').map(colOption)}
          </select>
        </label>
      </div>

      {analysis.columns.length < 2 && (
        <div style={{ fontSize: t.fontSize.xs, color: d.danger }}>No table with dates or numbers in two columns was found in this sheet.</div>
      )}
      {issues.map((i, k) => (
        <div key={k} style={{ fontSize: t.fontSize.xs, color: i.level === 'error' ? d.danger : d.textMuted, marginBottom: '2px' }}>{i.text}</div>
      ))}
      {!error && points.length > 0 && (
        <div style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginBottom: t.space.xs }}>
          {points.length} point{points.length === 1 ? '' : 's'}
          {timeIsDate ? ', dates converted to model time' : ''}. First: time {points[0].time}, value {points[0].value}. Last: time {points[points.length - 1].time}, value {points[points.length - 1].value}.
        </div>
      )}

      <div style={{ display: 'flex', gap: t.space.sm }}>
        <button type="button" disabled={!!error || points.length === 0} onClick={() => onImport(points, { sheet: isWorkbook ? sheet.name : null, column: analysis.columns.find(c => c.index === valueCol)?.label ?? null })}
          style={{ ...btn, color: error || points.length === 0 ? d.textMuted : d.accent, cursor: error || points.length === 0 ? 'default' : 'pointer' }}>
          Import {points.length > 0 && !error ? `${points.length} points` : ''}
        </button>
        <button type="button" onClick={onCancel} style={{ ...btn, color: d.textMuted }}>Cancel</button>
      </div>
    </div>
  );
}
