import React from 'react';
import { Handle, Position } from '@xyflow/react';
import EditableLabel from './EditableLabel.jsx';
import { useTheme } from '../../shared/ThemeContext.jsx';

export default function ConstantNode({ data, selected }) {
  const { C: d } = useTheme();
  const hs = data.readOnly ? { background: 'transparent', opacity: 0, pointerEvents: 'none' } : { background: d.sdConstant.border };

  return React.createElement('div', {
    style: {
      width: '76px', height: '76px', borderRadius: '50%',
      border: `2px dashed ${selected ? d.sdConstant.border : d.sdConstant.border + '60'}`,
      background: d.sdConstant.fill,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      textAlign: 'center', padding: '4px', boxSizing: 'border-box',
      boxShadow: selected ? `0 0 0 2px ${d.sdConstant.border}` : 'none',
      transition: 'border-color 0.15s, box-shadow 0.15s',
    },
  },
    React.createElement(EditableLabel, {
      value: data.name || 'Constant', placeholder: 'Constant', onCommit: data.onRename,
      style: { fontSize: '10px', color: d.sdConstant.text, fontWeight: 600, lineHeight: 1.2, cursor: 'text', maxWidth: '58px', wordBreak: 'break-word', overflowWrap: 'break-word' },
    }),
    React.createElement('div', { style: { fontSize: '12px', fontWeight: 'bold', color: d.text, marginTop: '2px' } }, String(data.value ?? '')),
    React.createElement(Handle, { type: 'source', position: Position.Top,   id: 'top',   style: hs }),
    React.createElement(Handle, { type: 'source', position: Position.Right, id: 'right', style: hs }),
  );
}
