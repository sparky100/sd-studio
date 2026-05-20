import React from 'react';
import { Handle, Position } from '@xyflow/react';
import t from '../../shared/tokens.js';

export default function ConstantNode({ data, selected }) {
  return React.createElement('div', {
    style: {
      width: '76px', height: '76px', borderRadius: '50%',
      border: `2px dashed ${t.sdConstant.border}`,
      background: t.sdConstant.fill,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      textAlign: 'center', padding: '4px', boxSizing: 'border-box',
      boxShadow: selected ? `0 0 0 2px ${t.sdConstant.border}` : 'none',
    },
  },
    React.createElement('div', { style: { fontSize: '10px', color: t.sdConstant.text, fontWeight: 600, lineHeight: 1.2 } }, data.name || 'Constant'),
    React.createElement('div', { style: { fontSize: '12px', fontWeight: 'bold', color: t.dark.text, marginTop: '2px' } }, String(data.value ?? '')),
    React.createElement(Handle, { type: 'source', position: Position.Right, style: { background: t.sdConstant.border } }),
  );
}
