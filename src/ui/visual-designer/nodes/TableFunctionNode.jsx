import React from 'react';
import { Handle, Position } from '@xyflow/react';
import EditableLabel from './EditableLabel.jsx';
import { useTheme } from '../../shared/ThemeContext.jsx';

export default function TableFunctionNode({ data, selected }) {
  const { C: d } = useTheme();
  const hs = data.readOnly ? { background: 'transparent', opacity: 0, pointerEvents: 'none' } : { background: d.sdTable.border };

  return React.createElement('div', {
    style: {
      width: '76px', height: '76px', borderRadius: '50%',
      border: `2px solid ${selected ? d.sdTable.border : d.sdTable.border + '60'}`,
      background: d.sdTable.fill,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      textAlign: 'center', padding: '4px', boxSizing: 'border-box',
      boxShadow: selected ? `0 0 0 2px ${d.sdTable.border}, 0 0 12px ${d.sdTable.border}44` : 'none',
      transition: 'border-color 0.15s, box-shadow 0.15s',
    },
  },
    React.createElement(Handle, { type: 'target', position: Position.Left,  id: 'left',  style: hs }),
    React.createElement(Handle, { type: 'target', position: Position.Top,   id: 'top',   style: hs }),
    React.createElement('div', { style: { fontSize: '14px', color: d.sdTable.text } }, '📈'),
    React.createElement(EditableLabel, {
      value: data.name || 'Table', placeholder: 'Table', onCommit: data.onRename,
      style: { fontSize: '10px', fontWeight: 600, color: d.text, lineHeight: 1.2, cursor: 'text' },
    }),
    React.createElement(Handle, { type: 'source', position: Position.Right,  id: 'right',  style: hs }),
    React.createElement(Handle, { type: 'source', position: Position.Bottom, id: 'bottom', style: hs }),
  );
}
