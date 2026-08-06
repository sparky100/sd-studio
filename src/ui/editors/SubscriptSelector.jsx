import React from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// Shared "Group" (subscript) dropdown for Amounts/Rates/Calculations/Constants tabs.
// Reused rather than duplicated 4x — see docs/decisions/ADR-004-subscripts.md.
export default function SubscriptSelector({ model, value, onChange }) {
  const { C: d } = useTheme();
  const inStyle = { width: '100%', boxSizing: 'border-box', padding: '7px 10px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, color: d.text, outline: 'none' };
  const ranges = model.subscriptRanges || [];
  if (ranges.length === 0) return null;

  return React.createElement('div', { style: { marginBottom: t.space.md } },
    React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, 'Subscript (optional)'),
    React.createElement('select', {
      value: value || '', onChange: e => onChange(e.target.value || null), style: inStyle,
    },
      React.createElement('option', { value: '' }, '(none — scalar)'),
      ...ranges.map(r => React.createElement('option', { key: r.id, value: r.id }, `${r.name} (${r.elements.length} elements)`)),
    ),
    value && React.createElement('p', { style: { margin: '4px 0 0', fontSize: t.fontSize.xs, color: d.textMuted } },
      'One value per element, same equation. Reference a same-range variable bare, or Var[Element] for a specific element.'),
  );
}
