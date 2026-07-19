import React from 'react';
import { Handle, Position } from '@xyflow/react';
import EditableLabel from './EditableLabel.jsx';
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
    title: data.equation && data.equation !== '0' ? `= ${data.equation}` : undefined,
  },
    React.createElement(Handle, { type: 'target', position: Position.Left, style: handleStyle }),
    React.createElement(Handle, { type: 'target', position: Position.Top,  style: handleStyle }),
    React.createElement('div', { style: { fontSize: '9px', fontWeight: 'bold', letterSpacing: '0.08em', color: d.sdAux.text, textTransform: 'uppercase', marginBottom: '1px', opacity: 0.7 } }, 'AUX'),
    React.createElement(EditableLabel, {
      value: data.name || 'Aux', placeholder: 'Aux', onCommit: data.onRename,
      style: { fontSize: '11px', fontWeight: 600, color: d.text, lineHeight: 1.2, cursor: 'text', maxWidth: '64px', wordBreak: 'break-word', overflowWrap: 'break-word' },
    }),
    typeof data.scrubValue === 'number' && React.createElement('div', {
      style: { display: 'flex', alignItems: 'center', gap: '3px', marginTop: '2px' },
    },
      React.createElement('span', { style: { fontSize: '10px', fontWeight: 700, color: d.sdAux.text } }, Math.round(data.scrubValue)),
      data.scrubHistory && data.scrubHistory.length >= 2 && React.createElement('div', { style: { width: '28px', height: '3px', background: d.border + '44', borderRadius: t.radius.full, overflow: 'hidden' } },
        React.createElement('div', { style: { width: `${((() => { const vals = data.scrubHistory; const mn = Math.min(...vals); const mx = Math.max(...vals); return ((data.scrubValue - mn) / (mx - mn || 1)) * 100; })())}%`, height: '100%', background: d.sdAux.border, borderRadius: t.radius.full } }),
      ),
    ),
    data.scrubHistory && data.scrubHistory.length >= 5 && React.createElement('svg', {
      width: 40, height: 14, viewBox: '0 0 40 14', style: { marginTop: '1px', display: 'block' },
    }, (() => {
      const vals = data.scrubHistory;
      const mn = Math.min(...vals);
      const mx = Math.max(...vals);
      const range = mx - mn || 1;
      const points = vals.map((v, i) => `${(i / (vals.length - 1)) * 40},${((mx - v) / range) * 12 + 1}`).join(' ');
      return React.createElement('polyline', { points, fill: 'none', stroke: d.sdAux.border, strokeWidth: 1.5 });
    })()),
    React.createElement(Handle, { type: 'source', position: Position.Right,  style: handleStyle }),
    React.createElement(Handle, { type: 'source', position: Position.Bottom, style: handleStyle }),
  );
}
