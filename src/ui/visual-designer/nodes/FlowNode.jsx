import React from 'react';
import { Handle, Position } from '@xyflow/react';
import t from '../../shared/tokens.js';

export default function FlowNode({ data, selected }) {
  return React.createElement('div', {
    style: {
      width: '52px', height: '52px', borderRadius: '50%',
      border: `2px solid ${t.sdFlow.border}`,
      background: t.sdFlow.fill,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      boxShadow: selected ? `0 0 0 2px ${t.sdFlow.border}, 0 0 12px ${t.sdFlow.border}44` : 'none',
    },
  },
    React.createElement(Handle, { type: 'target', position: Position.Left,  style: { background: t.sdFlow.border } }),
    React.createElement('div', { style: { fontSize: '9px', textAlign: 'center', color: t.sdFlow.text, fontWeight: 600, padding: '2px', lineHeight: 1.1 } }, data.name || 'Flow'),
    React.createElement(Handle, { type: 'source', position: Position.Right, style: { background: t.sdFlow.border } }),
  );
}
