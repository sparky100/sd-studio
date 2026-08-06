import { BaseEdge, useInternalNode } from '@xyflow/react';
import { NODE_SHAPES, DEFAULT_SHAPE } from '../nodeShapes.js';
import { getFloatingEdgeParamsWithBow, getFloatingCurvedPath } from '../edgeGeometry.js';
import { PIPE_STROKE_COLOR } from './pipeStyle.js';
import './PipeFlowEdge.css';

// A pipe's bow needs to be visibly gentler than a causal link's (see
// getFloatingCurvedPath's default range) — a pipe is the stock/flow
// "backbone," usually short and dense (several outflows fanning from one
// stock), so a causal-link-sized bow would read as an unwarranted swerve
// and could visually cross a neighboring pipe. Still nonzero (not a
// perfectly straight line) to keep the same soft-curve aesthetic the rest
// of the canvas (causal links) already uses.
const PIPE_BOW_RANGE = { min: 10, max: 28 };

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
    width, height, shape: def.shape,
  };
}

// Custom edge for stock<->flow "pipe" edges only (registered as
// EDGE_TYPES.pipeFlow in VisualDesigner.jsx). buildGraphFromModel still
// stamps a fixed sourceHandle: 'right'/targetHandle: 'left' onto these edges
// (kept for React Flow's own connection bookkeeping), but this component
// ignores whatever React Flow would compute from that and recomputes its
// own attachment points every render, from the nodes' live positions —
// the same floating-border-point approach CausalLinkEdge uses (see
// edgeGeometry.js's getFloatingEdgeParams/getFloatingCurvedPath), not the
// 4-fixed-cardinal-side model this used before. That model snapped a pipe
// to a top/bottom exit whenever a target was only *slightly* more vertical
// than horizontal from its source (a very common case — e.g. an outflow
// placed a bit above its stock by auto-layout), which then made
// getBezierPath shoot the curve straight up/down before bending back
// toward the actual target: a visibly wrong, exaggerated swoop. Floating
// border points handle any angle directly, with no snapping threshold to
// get wrong.
export default function PipeFlowEdge({ id, source, target, style, markerEnd, data }) {
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);

  if (!sourceNode || !targetNode) return null; // not mounted this frame (e.g. mid-delete)

  const sN = toNode(sourceNode);
  const tN = toNode(targetNode);
  // getFloatingEdgeParamsWithBow (not the plain getFloatingEdgeParams)
  // attaches each end toward this pipe's OWN control point rather than the
  // other node's raw center -- without that, a pipe and a causal link
  // sharing a node pair would still both attach at the exact same point on
  // the shared node even after CausalLinkEdge.jsx's curve correctly bows to
  // the opposite side in the middle (opposePipe): their arrowheads would
  // still collide with each other and with that node's own connection-point
  // dot right where it matters most. The pipe itself always takes the plain
  // canonical side (opposeSide omitted/false) -- only the causal link
  // opposes it.
  const { sourceX, sourceY, targetX, targetY } = getFloatingEdgeParamsWithBow(sN, tN, 0, PIPE_BOW_RANGE);
  const { path } = getFloatingCurvedPath(sourceX, sourceY, targetX, targetY, 0, PIPE_BOW_RANGE);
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
