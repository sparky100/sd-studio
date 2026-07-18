import React from 'react';
import { getBezierPath, EdgeLabelRenderer } from '@xyflow/react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

export default function CausalLinkEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, style = {}, markerEnd }) {
  const { C: d } = useTheme();
  const [edgePath, labelX, labelY] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  const polarity = data?.polarity || '+';

  function togglePolarity(e) {
    e.stopPropagation();
    if (data?.onTogglePolarity) data.onTogglePolarity(id, polarity === '+' ? '-' : '+');
  }

  const badgeColor = polarity === '+' ? d.success : d.danger;

  return React.createElement(React.Fragment, null,
    React.createElement('path', {
      id, className: 'react-flow__edge-path',
      d: edgePath,
      style: { stroke: d.borderLight, strokeWidth: 1.5, fill: 'none', ...style },
      markerEnd,
    }),
    React.createElement(EdgeLabelRenderer, null,
      React.createElement('div', {
        style: {
          position: 'absolute',
          transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
          pointerEvents: 'all', cursor: 'pointer', zIndex: 10,
          background: d.surfaceAlt, border: `1px solid ${badgeColor}`,
          borderRadius: '50%', width: '18px', height: '18px',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: '11px', fontWeight: 'bold', color: badgeColor,
          boxShadow: t.shadow.sm,
        },
        className: 'nodrag nopan',
        onClick: togglePolarity,
        title: `Polarity: ${polarity}. Click to toggle.`,
        'aria-label': `Causal link polarity ${polarity}`,
      }, polarity === '+' ? '+' : '−'),
    ),
  );
}
