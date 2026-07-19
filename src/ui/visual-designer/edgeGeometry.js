// Pure geometry for floating-edge routing — computing where a causal-link
// curve should attach to a node's perimeter, based on the direction toward
// the other end of the edge, rather than a fixed <Handle> position. No
// React/DOM dependency (Position is an inert string-enum), so this stays
// unit-testable the same way autoLayout.js is.
import { Position } from '@xyflow/react';

// rect: { cx, cy, halfWidth, halfHeight }, target: { x, y } → point on the
// rect's border along the line from its center toward target. Parametric
// box-clip (walk from center toward target, stop at whichever axis hits its
// half-extent first) — no trig, handles all octants uniformly.
export function getRectBorderPoint(rect, target) {
  const dx = target.x - rect.cx;
  const dy = target.y - rect.cy;
  if (dx === 0 && dy === 0) return { x: rect.cx, y: rect.cy };
  const scaleX = dx !== 0 ? rect.halfWidth / Math.abs(dx) : Infinity;
  const scaleY = dy !== 0 ? rect.halfHeight / Math.abs(dy) : Infinity;
  const scale = Math.min(scaleX, scaleY);
  return { x: rect.cx + dx * scale, y: rect.cy + dy * scale };
}

// circle: { cx, cy, radius }, target: { x, y } → point on the circle's
// circumference along the line from its center toward target.
export function getCircleBorderPoint(circle, target) {
  const dx = target.x - circle.cx;
  const dy = target.y - circle.cy;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return { x: circle.cx, y: circle.cy };
  return { x: circle.cx + (dx / dist) * circle.radius, y: circle.cy + (dy / dist) * circle.radius };
}

// node: { cx, cy, width, height, shape: 'rect'|'circle' }, target: { x, y }
export function getNodeBorderPoint(node, target) {
  if (node.shape === 'circle') {
    return getCircleBorderPoint({ cx: node.cx, cy: node.cy, radius: node.width / 2 }, target);
  }
  return getRectBorderPoint({ cx: node.cx, cy: node.cy, halfWidth: node.width / 2, halfHeight: node.height / 2 }, target);
}

// sourceNode/targetNode: { cx, cy, width, height, shape }
// → { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition }
// sourcePosition/targetPosition are only used so getBezierPath's control
// points bow the curve outward correctly rather than looping back on
// itself -- derived from whichever axis dominates between the two centers.
export function getFloatingEdgeParams(sourceNode, targetNode) {
  const sourcePoint = getNodeBorderPoint(sourceNode, { x: targetNode.cx, y: targetNode.cy });
  const targetPoint = getNodeBorderPoint(targetNode, { x: sourceNode.cx, y: sourceNode.cy });

  const dx = targetNode.cx - sourceNode.cx;
  const dy = targetNode.cy - sourceNode.cy;
  let sourcePosition, targetPosition;
  if (Math.abs(dx) > Math.abs(dy)) {
    sourcePosition = dx > 0 ? Position.Right : Position.Left;
    targetPosition = dx > 0 ? Position.Left : Position.Right;
  } else {
    sourcePosition = dy > 0 ? Position.Bottom : Position.Top;
    targetPosition = dy > 0 ? Position.Top : Position.Bottom;
  }

  return {
    sourceX: sourcePoint.x, sourceY: sourcePoint.y,
    targetX: targetPoint.x, targetY: targetPoint.y,
    sourcePosition, targetPosition,
  };
}
