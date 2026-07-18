import React from 'react';
import { Handle, Position } from '@xyflow/react';
import EditableLabel from './EditableLabel.jsx';
import t from '../../shared/tokens.js';

// 16px (not 12px) so the connection handle stays comfortably tappable on touch.
const handleStyle = { width: '16px', height: '16px', border: `2px solid ${t.dark.bg}`, background: t.sdStock.border };

export default function StockNode({ data, selected }) {
  return React.createElement('div', {
    style: {
      width: '140px', minHeight: '60px',
      borderRadius: '6px',
      border: `2px solid ${selected ? t.sdStock.border : t.sdStock.border + '60'}`,
      background: t.sdStock.border + '15',
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      padding: '6px 8px', boxSizing: 'border-box',
      boxShadow: selected ? `0 0 0 2px ${t.sdStock.border}, 0 0 12px ${t.sdStock.border}44` : 'none',
      transition: 'border-color 0.15s, box-shadow 0.15s',
    },
  },
    React.createElement(Handle, { type: 'target', position: Position.Left,  id: 'left',  style: handleStyle }),
    React.createElement(Handle, { type: 'target', position: Position.Top,   id: 'top',   style: handleStyle }),
    React.createElement('div', { style: { fontSize: '9px', fontWeight: 'bold', letterSpacing: '0.08em', color: t.sdStock.text, textTransform: 'uppercase', marginBottom: '2px', opacity: 0.7 } }, 'STOCK'),
    React.createElement(EditableLabel, {
      value: data.name || 'Stock', placeholder: 'Stock', onCommit: data.onRename,
      style: { fontWeight: 600, fontSize: '13px', textAlign: 'center', color: t.dark.text, lineHeight: 1.2, cursor: 'text' },
    }),
    data.units && React.createElement('div', { style: { fontSize: '10px', color: t.dark.textMuted, marginTop: '2px' } }, data.units),
    typeof data.scrubValue === 'number' && React.createElement('div', {
      style: { marginTop: '3px', fontSize: '10px', fontWeight: 700, color: t.sdStock.text, background: t.sdStock.border + '25', borderRadius: t.radius.full, padding: '1px 8px' },
    }, Math.round(data.scrubValue * 100) / 100),
    React.createElement(Handle, { type: 'source', position: Position.Right,  id: 'right',  style: handleStyle }),
    React.createElement(Handle, { type: 'source', position: Position.Bottom, id: 'bottom', style: handleStyle }),
  );
}
