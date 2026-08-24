import React from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { IconTrash } from '../shared/Icon.jsx';

// Given an ORDERED list of chosen subscript-range ids, builds the patch to
// merge into a variable — dual-writing the legacy singular `subscript`
// field whenever there's exactly one dimension (so every pre-Phase-3 call
// site that still reads `.subscript` directly keeps working unchanged; see
// engine/subscriptUtils.js's getSubscripts doc comment for the full
// rationale). A variable with 2+ dimensions only ever sets `subscripts` —
// there's no singular field that could represent it.
export function subscriptFieldPatch(rangeIds) {
  if (rangeIds.length === 0) return { subscript: null, subscripts: [] };
  if (rangeIds.length === 1) return { subscript: rangeIds[0], subscripts: rangeIds };
  return { subscript: null, subscripts: rangeIds };
}

// Ordered multi-select "dimensions" picker for Stocks/Flows/Auxiliaries/
// Constants tabs. Reused rather than duplicated 4x — see
// docs/decisions/ADR-004-subscripts.md and the Phase 3 plan (multi-
// dimensional subscripts). Order matters here — it's the declared order
// used to build every composite element key ("East|Widget" vs
// "Widget|East"), so dimensions are added/removed/reordered explicitly
// rather than picked from an unordered checkbox list.
//
// `subscripts`: the variable's current ordered rangeId[] (use
// engine/subscriptUtils.js's getSubscripts(item) at the call site — this
// component doesn't itself know about the legacy singular field).
// `onChange(nextRangeIds)`: called with the complete new ordered array;
// callers typically wrap it with subscriptFieldPatch() before merging into
// the variable (see FormsEditor.jsx).
export default function SubscriptSelector({ model, subscripts, onChange }) {
  const { C: d } = useTheme();
  const inStyle = { width: '100%', boxSizing: 'border-box', padding: '7px 10px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, color: d.text, outline: 'none' };
  const ranges = model.subscriptRanges || [];
  if (ranges.length === 0) return null;

  const selected = subscripts || [];
  const rangeById = Object.fromEntries(ranges.map(r => [r.id, r]));
  const available = ranges.filter(r => !selected.includes(r.id));

  function addRange(rangeId) {
    if (!rangeId) return;
    onChange([...selected, rangeId]);
  }
  function removeAt(idx) {
    onChange(selected.filter((_, i) => i !== idx));
  }
  function moveAt(idx, dir) {
    const j = idx + dir;
    if (j < 0 || j >= selected.length) return;
    const next = [...selected];
    [next[idx], next[j]] = [next[j], next[idx]];
    onChange(next);
  }

  const rowBtnStyle = { padding: '2px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: 'none', color: d.textMuted, cursor: 'pointer', fontSize: '11px', lineHeight: 1 };

  return React.createElement('div', { style: { marginBottom: t.space.md } },
    React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, 'Subscript (optional)'),
    selected.length > 0 && React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: t.space.xs } },
      ...selected.map((rangeId, idx) => {
        const range = rangeById[rangeId];
        return React.createElement('div', {
          key: rangeId,
          style: { display: 'flex', alignItems: 'center', gap: '6px', padding: '5px 8px', background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.sm, fontSize: t.fontSize.sm },
        },
          React.createElement('span', { style: { color: d.textMuted, fontSize: '11px', fontFamily: t.fontMono } }, `${idx + 1}.`),
          React.createElement('span', { style: { flex: 1, color: d.text } }, range ? `${range.name} (${range.elements.length} elements)` : `Unknown range '${rangeId}'`),
          idx > 0 && React.createElement('button', { type: 'button', onClick: () => moveAt(idx, -1), style: rowBtnStyle, title: 'Move earlier' }, '↑'),
          idx < selected.length - 1 && React.createElement('button', { type: 'button', onClick: () => moveAt(idx, 1), style: rowBtnStyle, title: 'Move later' }, '↓'),
          React.createElement('button', { type: 'button', onClick: () => removeAt(idx), style: { ...rowBtnStyle, color: d.danger, display: 'flex', alignItems: 'center' }, title: 'Remove dimension', 'aria-label': `Remove ${range ? range.name : rangeId} dimension` }, React.createElement(IconTrash, { size: 12 })),
        );
      }),
    ),
    available.length > 0 && React.createElement('select', {
      value: '', onChange: e => addRange(e.target.value), style: inStyle,
    },
      React.createElement('option', { value: '' }, selected.length === 0 ? '(none — scalar)' : '+ Add another dimension…'),
      ...available.map(r => React.createElement('option', { key: r.id, value: r.id }, `${r.name} (${r.elements.length} elements)`)),
    ),
    selected.length > 0 && React.createElement('p', { style: { margin: '4px 0 0', fontSize: t.fontSize.xs, color: d.textMuted } },
      selected.length === 1
        ? 'One value per element, same equation. Reference a same-range variable bare, or Var[Element] for a specific element.'
        : `One value per combination of ${selected.map(id => rangeById[id]?.name ?? id).join(' × ')}, same equation. Reference a variable with these EXACT dimensions (same order) bare, or Var[${selected.map((_, i) => `Element${i + 1}`).join(', ')}] for a specific combination.`),
  );
}
