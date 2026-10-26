import { useState } from 'react';
import { interpolateTable } from '../../engine/tableInterpolation.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import t from '../shared/tokens.js';

// Read-only: exact values remain editable in the numeric table.
export default function TableFunctionPreview({ item, model, curveLabel = '' }) {
  const { C: d } = useTheme();
  const [selected, setSelected] = useState(null);
  const xy = item.xyData || [];
  const valid = xy.length >= 2 && xy.every((p, i) => Number.isFinite(p.x) && Number.isFinite(p.y) && (!i || p.x > xy[i - 1].x));
  if (!valid) return <p role="status">Enter at least two points with increasing X values to preview the curve.</p>;
  const input = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])].find(v => v.id === item.inputVariableId);
  const xLabel = input ? `${input.name}${input.units ? ` (${input.units})` : ''}` : 'Input (X)';
  const yLabel = `${item.name || 'Output'}${item.outputUnits ? ` (${item.outputUnits})` : ' (Y)'}`;
  const lo = xy[0].x, hi = xy.at(-1).x, extra = (hi - lo) * .1;
  const plot = [{ x: lo - extra, y: interpolateTable(item, lo - extra) }, ...xy, { x: hi + extra, y: interpolateTable(item, hi + extra) }];
  const minY = Math.min(...plot.map(p => p.y)), maxY = Math.max(...plot.map(p => p.y));
  const spanY = maxY - minY || Math.max(1, Math.abs(minY) * .1);
  const sx = x => 70 + (x - lo + extra) / (hi - lo + 2 * extra) * 480;
  const sy = y => 215 - (y - minY + spanY * .1) / (spanY * 1.2) * 165;
  const path = plot.map((p, i) => i === 0 ? `M${sx(p.x)},${sy(p.y)}` : item.interpolation === 'discrete' ? `H${sx(p.x)} V${sy(p.y)}` : `L${sx(p.x)},${sy(p.y)}`).join(' ');
  const point = selected === null ? null : xy[selected];
  return <figure style={{ margin: '0 0 16px', minWidth: 0 }}>
    <figcaption style={{ fontSize: t.fontSize.sm, color: d.text }}>Curve preview{curveLabel ? ` — ${curveLabel}` : ''}</figcaption>
    <svg viewBox="0 0 600 270" role="img" aria-label={`${item.name} curve: ${xLabel} to ${yLabel}`} style={{ display: 'block', width: '100%', maxHeight: 300, background: d.inputBg, border: `1px solid ${d.border}`, borderRadius: t.radius.md }}>
      <path d="M70,45 V225 H550" fill="none" stroke={d.textMuted} />
      <path d={path} fill="none" stroke={d.accent} strokeWidth="2" />
      <g fill={d.textMuted} fontSize="12">
        <text x="300" y="260" textAnchor="middle">{xLabel}</text>
        <text x="14" y="135" textAnchor="middle" transform="rotate(-90 14 135)">{yLabel}</text>
        <text x={sx(lo)} y="242" textAnchor="middle">{lo}</text><text x={sx(hi)} y="242" textAnchor="middle">{hi}</text>
        <text x="62" y={sy(minY) + 4} textAnchor="end">{Number(minY.toPrecision(4))}</text>
        {maxY !== minY && <text x="62" y={sy(maxY) + 4} textAnchor="end">{Number(maxY.toPrecision(4))}</text>}
      </g>
      {xy.map((p, i) => <g key={i}>
        <circle cx={sx(p.x)} cy={sy(p.y)} r="4" fill={d.accent} />
        <circle cx={sx(p.x)} cy={sy(p.y)} r="14" fill="transparent" tabIndex="0" role="button" aria-label={`X ${p.x}, Y ${p.y}`} onFocus={() => setSelected(i)} onMouseEnter={() => setSelected(i)} onClick={() => setSelected(i)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(i); } }}><title>{`X ${p.x}, Y ${p.y}`}</title></circle>
      </g>)}
    </svg>
    <p aria-live="polite" style={{ fontSize: t.fontSize.xs, color: d.textMuted, margin: '4px 0' }}>{point ? `X ${point.x}, Y ${point.y}. ` : 'Hover, tap or focus a point for its values. '}{item.interpolation === 'discrete' ? 'Discrete steps; holds endpoint values outside the range.' : `Linear interpolation; ${item.extrapolation === 'linear' ? 'extends the endpoint slopes' : 'holds endpoint values'} outside the range.`}</p>
  </figure>;
}
