import React from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// Shared "Sub-model" dropdown for Stocks/Flows/Auxiliaries/Constants/
// Table-Function tabs — the same field that groups a variable into a container
// on the Draw canvas (ADR-024). Mirrors SubscriptSelector.jsx; upgrades
// ADR-007's original sector-tagging concept in place.
export default function SectorSelector({ model, value, onChange }) {
  const { C: d } = useTheme();
  const inStyle = { width: '100%', boxSizing: 'border-box', padding: '7px 10px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, color: d.text, outline: 'none' };
  const sectors = model.subModels || model.sectors || [];
  if (sectors.length === 0) return null;

  return React.createElement('div', { style: { marginBottom: t.space.md } },
    React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, 'Sub-model (optional)'),
    React.createElement('select', {
      value: value || '', onChange: e => onChange(e.target.value || null), style: inStyle,
    },
      React.createElement('option', { value: '' }, '(none)'),
      ...sectors.map(s => React.createElement('option', { key: s.id, value: s.id }, s.name)),
    ),
  );
}
