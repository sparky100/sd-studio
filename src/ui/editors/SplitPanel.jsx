import React from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { useMediaQuery } from '../shared/useMediaQuery.js';

export default function SplitPanel({ items = [], selectedId, onSelect, onAdd, addLabel, onDelete, children, emptyMessage = 'Select an item to edit.' }) {
  const { C: d } = useTheme();
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);

  const list = React.createElement('div', {
    style: { width: isMobile ? '100%' : '35%', borderRight: isMobile ? 'none' : `1px solid ${d.border}`, display: 'flex', flexDirection: 'column', background: d.surfaceAlt, minHeight: 0 },
  },
    // Add button — TOP, prominent
    React.createElement('div', { style: { padding: t.space.sm, borderBottom: `1px solid ${d.border}`, flexShrink: 0 } },
      React.createElement('button', {
        onClick: onAdd,
        style: {
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
          width: '100%', minHeight: '40px', padding: '8px 12px',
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
              padding: '12px 14px', cursor: 'pointer', minHeight: '44px', boxSizing: 'border-box',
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
              style: { background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '17px', minWidth: '32px', minHeight: '32px', lineHeight: 1, flexShrink: 0 },
              onMouseEnter: e => e.currentTarget.style.color = d.danger,
              onMouseLeave: e => e.currentTarget.style.color = d.textMuted,
            }, '×'),
          ),
        ),
    ),
  );

  // Phones: single pane at a time — the list fills the screen, and picking
  // an item navigates to a full-width detail view with a Back button,
  // rather than squeezing a 35%-wide list and a cramped form side by side.
  if (isMobile) {
    if (!selectedId) return list;
    return React.createElement('div', { style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, background: d.bg } },
      React.createElement('button', {
        onClick: () => onSelect(null),
        style: {
          display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0,
          padding: '10px 14px', minHeight: '44px', boxSizing: 'border-box',
          background: d.surfaceAlt, border: 'none', borderBottom: `1px solid ${d.border}`,
          color: d.textMuted, fontSize: t.fontSize.sm, cursor: 'pointer', textAlign: 'left',
        },
      }, '‹ Back to list'),
      React.createElement('div', { style: { flex: 1, overflowY: 'auto', padding: t.space.lg } }, children),
    );
  }

  return React.createElement('div', { style: { display: 'flex', height: '100%', minHeight: 0 } },
    list,
    // ── Right inspector ─────────────────────────────────────────────────────
    React.createElement('div', { style: { flex: 1, overflowY: 'auto', padding: t.space.lg, background: d.bg } },
      selectedId
        ? children
        : React.createElement('p', { style: { color: d.textMuted, fontSize: t.fontSize.sm } }, emptyMessage),
    ),
  );
}
