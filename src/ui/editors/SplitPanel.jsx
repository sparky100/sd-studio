import React from 'react';
import t from '../shared/tokens.js';

export default function SplitPanel({ items = [], selectedId, onSelect, onAdd, addLabel, onDelete, children, emptyMessage = 'Select an item to edit.' }) {
  return React.createElement('div', { style: { display: 'flex', height: '100%', minHeight: 0 } },
    // Left list
    React.createElement('div', {
      style: { width: '35%', borderRight: `1px solid ${t.surface.border}`, overflowY: 'auto', display: 'flex', flexDirection: 'column' },
    },
      React.createElement('div', { style: { flex: 1, overflowY: 'auto' } },
        items.length === 0 && React.createElement('p', { style: { padding: t.space.lg, color: '#999', fontSize: t.fontSize.sm } }, 'None yet.'),
        ...items.map(item =>
          React.createElement('div', {
            key: item.id,
            role: 'button',
            tabIndex: 0,
            onClick: () => onSelect(item.id),
            onKeyDown: e => e.key === 'Enter' && onSelect(item.id),
            style: {
              padding: '10px 14px',
              cursor: 'pointer',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              borderLeft: selectedId === item.id ? `3px solid ${t.navy}` : '3px solid transparent',
              background: selectedId === item.id ? t.surface.selected : 'transparent',
            },
            onMouseEnter: e => { if (selectedId !== item.id) e.currentTarget.style.background = t.surface.hover; },
            onMouseLeave: e => { if (selectedId !== item.id) e.currentTarget.style.background = 'transparent'; },
          },
            React.createElement('div', null,
              React.createElement('div', { style: { fontWeight: t.fontWeight.medium, fontSize: t.fontSize.sm } }, item.label),
              item.sublabel && React.createElement('div', { style: { fontSize: t.fontSize.xs, color: '#888' } }, item.sublabel),
            ),
            React.createElement('button', {
              'aria-label': `Delete ${item.label}`,
              onClick: e => { e.stopPropagation(); onDelete(item.id); },
              style: { background: 'none', border: 'none', cursor: 'pointer', color: '#bbb', fontSize: '16px', padding: '0 4px', lineHeight: 1 },
              onMouseEnter: e => e.currentTarget.style.color = t.danger,
              onMouseLeave: e => e.currentTarget.style.color = '#bbb',
            }, '×'),
          ),
        ),
      ),
      React.createElement('button', {
        onClick: onAdd,
        style: {
          display: 'block', width: '100%', padding: '10px', border: 'none',
          borderTop: `1px solid ${t.surface.border}`, background: 'none',
          cursor: 'pointer', fontSize: t.fontSize.sm, color: t.navy,
          fontWeight: t.fontWeight.medium,
        },
      }, addLabel),
    ),

    // Right inspector
    React.createElement('div', { style: { flex: 1, overflowY: 'auto', padding: t.space.lg } },
      selectedId
        ? children
        : React.createElement('p', { style: { color: '#999', fontSize: t.fontSize.sm } }, emptyMessage),
    ),
  );
}
