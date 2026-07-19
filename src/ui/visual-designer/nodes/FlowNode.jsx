import React from 'react';
import { Handle, Position } from '@xyflow/react';
import EditableLabel from './EditableLabel.jsx';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

export default function FlowNode({ data, selected }) {
  const { C: d } = useTheme();
  // 16px (not 12px) so the connection handle stays comfortably tappable on touch.
  const handleStyle = { width: '16px', height: '16px', border: `2px solid ${d.bg}`, background: d.sdFlow.border };

  return React.createElement('div', {
    style: {
      width: '64px', height: '64px', borderRadius: '50%',
      border: `2px solid ${selected ? d.sdFlow.border : d.sdFlow.border + '60'}`,
      background: d.sdFlow.fill,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      padding: '6px', boxSizing: 'border-box',
      boxShadow: selected ? `0 0 0 2px ${d.sdFlow.border}, 0 0 12px ${d.sdFlow.border}44` : 'none',
      transition: 'border-color 0.15s, box-shadow 0.15s',
    },
  },
    React.createElement(Handle, { type: 'target', position: Position.Left,  style: handleStyle }),
    React.createElement(EditableLabel, {
      value: data.name || 'Flow', placeholder: 'Flow', onCommit: data.onRename,
      // maxWidth keeps long names wrapping *inside* the circle instead of
      // overflowing past it — the connection handles paint on top of any
      // overflow, silently swallowing the first/last few characters.
      style: { fontSize: '9px', textAlign: 'center', color: d.sdFlow.text, fontWeight: 600, lineHeight: 1.15, cursor: 'text', maxWidth: '48px', wordBreak: 'break-word', overflowWrap: 'break-word' },
    }),
    data.equation && data.equation !== '0' && React.createElement('div', {
      style: { fontSize: '8px', fontFamily: t.fontMono, color: d.textMuted, marginTop: '1px', maxWidth: '50px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
    }, `= ${data.equation}`),
    typeof data.scrubValue === 'number' && React.createElement('div', {
      style: { fontSize: '8px', fontWeight: 700, color: d.sdFlow.text, lineHeight: 1 },
    }, Math.round(data.scrubValue * 100) / 100),
    React.createElement(Handle, { type: 'source', position: Position.Right, style: handleStyle }),
  );
}
