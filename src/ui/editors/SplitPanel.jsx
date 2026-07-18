import React from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

export default function SplitPanel({ items = [], selectedId, onSelect, onAdd, addLabel, onDelete, children, emptyMessage = 'Select an item to edit.' }) {
  const { C: d } = useTheme();
  return React.createElement('div', { style: { display: 'flex', height: '100%', minHeight: 0 } },

    // ── Left panel ─────────────────────────────────────────────────────────
    React.createElement('div', {
      style: { width: '35%', borderRight: `1px solid ${d.border}`, display: 'flex', flexDirection: 'column', background: d.surfaceAlt },
    },

      // Add button — TOP, prominent
      React.createElement('div', { style: { padding: t.space.sm, borderBottom: `1px solid ${d.border}`, flexShrink: 0 } },
        React.createElement('button', {
          onClick: onAdd,
          style: {
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
            width: '100%', padding: '8px 12px',
            background: d.accent + '18',
            border: `1px solid ${d.accent}`,
            borderRadius: t.radius.md,
            cursor: 'pointer',
            fontSize: t.fontSize.sm,
            fontWeight: t.fontWeight.semibold,
            color: d.accent,
            transition: 'background 0.12s',
          },
          onMouseEnter: e => e.currentTarget.style.background = d.accent + '30',
          onMouseLeave: e => e.currentTarget.style.background = d.accent + '18',
        }, addLabel),
      ),

      // Scrollable list
      React.createElement('div', { style: { flex: 1, overflowY: 'auto' } },
        items.length === 0
          ? React.createElement('p', { style: { padding: t.space.lg, color: d.textMuted, fontSize: t.fontSize.sm, margin: 0 } }, 'None yet — use the button above to add one.')
          : items.map(item =>
            React.createElement('div', {
              key: item.id, role: 'button', tabIndex: 0,
              onClick: () => onSelect(item.id),
              onKeyDown: e => e.key === 'Enter' && onSelect(item.id),
              style: {
                padding: '10px 14px', cursor: 'pointer',
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                borderLeft: selectedId === item.id ? `3px solid ${d.accent}` : '3px solid transparent',
                background: selectedId === item.id ? d.surface : 'transparent',
                borderBottom: `1px solid ${d.border}22`,
              },
              onMouseEnter: e => { if (selectedId !== item.id) e.currentTarget.style.background = d.surface + 'aa'; },
              onMouseLeave: e => { if (selectedId !== item.id) e.currentTarget.style.background = 'transparent'; },
            },
              React.createElement('div', { style: { minWidth: 0 } },
                React.createElement('div', { style: { fontWeight: t.fontWeight.medium, fontSize: t.fontSize.sm, color: d.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, item.label),
                item.sublabel && React.createElement('div', { style: { fontSize: t.fontSize.xs, color: d.textMuted } }, item.sublabel),
              ),
              React.createElement('button', {
                'aria-label': `Delete ${item.label}`,
                onClick: e => { e.stopPropagation(); onDelete(item.id); },
                style: { background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '15px', padding: '0 4px', lineHeight: 1, flexShrink: 0 },
                onMouseEnter: e => e.currentTarget.style.color = d.danger,
                onMouseLeave: e => e.currentTarget.style.color = d.textMuted,
              }, '×'),
            ),
          ),
      ),
    ),

    // ── Right inspector ─────────────────────────────────────────────────────
    React.createElement('div', { style: { flex: 1, overflowY: 'auto', padding: t.space.lg, background: d.bg } },
      selectedId
        ? children
        : React.createElement('p', { style: { color: d.textMuted, fontSize: t.fontSize.sm } }, emptyMessage),
    ),
  );
}
