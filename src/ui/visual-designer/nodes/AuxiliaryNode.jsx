import React from 'react';
import { Handle, Position } from '@xyflow/react';
import EditableLabel from './EditableLabel.jsx';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

export default function AuxiliaryNode({ data, selected }) {
  const { C: d } = useTheme();
  // 16px (not 12px) so the connection handle stays comfortably tappable on touch.
  const handleStyle = { width: '16px', height: '16px', border: `2px solid ${d.bg}`, background: d.sdAux.border };

  return React.createElement('div', {
    style: {
      width: '84px', height: '84px', borderRadius: '50%',
      border: `2px solid ${selected ? d.sdAux.border : d.sdAux.border + '60'}`,
      background: d.sdAux.fill,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      textAlign: 'center', padding: '6px', boxSizing: 'border-box',
      boxShadow: selected ? `0 0 0 2px ${d.sdAux.border}, 0 0 12px ${d.sdAux.border}44` : 'none',
      transition: 'border-color 0.15s, box-shadow 0.15s',
    },
  },
    React.createElement(Handle, { type: 'target', position: Position.Left, style: handleStyle }),
    React.createElement(Handle, { type: 'target', position: Position.Top,  style: handleStyle }),
    React.createElement('div', { style: { fontSize: '9px', fontWeight: 'bold', letterSpacing: '0.08em', color: d.sdAux.text, textTransform: 'uppercase', marginBottom: '1px', opacity: 0.7 } }, 'AUX'),
    React.createElement(EditableLabel, {
      value: data.name || 'Aux', placeholder: 'Aux', onCommit: data.onRename,
      style: { fontSize: '11px', fontWeight: 600, color: d.text, lineHeight: 1.2, cursor: 'text', maxWidth: '64px', wordBreak: 'break-word', overflowWrap: 'break-word' },
    }),
    data.equation && data.equation !== '0' && React.createElement('div', {
      style: { fontSize: '9px', fontFamily: t.fontMono, color: d.textMuted, marginTop: '2px', maxWidth: '66px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
    }, `= ${data.equation}`),
    typeof data.scrubValue === 'number' && React.createElement('div', {
      style: { marginTop: '2px', fontSize: '10px', fontWeight: 700, color: d.sdAux.text },
    }, Math.round(data.scrubValue * 100) / 100),
    React.createElement(Handle, { type: 'source', position: Position.Right,  style: handleStyle }),
    React.createElement(Handle, { type: 'source', position: Position.Bottom, style: handleStyle }),
  );
}
