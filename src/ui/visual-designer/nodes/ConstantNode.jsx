import React from 'react';
import { Handle, Position } from '@xyflow/react';
import t from '../../shared/tokens.js';

export default function ConstantNode({ data, selected }) {
  return React.createElement('div', {
    style: {
      width: '72px', height: '72px', borderRadius: '50%',
      border: `2px dashed ${t.sdConstant.border}`, background: t.sdConstant.fill,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      textAlign: 'center', padding: '4px', boxSizing: 'border-box',
      boxShadow: selected ? `0 0 0 3px ${t.sdConstant.border}` : t.shadow.sm,
    },
  },
    React.createElement('div', { style: { fontSize: '9px', color: '#555', fontWeight: t.fontWeight.medium } }, data.name || 'Constant'),
    React.createElement('div', { style: { fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold, color: '#333' } }, String(data.value ?? '')),
    React.createElement(Handle, { type: 'source', position: Position.Right }),
  );
}
