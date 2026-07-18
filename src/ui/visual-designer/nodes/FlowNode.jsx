import React from 'react';
import { Handle, Position } from '@xyflow/react';
import EditableLabel from './EditableLabel.jsx';
import { useTheme } from '../../shared/ThemeContext.jsx';

export default function FlowNode({ data, selected }) {
  const { C: d } = useTheme();
  // 16px (not 12px) so the connection handle stays comfortably tappable on touch.
  const handleStyle = { width: '16px', height: '16px', border: `2px solid ${d.bg}`, background: d.sdFlow.border };

  return React.createElement('div', {
    style: {
      width: '52px', height: '52px', borderRadius: '50%',
      border: `2px solid ${selected ? d.sdFlow.border : d.sdFlow.border + '60'}`,
      background: d.sdFlow.fill,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      boxShadow: selected ? `0 0 0 2px ${d.sdFlow.border}, 0 0 12px ${d.sdFlow.border}44` : 'none',
      transition: 'border-color 0.15s, box-shadow 0.15s',
    },
  },
    React.createElement(Handle, { type: 'target', position: Position.Left,  style: handleStyle }),
    React.createElement(EditableLabel, {
      value: data.name || 'Flow', placeholder: 'Flow', onCommit: data.onRename,
      style: { fontSize: '9px', textAlign: 'center', color: d.sdFlow.text, fontWeight: 600, padding: '2px', lineHeight: 1.1, cursor: 'text' },
    }),
    typeof data.scrubValue === 'number' && React.createElement('div', {
      style: { fontSize: '8px', fontWeight: 700, color: d.sdFlow.text, lineHeight: 1 },
    }, Math.round(data.scrubValue * 100) / 100),
    React.createElement(Handle, { type: 'source', position: Position.Right, style: handleStyle }),
  );
}
