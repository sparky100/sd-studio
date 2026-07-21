import React from 'react';
import { Handle, Position } from '@xyflow/react';
import EditableLabel from './EditableLabel.jsx';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

export default function StockNode({ data, selected }) {
  const { C: d } = useTheme();
  const hs = data.readOnly ? { background: 'transparent', opacity: 0, pointerEvents: 'none' } : { background: d.sdStock.border };

  // Compute tank fill level from global min/max (entire run, not rolling window)
  const rangeMin = data.scrubMin !== undefined ? data.scrubMin : (data.scrubHistory ? Math.min(...data.scrubHistory) : null);
  const rangeMax = data.scrubMax !== undefined ? data.scrubMax : (data.scrubHistory ? Math.max(...data.scrubHistory) : null);
  const tankFill = rangeMin !== null && rangeMax !== null && rangeMax > rangeMin && typeof data.scrubValue === 'number'
    ? Math.max(0, Math.min(100, ((data.scrubValue - rangeMin) / (rangeMax - rangeMin)) * 100))
    : null;
  // Heat color: extremes → red, middle → green
  const heatPct = tankFill !== null ? tankFill / 100 : 0.5;
  const heatBorder = tankFill !== null
    ? ['#ff4444','#ff6644','#ff8844','#44bb44','#44bb44','#ff8844','#ff6644','#ff4444'][Math.round(heatPct * 7)]
    : null;

  return React.createElement('div', {
    style: {
      width: '140px', minHeight: '60px',
      borderRadius: '6px',
      border: `2px solid ${heatBorder ? heatBorder : (selected ? d.sdStock.border : d.sdStock.border + '60')}`,
      background: tankFill !== null ? `linear-gradient(to top, ${d.sdStock.border}44 0%, ${d.sdStock.border}44 ${tankFill}%, ${d.sdStock.fill} ${tankFill}%, ${d.sdStock.fill} 100%)` : d.sdStock.fill,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      padding: '6px 8px', boxSizing: 'border-box',
      boxShadow: selected ? `0 0 0 2px ${d.sdStock.border}, 0 0 12px ${d.sdStock.border}44` : 'none',
      transition: 'border-color 0.15s, box-shadow 0.15s',
    },
    title: data.initialEquation && data.initialEquation !== '0' ? `= ${data.initialEquation}` : undefined,
  },
    React.createElement(Handle, { type: 'target', position: Position.Left,  id: 'left',  style: hs }),
    React.createElement(Handle, { type: 'target', position: Position.Top,   id: 'top',   style: hs }),
    React.createElement('div', { style: { fontSize: '9px', fontWeight: 'bold', letterSpacing: '0.08em', color: d.sdStock.text, textTransform: 'uppercase', marginBottom: '2px', opacity: 0.7 } }, 'STOCK'),
    React.createElement(EditableLabel, {
      value: data.name || 'Stock', placeholder: 'Stock', onCommit: data.onRename,
      style: { fontWeight: 600, fontSize: '13px', textAlign: 'center', color: d.text, lineHeight: 1.2, cursor: 'text' },
    }),
    data.units && React.createElement('div', { style: { fontSize: '10px', color: d.textMuted, marginTop: '2px' } }, data.units),
    typeof data.scrubValue === 'number' && React.createElement('div', {
      style: { display: 'flex', alignItems: 'center', gap: '4px', marginTop: '3px' },
    },
      React.createElement('span', { style: { fontSize: '10px', fontWeight: 700, color: d.sdStock.text, background: d.sdStock.border + '25', borderRadius: t.radius.full, padding: '1px 8px' } }, Math.round(data.scrubValue)),
      data.scrubHistory && data.scrubHistory.length >= 2 && React.createElement('div', { style: { width: '30px', height: '4px', background: d.border + '44', borderRadius: t.radius.full, overflow: 'hidden' } },
        React.createElement('div', { style: { width: `${((() => { const vals = data.scrubHistory; const mn = Math.min(...vals); const mx = Math.max(...vals); return ((data.scrubValue - mn) / (mx - mn || 1)) * 100; })())}%`, height: '100%', background: d.sdStock.border, borderRadius: t.radius.full } }),
      ),
    ),
    data.scrubHistory && data.scrubHistory.length >= 5 && React.createElement('svg', {
      width: 40, height: 16, viewBox: '0 0 40 16', style: { marginTop: '2px', display: 'block' },
    }, (() => {
      const vals = data.scrubHistory;
      const mn = Math.min(...vals);
      const mx = Math.max(...vals);
      const range = mx - mn || 1;
      const points = vals.map((v, i) => `${(i / (vals.length - 1)) * 40},${((mx - v) / range) * 14 + 1}`).join(' ');
      return React.createElement('polyline', { points, fill: 'none', stroke: d.sdStock.border, strokeWidth: 1.5 });
    })()),
    React.createElement(Handle, { type: 'source', position: Position.Right,  id: 'right',  style: hs }),
    React.createElement(Handle, { type: 'source', position: Position.Bottom, id: 'bottom', style: hs }),
  );
}
