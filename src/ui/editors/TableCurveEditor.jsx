import React, { useRef, useState } from 'react';
import { computeBounds, dataToScreen, screenToData, roundData } from './tableCurveMath.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

const W = 400, H = 220, PAD = 24;

function clientToViewBox(svg, clientX, clientY) {
  const rect = svg.getBoundingClientRect();
  return {
    px: ((clientX - rect.left) / rect.width) * W - PAD,
    py: ((clientY - rect.top) / rect.height) * H - PAD,
  };
}

// Graphical drag-the-curve editor for a table function's xyData — augments
// (doesn't replace) the row-based numeric table in TableFunctionsTab.jsx.
// See docs/decisions/ADR-009-table-curve-editor.md.
export default function TableCurveEditor({ xyData = [], interpolation, onChange }) {
  const { C: d } = useTheme();
  const svgRef = useRef(null);
  const [dragIdx, setDragIdx] = useState(null);
  const plotW = W - 2 * PAD, plotH = H - 2 * PAD;
  const bounds = computeBounds(xyData);

  const screenPts = xyData.map(p => {
    const { px, py } = dataToScreen(p.x, p.y, bounds, plotW, plotH);
    return { px: px + PAD, py: py + PAD };
  });

  function updatePoint(idx, x, y) {
    onChange(xyData.map((p, i) => i === idx ? { x: roundData(x), y: roundData(y) } : p));
  }

  function handlePointerMove(e) {
    if (dragIdx === null || !svgRef.current) return;
    const { px, py } = clientToViewBox(svgRef.current, e.clientX, e.clientY);
    const { x, y } = screenToData(px, py, bounds, plotW, plotH);
    updatePoint(dragIdx, x, y);
  }

  function handlePointerUp() { setDragIdx(null); }

  function handleAddPoint(e) {
    if (!svgRef.current) return;
    const { px, py } = clientToViewBox(svgRef.current, e.clientX, e.clientY);
    const { x, y } = screenToData(px, py, bounds, plotW, plotH);
    const point = { x: roundData(x), y: roundData(y) };
    const insertAt = xyData.findIndex(p => p.x > point.x);
    const next = insertAt === -1 ? [...xyData, point] : [...xyData.slice(0, insertAt), point, ...xyData.slice(insertAt)];
    onChange(next);
  }

  function handleDeletePoint(idx, e) {
    e.stopPropagation();
    if (xyData.length <= 2) return; // same minimum the row editor enforces
    onChange(xyData.filter((_, i) => i !== idx));
  }

  const pathD = interpolation === 'discrete'
    ? screenPts.reduce((acc, p, i) => {
      if (i === 0) return `M ${p.px} ${p.py}`;
      const prev = screenPts[i - 1];
      return `${acc} L ${p.px} ${prev.py} L ${p.px} ${p.py}`;
    }, '')
    : screenPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.px} ${p.py}`).join(' ');

  return React.createElement('div', null,
    React.createElement('svg', {
      ref: svgRef, viewBox: `0 0 ${W} ${H}`, width: '100%', height: '220',
      style: { background: d.inputBg, border: `1px solid ${d.border}`, borderRadius: t.radius.md, touchAction: 'none' },
      onDoubleClick: handleAddPoint,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerLeave: handlePointerUp,
    },
      React.createElement('rect', { x: PAD, y: PAD, width: plotW, height: plotH, fill: 'none', stroke: d.border }),
      screenPts.length > 1 && React.createElement('path', { d: pathD, fill: 'none', stroke: d.accent, strokeWidth: 2 }),
      ...screenPts.map((p, i) => React.createElement(React.Fragment, { key: i },
        // Invisible larger hit-target so a fingertip can grab a point that's
        // only rendered at 5px radius — fill:'transparent' (not 'none')
        // still receives pointer events in SVG.
        React.createElement('circle', {
          cx: p.px, cy: p.py, r: 16, fill: 'transparent', cursor: 'grab',
          onPointerDown: e => { e.currentTarget.setPointerCapture(e.pointerId); setDragIdx(i); },
          onDoubleClick: e => handleDeletePoint(i, e),
        }),
        React.createElement('circle', {
          cx: p.px, cy: p.py, r: dragIdx === i ? 7 : 5,
          fill: d.surface, stroke: d.accent, strokeWidth: 2, style: { pointerEvents: 'none' },
        }),
      )),
    ),
    React.createElement('p', { style: { margin: '4px 0 0', fontSize: t.fontSize.xs, color: d.textMuted } },
      'Drag a point to move it. Double-click empty space to add a point, double-click a point to remove it.'),
  );
}
