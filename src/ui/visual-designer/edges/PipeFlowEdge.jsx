import { BaseEdge, useInternalNode } from '@xyflow/react';
import { NODE_SHAPES, DEFAULT_SHAPE } from '../nodeShapes.js';
import { getFloatingEdgeParamsWithBow, getFloatingCurvedPath, expandNodeBoxForChips } from '../edgeGeometry.js';

// A pipe's bow needs to be visibly gentler than a causal link's (see
// getFloatingCurvedPath's default range) — a pipe is the stock/flow
// "backbone," usually short and dense (several outflows fanning from one
// stock), so a causal-link-sized bow would read as an unwarranted swerve
// and could visually cross a neighboring pipe. Still nonzero (not a
// perfectly straight line) to keep the same soft-curve aesthetic the rest
// of the canvas (causal links) already uses.
const PIPE_BOW_RANGE = { min: 10, max: 28 };

function toNode(internalNode) {
  const def = NODE_SHAPES[internalNode.type] || DEFAULT_SHAPE;
  const width = internalNode.measured?.width ?? (def.shape === 'circle' ? def.diameter : def.width);
  const height = internalNode.measured?.height ?? (def.shape === 'circle' ? def.diameter : def.height);
  const node = {
    cx: internalNode.internals.positionAbsolute.x + width / 2,
    cy: internalNode.internals.positionAbsolute.y + height / 2,
    width, height, shape: def.shape,
  };
  // ADR-030 — a stock/flow can carry a docked satellite too; see
  // CausalLinkEdge.jsx's toFloatingNode for the full rationale.
  return expandNodeBoxForChips(node, internalNode.data?.dockedChipCount || 0);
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
export default function PipeFlowEdge({ id, source, target, style, markerEnd }) {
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

  return <BaseEdge id={id} path={path} style={style} markerEnd={markerEnd} />;
}
