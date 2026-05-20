import React from 'react';
import { Handle, Position } from '@xyflow/react';
import t from '../../shared/tokens.js';

export default function AuxiliaryNode({ data, selected }) {
  return React.createElement('div', {
    style: {
      width: '80px', height: '80px', borderRadius: '50%',
      border: `2px solid ${t.sdAux.border}`, background: t.sdAux.fill,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      textAlign: 'center', padding: '4px', boxSizing: 'border-box',
      boxShadow: selected ? `0 0 0 3px ${t.sdAux.border}` : t.shadow.sm,
    },
  },
    React.createElement(Handle, { type: 'target', position: Position.Left }),
    React.createElement(Handle, { type: 'target', position: Position.Top }),
    React.createElement('div', { style: { fontSize: t.fontSize.xs, fontWeight: t.fontWeight.medium, color: '#784212' } }, data.name || 'Aux'),
    data.units && React.createElement('div', { style: { fontSize: '9px', color: '#aaa' } }, data.units),
    React.createElement(Handle, { type: 'source', position: Position.Right }),
    React.createElement(Handle, { type: 'source', position: Position.Bottom }),
  );
}
