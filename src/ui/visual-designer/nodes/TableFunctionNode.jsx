import React from 'react';
import { Handle, Position } from '@xyflow/react';
import t from '../../shared/tokens.js';

export default function TableFunctionNode({ data, selected }) {
  return React.createElement('div', {
    style: {
      width: '72px', height: '72px', borderRadius: '50%',
      border: `2px solid ${t.sdTable.border}`, background: t.sdTable.fill,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      textAlign: 'center', padding: '4px', boxSizing: 'border-box',
      boxShadow: selected ? `0 0 0 3px ${t.sdTable.border}` : t.shadow.sm,
    },
  },
    React.createElement(Handle, { type: 'target', position: Position.Left }),
    React.createElement('div', { style: { fontSize: '12px', color: t.sdTable.border } }, '📈'),
    React.createElement('div', { style: { fontSize: '9px', color: '#6C3483', fontWeight: t.fontWeight.medium, marginTop: '2px' } }, data.name || 'Table'),
    React.createElement(Handle, { type: 'source', position: Position.Right }),
  );
}
