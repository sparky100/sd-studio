import React from 'react';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';
import { EXPECTED_UPDATE_OPTIONS, nextDue } from '../../engine/dataSeries.js';

// The fields that turn an evidence record's data into a series an equation can
// read with DATA(series) (ADR-047): its name, unit, how to read between
// points, and how often it is updated. `onChange(patch)` patches the record.
export default function DataSeriesFields({ record, onChange }) {
  const { C: d } = useTheme();
  const name = record.seriesName || '';
  const validName = name === '' || /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);
  const inStyle = {
    width: '100%', boxSizing: 'border-box', padding: '4px 6px',
    border: `1px solid ${d.border}`, borderRadius: t.radius.sm,
    background: d.inputBg, color: d.text, fontSize: t.fontSize.sm,
  };
  const label = { display: 'flex', flexDirection: 'column', gap: '2px', fontSize: t.fontSize.xs, color: d.textMuted, flex: '1 1 120px', minWidth: 0 };
  const due = nextDue(record);
  // An empty field removes the property, so a record with no series stays as it was.
  const set = (key, value) => onChange({ [key]: value === '' ? undefined : value });

  return (
    <div role="group" aria-label="Use in equations" style={{ marginTop: t.space.sm, paddingTop: t.space.sm, borderTop: `1px solid ${d.border}` }}>
      <div style={{ fontSize: t.fontSize.xs, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: t.space.xs }}>Use in equations</div>
      <div style={{ display: 'flex', gap: t.space.sm, flexWrap: 'wrap' }}>
        <label style={label}>Series name
          <input type="text" value={name} placeholder="e.g. cap_unit_rate" aria-label="Series name"
            onChange={e => set('seriesName', e.target.value.trim())} style={inStyle} />
        </label>
        <label style={label}>Unit
          <input type="text" value={record.unit || ''} placeholder="e.g. p/kWh" aria-label="Series unit"
            onChange={e => set('unit', e.target.value)} style={inStyle} />
        </label>
        <label style={label}>Between points
          <select value={record.between === 'step' ? 'step' : 'linear'} aria-label="Between points"
            onChange={e => set('between', e.target.value === 'linear' ? '' : e.target.value)} style={inStyle}>
            <option value="linear">Join with a line</option>
            <option value="step">Hold until the next point</option>
          </select>
        </label>
        <label style={label}>Updated
          <select value={record.expectedUpdate || ''} aria-label="Expected update"
            onChange={e => set('expectedUpdate', e.target.value)} style={inStyle}>
            <option value="">Not on a schedule</option>
            {EXPECTED_UPDATE_OPTIONS.map(o => <option key={o} value={o}>{o[0].toUpperCase() + o.slice(1)}</option>)}
          </select>
        </label>
        <label style={label}>Data to
          <input type="date" value={record.asOf || ''} aria-label="Data as of" onChange={e => set('asOf', e.target.value)} style={inStyle} />
        </label>
      </div>
      {!validName && (
        <div style={{ fontSize: t.fontSize.xs, color: d.danger, marginTop: t.space.xs }}>
          Use letters, digits and underscores, starting with a letter, so a formula can write it.
        </div>
      )}
      {name && validName && (
        <div style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginTop: t.space.xs }}>
          Write <code>DATA({name})</code> in an equation to read it at the current time; <code>DATA({name}, formula)</code> uses the formula where the data runs out.
          {due ? ` Next update due ${due}.` : ''}
        </div>
      )}
    </div>
  );
}
