import { BaseEdge, getBezierPath, useInternalNode } from '@xyflow/react';
import { NODE_SHAPES, DEFAULT_SHAPE } from '../nodeShapes.js';
import { pickCardinalSides, getCardinalHandlePoint } from '../edgeGeometry.js';
import { PIPE_STROKE_COLOR } from './pipeStyle.js';
import './PipeFlowEdge.css';

// Dash pattern for the animated-dot overlay: a 1px dash with round linecaps
// renders as a circular dot (diameter = strokeWidth). The "10" in these
// numbers must match PipeFlowEdge.css's @keyframes stroke-dashoffset, or
// the loop visibly jumps at the seam.
const DOT_DASH = '1 9';
// Rate -> dot travel speed. Near-max flow rate (normalized 1) is fastest;
// just above the stopped threshold is slowest but still visibly moving.
const MIN_DURATION_MS = 260;
const MAX_DURATION_MS = 2200;
// Below this, treat the flow as stopped: hide the dots entirely rather than
// crawl-animate a negligible rate.
const STOPPED_THRESHOLD = 0.03;

function toNode(internalNode) {
  const def = NODE_SHAPES[internalNode.type] || DEFAULT_SHAPE;
  const width = internalNode.measured?.width ?? (def.shape === 'circle' ? def.diameter : def.width);
  const height = internalNode.measured?.height ?? (def.shape === 'circle' ? def.diameter : def.height);
  return {
    cx: internalNode.internals.positionAbsolute.x + width / 2,
    cy: internalNode.internals.positionAbsolute.y + height / 2,
    width, height,
  };
}

// Custom edge for stock<->flow "pipe" edges only (registered as
// EDGE_TYPES.pipeFlow in VisualDesigner.jsx). buildGraphFromModel still
// stamps a fixed sourceHandle: 'right'/targetHandle: 'left' onto these edges
// (kept for React Flow's own connection bookkeeping), but this component
// ignores whatever React Flow would compute from that and picks its own
// cardinal attachment side every render, from the nodes' live positions --
// same "recompute from current node geometry" approach CausalLinkEdge uses
// for causal links, just constrained to the 4 cardinal Handle positions
// StockNode/FlowNode actually define (left/right/top/bottom) rather than a
// fully floating perimeter point. Without this, a pipe whose target ends up
// above/below its source (a manual drag, or revealing a hidden node type)
// still exits/enters horizontally and swoops into an exaggerated S-curve.
export default function PipeFlowEdge({ id, source, target, style, markerEnd, data }) {
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);

  if (!sourceNode || !targetNode) return null; // not mounted this frame (e.g. mid-delete)

  const sN = toNode(sourceNode);
  const tN = toNode(targetNode);
  const { sourceSide, targetSide } = pickCardinalSides({ x: sN.cx, y: sN.cy }, { x: tN.cx, y: tN.cy });
  const sp = getCardinalHandlePoint(sN, sourceSide);
  const tp = getCardinalHandlePoint(tN, targetSide);
  const [path] = getBezierPath({ sourceX: sp.x, sourceY: sp.y, sourcePosition: sourceSide, targetX: tp.x, targetY: tp.y, targetPosition: targetSide });
  const anim = data?.flowAnimation;
  const stopped = !anim || anim.normalized < STOPPED_THRESHOLD;
  const durationMs = anim ? MAX_DURATION_MS - anim.normalized * (MAX_DURATION_MS - MIN_DURATION_MS) : MAX_DURATION_MS;

  return (
    <>
      <BaseEdge id={id} path={path} style={style} markerEnd={markerEnd} />
      {!stopped && (
        <path
          d={path} fill="none" strokeLinecap="round" pointerEvents="none"
          className={`sd-pipe-flow-dots${anim.reverse ? ' sd-pipe-flow-reverse' : ''}`}
          style={{
            stroke: style?.stroke || PIPE_STROKE_COLOR,
            strokeWidth: 4,
            strokeDasharray: DOT_DASH,
            animationDuration: `${durationMs}ms`,
          }}
        />
      )}
    </>
  );
}
