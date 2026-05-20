import React from 'react';
import { Handle, Position } from '@xyflow/react';
import t from '../../shared/tokens.js';

export default function TableFunctionNode({ data, selected }) {
  return React.createElement('div', {
    style: {
      width: '76px', height: '76px', borderRadius: '50%',
      border: `2px solid ${t.sdTable.border}`,
      background: t.sdTable.fill,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      textAlign: 'center', padding: '4px', boxSizing: 'border-box',
      boxShadow: selected ? `0 0 0 2px ${t.sdTable.border}, 0 0 12px ${t.sdTable.border}44` : 'none',
    },
  },
    React.createElement(Handle, { type: 'target', position: Position.Left,  style: { background: t.sdTable.border } }),
    React.createElement('div', { style: { fontSize: '14px', color: t.sdTable.text } }, '📈'),
    React.createElement('div', { style: { fontSize: '10px', fontWeight: 600, color: t.dark.text, lineHeight: 1.2 } }, data.name || 'Table'),
    React.createElement(Handle, { type: 'source', position: Position.Right, style: { background: t.sdTable.border } }),
  );
}
