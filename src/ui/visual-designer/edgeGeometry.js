// Pure geometry for floating-edge routing — computing where a causal-link
// curve should attach to a node's perimeter, based on the direction toward
// the other end of the edge, rather than a fixed <Handle> position. No
// React/DOM dependency, so this stays unit-testable the same way
// autoLayout.js is.

import { chipRowExtent } from './satellites.js';

// ADR-030 amendment: the original fix here (expandNodeBoxForChips) widened
// a node's ENTIRE effective shape to reserve its docked chip row's
// footprint, then handed that widened shape to getNodeBorderPoint for
// EVERY approach direction. For a node with several chips (a 3-chip row is
// 200px wide, versus an 84px auxiliary's own diameter), that turns the
// node into a very flat, wide ellipse -- and the "nearest boundary point
// toward the target" calculation on a flat ellipse skews toward its
// top/bottom for most directions, not just approaches from underneath.
// Confirmed by a real screenshot: an edge whose target sat up-and-to-the-
// right of a 3-chip consumer still attached near the bottom (by the
// chips) instead of the side actually facing the target.
//
// Fix: compute the border point on the node's TRUE (unwidened) shape as
// every other node already does, then nudge it only when it already lands
// within the chip row's own horizontal footprint AND in roughly the
// bottom band of the node -- i.e. the edge is genuinely approaching from
// underneath, the one direction that can actually visually clash with the
// chip row. Every other direction (side, above, steep diagonal) is
// returned completely untouched.
const CHIP_AVOID_BAND = 0.25; // bottom ~25% of the node's own height counts as "approaching from underneath"

// ADR-030 second amendment: the original nudge here held the point's X
// fixed and only pushed Y down by the chip row's height -- correct for an
// approach landing dead-center, but for anything meaningfully off-center
// (e.g. a link arriving from below-and-to-the-side, well within the "bottom
// band" trigger above) that walks the point straight past the node's own
// curved boundary. Confirmed on a real model: a point already 24px off
// center horizontally, 34px below it vertically (comfortably inside a
// 42px-radius circle), pushed to 74px from center by this nudge -- 32px of
// visibly empty space between the node and its own arrowhead. Fixed by
// re-deriving the border point on an ELLIPSE stretched taller by the chip
// row's height (same radiusX, radiusY grown by chipRow.height), using
// `point` itself as the aim target -- (point.x - node.cx, point.y -
// node.cy) is already proportional to the true source->target direction
// (getCircleBorderPoint scales both axes by the same factor), so this
// re-clips along that SAME direction instead of an arbitrary vertical
// line. Degenerates to exactly the old vertical-push formula when the
// point is dead-center (dx=0); tapers gracefully instead of overshooting
// for every other angle.
export function avoidChipRow(point, node, chipCount) {
  if (!chipCount) return point;
  const chipRow = chipRowExtent(chipCount);
  const bottom = node.cy + node.height / 2;
  const bandStart = bottom - node.height * CHIP_AVOID_BAND;
  const withinChipSpan = Math.abs(point.x - node.cx) <= chipRow.width / 2;
  if (!withinChipSpan || point.y < bandStart) return point;
  // A satellite can dock under any consumer kind, including a rect-shaped
  // stock -- branch the same way getNodeBorderPoint itself does, growing
  // whichever half-extent represents "downward" by the chip row's height.
  if (node.shape === 'circle') {
    return getCircleBorderPoint({ cx: node.cx, cy: node.cy, radiusX: node.width / 2, radiusY: node.height / 2 + chipRow.height }, point);
  }
  return getRectBorderPoint({ cx: node.cx, cy: node.cy, halfWidth: node.width / 2, halfHeight: node.height / 2 + chipRow.height }, point);
}

// Small visual buffer (px) so an edge's arrowhead — always the TARGET end
// (CausalLinkEdge.jsx/PipeFlowEdge.jsx's markerEnd) — stops just short of
// the node's own rendered boundary instead of touching/overlapping it.
// getNodeBorderPoint (and avoidChipRow above) compute a point exactly ON
// the true geometric boundary, with no gap ever built in — most visible on
// a constant's small 76px circle, but the underlying cause (zero gap) is
// general, not constant-specific. Source ends (a plain line start, no
// marker) are deliberately left untouched — pulling those back too would
// leave a gap with no marker shape to visually bridge it, reading as a
// disconnected line rather than a clean connection.
//
// The direction matters. React Flow's marker has refX/refY at the tip of
// its arrowhead (the polyline's 0,0 point) and the body trails BEFORE the
// path's endpoint, so the endpoint is the arrow's TIP. Moving the endpoint
// toward the centre puts the tip inside the node and buries the arrowhead
// under the node's own fill (nodes are painted above the edges): the
// reported "arrowhead is not displayed" bug. The endpoint must move AWAY
// from the centre, off the boundary, so the whole arrowhead sits outside
// the node with `gap` px between its tip and the border.
const ARROW_GAP = 4;

export function pullBackFromCenter(point, cx, cy, gap = ARROW_GAP) {
  const dx = point.x - cx, dy = point.y - cy;
  const dist = Math.hypot(dx, dy) || 1;
  const scale = (dist + gap) / dist;
  return { x: cx + dx * scale, y: cy + dy * scale };
}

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

// ellipse: { cx, cy, radiusX, radiusY } (or the legacy { cx, cy, radius }
// for a true circle -- see the radiusX/radiusY fallback below), target:
// { x, y } → point on the ellipse's boundary along the line from its
// center toward target. Strict generalization of a circle (radiusX ===
// radiusY reduces to exactly the old circle formula) -- a circle-shaped
// node that grows taller than wide (minHeight, not a fixed height, so a
// long variable name can wrap onto more lines instead of overflowing) is
// really an ellipse, and the old circle-only formula used the node's
// fixed width/2 as a uniform radius regardless of its actual rendered
// height, producing an attachment point that cut into the grown shape's
// interior instead of touching its real (taller) boundary.
export function getCircleBorderPoint(ellipse, target) {
  const dx = target.x - ellipse.cx;
  const dy = target.y - ellipse.cy;
  if (dx === 0 && dy === 0) return { x: ellipse.cx, y: ellipse.cy };
  const rx = ellipse.radiusX ?? ellipse.radius;
  const ry = ellipse.radiusY ?? ellipse.radius;
  const scale = 1 / Math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2);
  return { x: ellipse.cx + dx * scale, y: ellipse.cy + dy * scale };
}

// node: { cx, cy, width, height, shape: 'rect'|'circle', attachAxis? },
// target: { x, y }
//
// attachAxis: 'horizontal' (2G3, PipeFlowEdge.jsx only — a flow node's
// pipe ends) skips the ordinary "toward target" clip entirely and always
// attaches on the node's own horizontal center line, choosing only which
// SIDE (left/right) faces the target. This is what makes stock->valve->
// stock read as one continuous straight pipe through the valve glyph's
// own fixed bow-tie axis (FlowNode.jsx) regardless of the connected
// stock's exact vertical offset — without it, a stock sitting even a few
// px off the flow's own center would clip the pipe to a slightly-off-axis
// point on the rect's border, visibly breaking the valve-on-a-straight-
// pipe illusion 2G1's near-zero bow was built to support. Causal links
// never set this (CausalLinkEdge.jsx has its own, separate node-shape
// resolution) — they still attach to the ordinary box border.
export function getNodeBorderPoint(node, target) {
  if (node.attachAxis === 'horizontal') {
    const x = target.x >= node.cx ? node.cx + node.width / 2 : node.cx - node.width / 2;
    return { x, y: node.cy };
  }
  if (node.shape === 'circle') {
    return getCircleBorderPoint({ cx: node.cx, cy: node.cy, radiusX: node.width / 2, radiusY: node.height / 2 }, target);
  }
  return getRectBorderPoint({ cx: node.cx, cy: node.cy, halfWidth: node.width / 2, halfHeight: node.height / 2 }, target);
}

// sourceNode/targetNode: { cx, cy, width, height, shape }
// → { sourceX, sourceY, targetX, targetY }
// No Position/curvature concept here — getBezierPath's cardinal-direction
// curvature model assumes the line enters/exits each node from one of 4
// fixed sides, which produces visibly wrong swinging S-curves once the
// attachment point can land anywhere around a circle or a rect corner (as
// it does here). getFloatingCurvedPath below draws the curve directly
// instead.
export function getFloatingEdgeParams(sourceNode, targetNode) {
  const sourcePoint = getNodeBorderPoint(sourceNode, { x: targetNode.cx, y: targetNode.cy });
  const targetPoint = getNodeBorderPoint(targetNode, { x: sourceNode.cx, y: sourceNode.cy });
  return { sourceX: sourcePoint.x, sourceY: sourcePoint.y, targetX: targetPoint.x, targetY: targetPoint.y };
}

// Shared by getFloatingCurvedPath and getFloatingEdgeParamsWithBow below --
// this is the actual bow-side/bow-magnitude math, factored out so both "draw
// the curve" and "figure out where it should attach" agree on the exact same
// control point rather than two independently-tuned approximations of it.
//
// Note: `bow` is the *control point's* perpendicular offset, not the
// rendered curve's. A quadratic bezier's actual peak deviation from the
// straight chord (at t=0.5) is only half the control point's offset, so
// the clamp range here is deliberately double the on-screen separation we
// actually want (e.g. a 40px control offset reads as a ~20px visible gap).
//
// parallelIndex (0-based) fans out multiple causal links sharing the same
// unordered node pair (e.g. a +/- pair between the same two variables) into
// concentric arcs on the same side, rather than every one of them bowing to
// an identical offset and landing almost on top of each other -- see
// VisualDesigner.jsx's buildGraphFromModel, which assigns it per pair.
//
// The bow's SIDE is derived from a canonical (order-independent) direction
// for this node pair, not this edge's own source->target direction. Two
// causal links between the same two nodes running opposite ways (e.g. an
// equation-synced link, always created referenced-var -> owner, versus a
// manually-drawn one whose direction depends on click order) would
// otherwise bow to opposite physical sides. Comparing (sourceX, sourceY) to
// (targetX, targetY) lexicographically picks a fixed reference regardless
// of which end is actually the source for this particular edge.
//
// opposeSide flips that canonical side -- both PipeFlowEdge.jsx and
// CausalLinkEdge.jsx route through this same math, so a pipe and a causal
// link sharing a node pair would otherwise both land on the identical
// canonical side (just at different bow magnitudes), reading as two
// nearly-parallel lines rather than a separated loop shape. The pipe always
// takes the plain canonical side; the causal link opposes it
// (VisualDesigner.jsx's buildGraphFromModel sets opposePipe once per link by
// checking whether a pipe exists for that pair at all).
// Chord length (px) at which an edge's bow reaches its full clamped size.
// Below this the bow scales down PROPORTIONALLY with distance — a short
// link between two neighboring nodes renders as a near-direct line, not a
// loop. Without this ramp, the min-40 floor and the 0.35 slope gave a
// ~150px link a bow that was ~17% of its own length, AND (because
// getFloatingEdgeParamsWithBow aims each attachment at the bowed control
// point) rotated both endpoints ~30° away from actually facing each
// other — two adjacent nodes read as joined by a rainbow over the top
// instead of a line between them (a real user report, three screenshots).
// That endpoint rotation also used to land side-approach attachments in a
// chip-bearing node's bottom band, spuriously triggering avoidChipRow and
// running the curve underneath the chip row. Long edges (>= this
// distance) are completely unchanged.
//
// Deliberately NOT applied when opposeSide is true. opposeSide is set
// exactly once in this codebase: a causal link that shares its node pair
// with a physical pipe (VisualDesigner.jsx's opposePipe -- e.g. an
// adoption flow whose own equation reads the stock it fills, a common
// S-curve pattern). That causal link and the pipe are bowed to opposite
// sides on purpose, so the pair reads as a loop instead of one line --
// and a flow sits right next to its own stock far more often than not, so
// this is exactly a short chord. Ramping BOTH sides down by the same
// factor shrinks their absolute separation toward zero as the chord
// shortens (confirmed: ~43px apart at a typical adjacent flow/stock
// distance, collapsing to ~9px with the ramp applied) -- the causal link
// reads as landing right on top of the pipe instead of as a distinct
// loop, a regression this fix would have introduced. The pipe's own call
// (opposeSide always false) still ramps down normally -- a physical
// connection between adjacent nodes reading as a near-straight line is
// the desired look regardless of whether it has an opposing causal link.
const FULL_BOW_DISTANCE = 320;

function computeBowControlPoint(sourceX, sourceY, targetX, targetY, parallelIndex, bowRange, opposeSide) {
  const dx = targetX - sourceX;
  const dy = targetY - sourceY;
  const dist = Math.hypot(dx, dy) || 1;
  const PARALLEL_SPACING = 28;
  // parallelIndex spacing stays UNSCALED — fanned-out siblings between the
  // same pair must stay visually separated at any distance.
  const base = Math.min(bowRange.max, Math.max(bowRange.min, dist * 0.35));
  const ramp = opposeSide ? 1 : Math.min(1, dist / FULL_BOW_DISTANCE);
  const bow = base * ramp + parallelIndex * PARALLEL_SPACING;
  const mx = (sourceX + targetX) / 2;
  const my = (sourceY + targetY) / 2;
  const canonicalFlip = sourceX > targetX || (sourceX === targetX && sourceY > targetY);
  const flip = opposeSide ? !canonicalFlip : canonicalFlip;
  const cdx = flip ? -dx : dx;
  const cdy = flip ? -dy : dy;
  const px = -cdy / dist; // unit vector perpendicular to the canonical direction,
  const py = cdx / dist;  // consistent rotational sense (always same side, per pair)
  return { cx: mx + px * bow, cy: my + py * bow };
}

// A causal link very often shares its node pair with a physical stock-flow
// pipe (e.g. a flow's rate depending on its own destination stock is the
// textbook SIR reinforcing loop) -- a straight line between the same two
// border points would then run exactly parallel to, or on top of, that
// pipe. Bowing every causal-link curve consistently to one side guarantees
// visual separation from any straight connection between the same pair,
// without needing to detect whether a pipe actually exists.
//
// bowRange lets a caller other than a causal link (see PipeFlowEdge.jsx)
// reuse this same "curve directly between the two floating border points,
// no cardinal-side snapping" mechanism with a gentler bow -- a pipe doesn't
// need the same visual separation from an overlapping causal link that
// motivates the (larger) default range below, and a full-size bow would
// read as an odd, unwarranted swerve on a short stock<->flow connection.
//
// Known limitation: the bow is always perpendicular to *this* pair's own
// chord, with no awareness of any other node that chord might sweep past --
// a long link between two far-apart nodes can still arc across unrelated
// nodes in between. Full obstacle-avoidance routing (bundling, routing
// around other nodes) is a much larger effort and out of scope here.
export function getFloatingCurvedPath(sourceX, sourceY, targetX, targetY, parallelIndex = 0, bowRange = { min: 40, max: 100 }, opposeSide = false) {
  const { cx, cy } = computeBowControlPoint(sourceX, sourceY, targetX, targetY, parallelIndex, bowRange, opposeSide);
  const path = `M${sourceX},${sourceY} Q${cx},${cy} ${targetX},${targetY}`;
  // Point at t=0.5 on the quadratic bezier: B(0.5) = 0.25*P0 + 0.5*P1 + 0.25*P2.
  const labelX = 0.25 * sourceX + 0.5 * cx + 0.25 * targetX;
  const labelY = 0.25 * sourceY + 0.5 * cy + 0.25 * targetY;
  return { path, labelX, labelY };
}

// Regression: getFloatingEdgeParams attaches each end toward the OTHER
// NODE'S RAW CENTER -- identical for every edge connecting the same two
// nodes, regardless of how much any of those edges' curves bow apart in the
// middle. A pipe and its causal link, even after bowing to opposite sides
// (getFloatingCurvedPath's opposeSide), would still both attach at the same
// point on a shared node -- their arrowheads collide with each other and
// with that node's own connection-point dot exactly where it matters most.
//
// Two-pass fix: first get the plain straight-line attachment (the existing
// getFloatingEdgeParams below) to establish a preliminary chord, derive
// where THIS edge's own control point would land from it, then re-attach
// each end toward that control point instead of the other node's center.
// One pass is enough -- node radii are small relative to inter-node
// distance, so the attachment angle only shifts a little, and it's a purely
// cosmetic entry angle, not a value anything downstream depends on being
// exact.
export function getFloatingEdgeParamsWithBow(sourceNode, targetNode, parallelIndex = 0, bowRange = { min: 40, max: 100 }, opposeSide = false) {
  const prelim = getFloatingEdgeParams(sourceNode, targetNode);
  const { cx, cy } = computeBowControlPoint(prelim.sourceX, prelim.sourceY, prelim.targetX, prelim.targetY, parallelIndex, bowRange, opposeSide);
  const sourcePoint = getNodeBorderPoint(sourceNode, { x: cx, y: cy });
  const targetPoint = getNodeBorderPoint(targetNode, { x: cx, y: cy });
  return { sourceX: sourcePoint.x, sourceY: sourcePoint.y, targetX: targetPoint.x, targetY: targetPoint.y };
}

