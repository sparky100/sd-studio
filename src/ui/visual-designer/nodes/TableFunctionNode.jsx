import React from 'react';
import { Handle, Position } from '@xyflow/react';
import EditableLabel from './EditableLabel.jsx';
import t from '../../shared/tokens.js';

// 16px (not 12px) so the connection handle stays comfortably tappable on touch.
const handleStyle = { width: '16px', height: '16px', border: `2px solid ${t.dark.bg}`, background: t.sdTable.border };

export default function TableFunctionNode({ data, selected }) {
  return React.createElement('div', {
    style: {
      width: '76px', height: '76px', borderRadius: '50%',
      border: `2px solid ${selected ? t.sdTable.border : t.sdTable.border + '60'}`,
      background: t.sdTable.border + '15',
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      textAlign: 'center', padding: '4px', boxSizing: 'border-box',
      boxShadow: selected ? `0 0 0 2px ${t.sdTable.border}, 0 0 12px ${t.sdTable.border}44` : 'none',
      transition: 'border-color 0.15s, box-shadow 0.15s',
    },
  },
    React.createElement(Handle, { type: 'target', position: Position.Left,  style: handleStyle }),
    React.createElement('div', { style: { fontSize: '14px', color: t.sdTable.text } }, '📈'),
    React.createElement(EditableLabel, {
      value: data.name || 'Table', placeholder: 'Table', onCommit: data.onRename,
      style: { fontSize: '10px', fontWeight: 600, color: t.dark.text, lineHeight: 1.2, cursor: 'text' },
    }),
    React.createElement(Handle, { type: 'source', position: Position.Right, style: handleStyle }),
  );
}
