import React from 'react';
import { EdgeLabelRenderer, useInternalNode } from '@xyflow/react';
import { NODE_SHAPES, DEFAULT_SHAPE } from '../nodeShapes.js';
import { getFloatingEdgeParams, getFloatingCurvedPath } from '../edgeGeometry.js';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

// Floating edge: attaches to whichever point on each node's perimeter faces
// the other end, computed live from node position/size, instead of routing
// through one of a node's few fixed <Handle> points. Scoped to causal links
// only (EDGE_TYPES in VisualDesigner.jsx) -- the physical stock-flow pipes
// keep predictable fixed-handle routing.
function toFloatingNode(internalNode) {
  const def = NODE_SHAPES[internalNode.type] || DEFAULT_SHAPE;
  const width = internalNode.measured?.width ?? (def.shape === 'circle' ? def.diameter : def.width);
  const height = internalNode.measured?.height ?? (def.shape === 'circle' ? def.diameter : def.height);
  return {
    cx: internalNode.internals.positionAbsolute.x + width / 2,
    cy: internalNode.internals.positionAbsolute.y + height / 2,
    width, height, shape: def.shape,
  };
}

export default function CausalLinkEdge({ id, source, target, data, style = {}, markerEnd }) {
  const { C: d } = useTheme();
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);

  if (!sourceNode || !targetNode) return null; // not mounted this frame (e.g. mid-delete)

  const { sourceX, sourceY, targetX, targetY } =
    getFloatingEdgeParams(toFloatingNode(sourceNode), toFloatingNode(targetNode));
  // A causal link very often shares its node pair with a physical
  // stock-flow pipe (e.g. a flow's rate depending on its own destination
  // stock) -- the consistent perpendicular bow keeps this curve visually
  // distinct from that straight pipe instead of running parallel to it.
  const { path: edgePath, labelX, labelY } = getFloatingCurvedPath(sourceX, sourceY, targetX, targetY);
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
