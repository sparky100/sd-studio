import React from 'react';
import { Handle, Position } from '@xyflow/react';
import t from '../../shared/tokens.js';

export default function StockNode({ data, selected }) {
  return React.createElement('div', {
    style: {
      width: '140px', height: '60px', borderRadius: '8px',
      border: `2px solid ${t.sdStock.border}`,
      background: t.sdStock.fill,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      padding: '0 8px', boxSizing: 'border-box',
      boxShadow: selected ? `0 0 0 3px ${t.sdStock.border}` : t.shadow.sm,
    },
  },
    React.createElement(Handle, { type: 'target', position: Position.Top, id: 'top' }),
    React.createElement('div', { style: { fontWeight: t.fontWeight.bold, fontSize: t.fontSize.sm, textAlign: 'center', color: t.navy, lineHeight: 1.2 } }, data.name || 'Stock'),
    data.units && React.createElement('div', { style: { fontSize: t.fontSize.xs, color: '#888', marginTop: '2px' } }, data.units),
    React.createElement(Handle, { type: 'source', position: Position.Bottom, id: 'bottom' }),
  );
}
