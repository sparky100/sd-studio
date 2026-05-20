import React from 'react';
import { Handle, Position } from '@xyflow/react';
import t from '../../shared/tokens.js';

export default function FlowNode({ data, selected }) {
  return React.createElement('div', {
    style: {
      width: '48px', height: '48px', borderRadius: '50%',
      border: `2px solid ${t.sdFlow.border}`, background: t.sdFlow.fill,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      boxShadow: selected ? `0 0 0 3px ${t.sdFlow.border}` : t.shadow.sm,
      position: 'relative',
    },
  },
    React.createElement(Handle, { type: 'target', position: Position.Left, id: 'left' }),
    React.createElement('div', { style: { fontSize: '9px', textAlign: 'center', color: '#1E8449', fontWeight: t.fontWeight.medium, padding: '2px' } }, data.name || 'Flow'),
    React.createElement(Handle, { type: 'source', position: Position.Right, id: 'right' }),
  );
}
