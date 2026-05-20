import React from 'react';
import { Handle, Position } from '@xyflow/react';
import t from '../../shared/tokens.js';

export default function StockNode({ data, selected }) {
  return React.createElement('div', {
    style: {
      width: '140px', minHeight: '60px',
      borderRadius: '6px',
      border: `2px solid ${t.sdStock.border}`,
      background: t.sdStock.fill,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      padding: '6px 8px', boxSizing: 'border-box',
      boxShadow: selected ? `0 0 0 2px ${t.sdStock.border}, 0 0 12px ${t.sdStock.border}44` : 'none',
    },
  },
    React.createElement(Handle, { type: 'target', position: Position.Left,  id: 'left',  style: { background: t.sdStock.border } }),
    React.createElement(Handle, { type: 'target', position: Position.Top,   id: 'top',   style: { background: t.sdStock.border } }),
    React.createElement('div', { style: { fontSize: '9px', fontWeight: 'bold', letterSpacing: '0.08em', color: t.sdStock.text, textTransform: 'uppercase', marginBottom: '2px', opacity: 0.7 } }, 'STOCK'),
    React.createElement('div', { style: { fontWeight: 600, fontSize: '13px', textAlign: 'center', color: t.dark.text, lineHeight: 1.2 } }, data.name || 'Stock'),
    data.units && React.createElement('div', { style: { fontSize: '10px', color: t.dark.textMuted, marginTop: '2px' } }, data.units),
    React.createElement(Handle, { type: 'source', position: Position.Right,  id: 'right',  style: { background: t.sdStock.border } }),
    React.createElement(Handle, { type: 'source', position: Position.Bottom, id: 'bottom', style: { background: t.sdStock.border } }),
  );
}
