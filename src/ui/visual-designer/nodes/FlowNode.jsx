import React from 'react';
import { Handle, Position } from '@xyflow/react';
import EditableLabel from './EditableLabel.jsx';
import { useTheme } from '../../shared/ThemeContext.jsx';

export default function FlowNode({ data, selected }) {
  const { C: d } = useTheme();
  const hs = data.readOnly ? { background: 'transparent', opacity: 0, pointerEvents: 'none' } : { background: d.sdFlow.border };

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
    title: data.equation && data.equation !== '0' ? `= ${data.equation}` : undefined,
  },
    React.createElement(Handle, { type: 'target', position: Position.Left,  id: 'left',  style: hs }),
    React.createElement(Handle, { type: 'target', position: Position.Top,   id: 'top',   style: hs }),
    React.createElement(EditableLabel, {
      value: data.name || 'Flow', placeholder: 'Flow', onCommit: data.onRename,
      // maxWidth keeps long names wrapping *inside* the circle instead of
      // overflowing past it — the connection handles paint on top of any
      // overflow, silently swallowing the first/last few characters.
      style: { fontSize: '9px', textAlign: 'center', color: d.sdFlow.text, fontWeight: 600, lineHeight: 1.15, cursor: 'text', maxWidth: '48px', wordBreak: 'break-word', overflowWrap: 'break-word' },
    }),
    typeof data.scrubValue === 'number' && React.createElement('div', {
      style: { display: 'flex', alignItems: 'center', gap: '3px', lineHeight: 1 },
    },
      React.createElement('span', { style: { fontSize: '8px', fontWeight: 700, color: d.sdFlow.text } }, Math.round(data.scrubValue)),
      data.scrubHistory && data.scrubHistory.length >= 2 && React.createElement('div', { style: { width: '24px', height: '3px', background: d.border + '44', borderRadius: t.radius.full, overflow: 'hidden' } },
        React.createElement('div', { style: { width: `${((() => { const vals = data.scrubHistory; const mn = Math.min(...vals); const mx = Math.max(...vals); return ((data.scrubValue - mn) / (mx - mn || 1)) * 100; })())}%`, height: '100%', background: d.sdFlow.border, borderRadius: t.radius.full } }),
      ),
    ),
    data.scrubHistory && data.scrubHistory.length >= 5 && React.createElement('svg', {
      width: 36, height: 12, viewBox: '0 0 36 12', style: { marginTop: '1px', display: 'block' },
    }, (() => {
      const vals = data.scrubHistory;
      const mn = Math.min(...vals);
      const mx = Math.max(...vals);
      const range = mx - mn || 1;
      const points = vals.map((v, i) => `${(i / (vals.length - 1)) * 36},${((mx - v) / range) * 10 + 1}`).join(' ');
      return React.createElement('polyline', { points, fill: 'none', stroke: d.sdFlow.border, strokeWidth: 1.5 });
    })()),
    React.createElement(Handle, { type: 'source', position: Position.Right,  id: 'right',  style: hs }),
    React.createElement(Handle, { type: 'source', position: Position.Bottom, id: 'bottom', style: hs }),
  );
}
