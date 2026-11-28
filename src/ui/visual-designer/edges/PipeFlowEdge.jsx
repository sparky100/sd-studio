import { useEffect, useRef } from 'react';
import { BaseEdge, useInternalNode } from '@xyflow/react';
import { NODE_SHAPES, DEFAULT_SHAPE } from '../nodeShapes.js';
import { getFloatingEdgeParamsWithBow, getFloatingCurvedPath, avoidChipRow, pullBackFromCenter } from '../edgeGeometry.js';
import { pinAnchor } from '../subModelPins.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { registerPipeDots } from './pipeDotAnimator.js';
import { pipeDotSpeed } from '../replayMotion.js';

// 2G1 (ADR-031/UX-03): pipes read as near-straight now — a stock/flow
// "backbone" should look like a pipe, not share the same soft curve
// causal links use to signal "this is information, not material." Still
// nonzero at the high end (max: 6, was 28) rather than a perfectly
// straight line, so several outflows fanning from one stock don't
// literally overlap when their targets sit at slightly different angles;
// in practice most pipes resolve close to the min end of this range.
const PIPE_BOW_RANGE = { min: 0, max: 6 };

// 2G1: classic double-line pipe effect — the same path rendered twice,
// a wide outer stroke in the pipe color and a narrower inner stroke in
// the canvas's own background color on top of it, giving a hollow-pipe
// look with no new path geometry (no second curve to keep in sync, no
// extra dagre/attachment-point math — see ADR-031's layout-safety
// analysis: 2G1 is stroke-width/bow-curvature only).
const PIPE_OUTER_STROKE_WIDTH = 6;
const PIPE_INNER_STROKE_WIDTH = 3;
// Replay dots: round-capped zero-length dashes, so each dash draws as a dot
// exactly filling the hollow pipe's inner channel.
const PIPE_DOT_GAP = 14;

function toNode(internalNode) {
  const def = NODE_SHAPES[internalNode.type] || DEFAULT_SHAPE;
  const width = internalNode.measured?.width ?? (def.shape === 'circle' ? def.diameter : def.width);
  const height = internalNode.measured?.height ?? (def.shape === 'circle' ? def.diameter : def.height);
  return {
    cx: internalNode.internals.positionAbsolute.x + width / 2,
    cy: internalNode.internals.positionAbsolute.y + height / 2,
    width, height, shape: def.shape,
    // 2G3: only a flow END of a pipe attaches to the valve's fixed
    // horizontal axis (edgeGeometry.js's getNodeBorderPoint) — a
    // cloud<->flow pipe (2G2) goes through this SAME component, but its
    // cloud end must keep ordinary floating attachment on its own small
    // circle, not this hint.
    attachAxis: internalNode.type === 'flow' ? 'horizontal' : undefined,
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
export default function PipeFlowEdge({ id, source, target, data, style, markerEnd }) {
  const { C: d } = useTheme();
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);
  // Replay only (VisualDesigner sets data.flowRate during a run's Diagram
  // replay): dots travel along the pipe, speed set by the flow's rate
  // relative to its own peak, backwards when the flow is negative.
  const flowRate = typeof data?.flowRate === 'number' ? data.flowRate : null;
  const dotSpeed = pipeDotSpeed(flowRate);
  const dotsRef = useRef(null);
  const animRef = useRef(null);
  const showDots = dotSpeed !== 0;
  useEffect(() => {
    if (!showDots || !dotsRef.current) return undefined;
    const handle = registerPipeDots(dotsRef.current);
    animRef.current = handle;
    return () => { handle.dispose(); animRef.current = null; };
  }, [showDots]);
  useEffect(() => {
    animRef.current?.update({ speed: dotSpeed, playing: !!data?.replayPlaying });
  }, [dotSpeed, data?.replayPlaying, showDots]);

  if (!sourceNode || !targetNode) return null; // not mounted this frame (e.g. mid-delete)

  const sN = toNode(sourceNode);
  const tN = toNode(targetNode);
  // ADR-030: how many satellite constants dock under each end (see
  // CausalLinkEdge.jsx's own comment on avoidChipRow for why this is a
  // narrowly-scoped post-attachment nudge, not a pre-widened node shape).
  const sourceChipCount = sourceNode.data?.dockedChipCount || 0;
  const targetChipCount = targetNode.data?.dockedChipCount || 0;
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
  let { sourceX, sourceY, targetX, targetY } = getFloatingEdgeParamsWithBow(sN, tN, 0, PIPE_BOW_RANGE);
  // Chip-row avoidance (both ends), then a small arrowhead gap on the
  // target end only -- see edgeGeometry.js's own comments on
  // avoidChipRow/pullBackFromCenter for why each is scoped the way it is.
  ({ x: sourceX, y: sourceY } = avoidChipRow({ x: sourceX, y: sourceY }, sN, sourceChipCount));
  ({ x: targetX, y: targetY } = avoidChipRow({ x: targetX, y: targetY }, tN, targetChipCount));
  ({ x: targetX, y: targetY } = pullBackFromCenter({ x: targetX, y: targetY }, tN.cx, tN.cy));
  // ADR-042: an end rerouted to a collapsed, declared sub-model sits on
  // its flow port's pin (subModelPins.js).
  if (data?.sourcePin) ({ x: sourceX, y: sourceY } = pinAnchor(sN, data.sourcePin));
  if (data?.targetPin) ({ x: targetX, y: targetY } = pinAnchor(tN, data.targetPin));
  const { path } = getFloatingCurvedPath(sourceX, sourceY, targetX, targetY, 0, PIPE_BOW_RANGE);

  return (
    <>
      {/* Outer stroke — keeps BaseEdge (id, click hit-area, everything it
          already did) unchanged; only the width grows. This is the pipe's
          real, interactive edge. */}
      <BaseEdge id={id} path={path} style={{ ...style, strokeWidth: PIPE_OUTER_STROKE_WIDTH }} markerEnd={markerEnd} />
      {/* Inner stroke — purely decorative (pointerEvents: none, no id, no
          marker), the SAME path rendered again on top in the canvas's own
          background color. This is what turns a wide solid line into the
          classic hollow double-line pipe, with no second curve to keep in
          sync with the outer one. */}
      <path d={path} fill="none" stroke={d.bg} strokeWidth={PIPE_INNER_STROKE_WIDTH} pointerEvents="none" />
      {showDots && (
        <path
          ref={dotsRef} d={path} fill="none" pointerEvents="none"
          data-testid="pipe-flow-dots" data-direction={dotSpeed < 0 ? 'reverse' : 'forward'}
          stroke={dotSpeed < 0 ? d.heatHigh : d.accent}
          strokeWidth={PIPE_INNER_STROKE_WIDTH + 0.5} strokeLinecap="round"
          strokeDasharray={`0.1 ${PIPE_DOT_GAP}`}
          style={{ opacity: style?.opacity }}
        />
      )}
    </>
  );
}
