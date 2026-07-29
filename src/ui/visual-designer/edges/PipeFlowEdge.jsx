import { BaseEdge, getBezierPath, Position } from '@xyflow/react';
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

// Custom edge for stock<->flow "pipe" edges only (registered as
// EDGE_TYPES.pipeFlow in VisualDesigner.jsx). Pipes always use fixed
// handles (sourceHandle: 'right', targetHandle: 'left' -- see
// buildGraphFromModel), so unlike CausalLinkEdge's floating-geometry system
// (explicitly scoped to causal links only, per its own header comment),
// this just replicates the path @xyflow/react's own default edge renders
// between two fixed handles. Rendering the base line through <BaseEdge>
// preserves the same click/selection/reconnect hit-testing the default
// renderer already provides; the animated-dot overlay is a second,
// pointerEvents:none path so it never interferes with that hit-testing.
export default function PipeFlowEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition = Position.Right, targetPosition = Position.Left, style, markerEnd, data }) {
  const [path] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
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
