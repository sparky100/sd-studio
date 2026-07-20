import React, { useState, useMemo } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

const SECTIONS = [
  { kind: 'stock',         label: 'Stocks',          icon: '▭',  colorKey: 'sdStock' },
  { kind: 'flow',          label: 'Flows',           icon: '▶',  colorKey: 'sdFlow' },
  { kind: 'auxiliary',     label: 'Auxiliaries',     icon: '◯',  colorKey: 'sdAux' },
  { kind: 'constant',      label: 'Constants',       icon: '⊙',  colorKey: 'sdConstant' },
  { kind: 'tableFunction', label: 'Table Functions', icon: '📈', colorKey: 'sdTable' },
];

const LIST_KEY = { stock: 'stocks', flow: 'flows', auxiliary: 'auxiliaries', constant: 'constants', tableFunction: 'tableFunctions' };

function itemValue(item, kind, scrubValues) {
  if (scrubValues && scrubValues[item.id] !== undefined) return Math.round(scrubValues[item.id]);
  if (kind === 'constant') return String(item.value ?? '');
  if (kind === 'stock') return item.initialEquation || '';
  if (kind === 'flow' || kind === 'auxiliary') return item.equation || '';
  if (kind === 'tableFunction') return item.interpolation || '';
  return '';
}

export default function VariableExplorer({ model, visibleTypes, onToggleType, onSelect, onAdd, onDragStart, scrubValues, onAutoLayout, onClearFocus, hasAutoLayout, hasFocus }) {
  const { C: d } = useTheme();
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState(false);

  const filtered = useMemo(() => {
    if (!search.trim()) return null;
    const q = search.toLowerCase();
    const result = {};
    for (const sec of SECTIONS) {
      const list = model[LIST_KEY[sec.kind]] || [];
      result[sec.kind] = list.filter(v => v.name?.toLowerCase().includes(q));
    }
    return result;
  }, [model, search]);

  if (collapsed) {
    return React.createElement('div', {
      style: { position: 'absolute', left: '12px', top: '12px', zIndex: 10, display: 'flex', flexDirection: 'column', gap: t.space.xs, pointerEvents: 'none' },
    },
      React.createElement('button', {
        onClick: () => setCollapsed(false), title: 'Expand Variable Explorer',
        style: { width: '44px', height: '44px', background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, color: d.textMuted, fontSize: '15px', cursor: 'pointer', boxShadow: t.shadow.sm, pointerEvents: 'auto' },
      }, '+'),
    );
  }

  return React.createElement('div', {
    style: {
      position: 'absolute', left: '12px', top: '12px', zIndex: 10, width: '220px', maxHeight: 'calc(100% - 24px)',
      background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
      boxShadow: t.shadow.md, display: 'flex', flexDirection: 'column', pointerEvents: 'none',
    },
  },
    // Header
    React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm, padding: t.space.sm, borderBottom: `1px solid ${d.border}`, pointerEvents: 'auto' } },
      React.createElement('input', {
        type: 'text', value: search, placeholder: 'Find…',
        onChange: e => setSearch(e.target.value),
        style: { flex: 1, boxSizing: 'border-box', padding: '5px 8px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm, fontSize: t.fontSize.xs, color: d.text, outline: 'none' },
      }),
      React.createElement('button', {
        onClick: () => setCollapsed(true), title: 'Collapse',
        style: { background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '14px', minWidth: '44px', minHeight: '44px', padding: 0, lineHeight: 1 },
      }, '✕'),
    ),

    // Footer actions
    (hasAutoLayout || hasFocus) && React.createElement('div', { style: { display: 'flex', gap: t.space.xs, padding: t.space.xs, borderTop: `1px solid ${d.border}`, pointerEvents: 'auto' } },
      hasAutoLayout && React.createElement('button', {
        onClick: onAutoLayout, title: 'Auto-layout',
        style: { flex: 1, padding: '4px 0', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, color: d.textMuted, fontSize: '11px', cursor: 'pointer' },
      }, '⇄ Auto'),
      hasFocus && React.createElement('button', {
        onClick: onClearFocus, title: 'Clear focus',
        style: { flex: 1, padding: '4px 0', background: 'none', border: `1px solid ${d.danger}55`, borderRadius: t.radius.sm, color: d.danger, fontSize: '11px', cursor: 'pointer' },
      }, '✕ Clear focus'),
    ),

    // Sections
    React.createElement('div', { style: { flex: 1, overflowY: 'auto', pointerEvents: 'auto' } },
      ...SECTIONS.map(sec => {
        const key = LIST_KEY[sec.kind];
        const items = (filtered ? filtered[sec.kind] : model[key]) || [];
        const isVisible = visibleTypes.has(sec.kind);
        const color = d[sec.colorKey]?.border || d.textMuted;

        return React.createElement('div', { key: sec.kind },
          // Section header
          React.createElement('div', {
            style: { display: 'flex', alignItems: 'center', gap: t.space.xs, padding: '6px 10px', borderBottom: `1px solid ${d.border}22`, cursor: 'pointer', pointerEvents: 'auto' },
            onClick: () => onToggleType(sec.kind),
          },
            React.createElement('span', { style: { fontSize: '13px', opacity: isVisible ? 1 : 0.3 } }, sec.icon),
            React.createElement('span', { style: { flex: 1, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, letterSpacing: '0.03em' } }, sec.label),
            React.createElement('span', { style: { fontSize: '10px', color: d.textMuted } }, items.length),
            React.createElement('button', {
              onClick: e => { e.stopPropagation(); onAdd(sec.kind); },
              style: { background: 'none', border: 'none', cursor: 'pointer', color: d.accent, fontSize: '14px', padding: 0, lineHeight: 1, pointerEvents: 'auto' },
            }, '+'),
          ),
          // Items
          ...items.map(item => {
            const val = itemValue(item, sec.kind, scrubValues);
            return React.createElement('div', {
              key: item.id, draggable: true,
              onClick: () => onSelect(item.id, sec.kind),
              onDragStart: e => { e.dataTransfer.setData('text/plain', sec.kind); e.dataTransfer.effectAllowed = 'copy'; },
              style: {
                display: 'flex', alignItems: 'center', gap: t.space.xs, padding: '4px 10px 4px 28px',
                borderBottom: `1px solid ${d.border}11`, cursor: 'pointer', pointerEvents: 'auto',
                opacity: isVisible ? 1 : 0.4,
              },
            },
              React.createElement('span', { style: { flex: 1, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.medium, color: d.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, item.name),
              val && React.createElement('span', { style: { fontSize: '10px', fontFamily: t.fontMono, color: d.textMuted, maxWidth: '80px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, val),
            );
          }),
        );
      }),
    ),
  );
}
