// Cross-lane edge bundling (Ticket 5, ADR-029) — pure geometry, no React/DOM
// dependency, same convention as edgeGeometry.js/laneLayout.js. Targets
// exactly the gap edgeGeometry.js's own comment names: "Full obstacle-
// avoidance routing (bundling, routing around other nodes) is a much larger
// effort and out of scope here."
//
// Scope: only CROSS-LANE causal links (Ticket 3's own edgeCrossesLane flag,
// laneLayout.js) — a same-lane edge keeps today's independent per-pair bow
// (edgeGeometry.js's getFloatingCurvedPath) completely untouched. Two or
// more cross-lane links sharing the same UNORDERED pair of sub-models are
// pulled toward one shared waypoint near the midpoint between the two
// lanes' own traffic, so they read as a single visual corridor that splits
// apart only near each individual endpoint, rather than several
// independently-bowed long curves crossing the canvas at unrelated angles.
//
// This is a RENDERING change only — it never touches edge topology, the
// model, or the straight-line crossing COUNT layoutMetrics.js measures
// (that module's own comment already explains why it doesn't model the
// rendered curve at all — bundling is exactly the kind of cosmetic layer
// on top of the same topology that comment describes).

import { getNodeBorderPoint, avoidChipRow, pullBackFromCenter } from './edgeGeometry.js';

// Groups a flat list of edge-position records by their unordered
// (sourceSubModelId, targetSubModelId) pair. `edges`:
// [{ id, sourceSubModelId, targetSubModelId, ... }] — every record here is
// assumed to already be a genuine cross-lane edge (both ids real and
// different); the caller filters that upstream (mirrors how
// edgeCrossesLane itself is applied before this module ever sees an edge).
// Returns Map<pairKey, edgeId[]>, PRUNED to only pairs with 2+ members — a
// lone cross-lane edge between a pair has nothing to bundle with, so it's
// simply absent from the result and the caller falls back to ordinary
// per-pair routing for it.
export function groupBundlableEdges(edges) {
  const groups = new Map();
  for (const e of edges) {
    if (!e.sourceSubModelId || !e.targetSubModelId || e.sourceSubModelId === e.targetSubModelId) continue;
    const key = [e.sourceSubModelId, e.targetSubModelId].sort().join('::');
    const list = groups.get(key) || [];
    list.push(e.id);
    groups.set(key, list);
  }
  for (const [key, list] of groups) {
    if (list.length < 2) groups.delete(key);
  }
  return groups;
}

// The shared waypoint for one bundle: the centroid of every member edge's
// own straight-line midpoint. A soft pull target only (see getBundledPath
// below), never a literal on-canvas anchor — sub-pixel precision doesn't
// matter here the way it does for, say, a node's own position.
export function computeBundlePoint(memberEdgePositions) {
  let sx = 0, sy = 0, tx = 0, ty = 0;
  for (const p of memberEdgePositions) {
    sx += p.sourceX; sy += p.sourceY;
    tx += p.targetX; ty += p.targetY;
  }
  const n = memberEdgePositions.length;
  return { x: (sx / n + tx / n) / 2, y: (sy / n + ty / n) / 2 };
}

// Minimum RENDERED chord length (px, center to center) for an edge to be
// bundled at all. Cross-lane classification goes by the underlying
// VARIABLES' sub-models (VisualDesigner.jsx's bundlePointByEdgeId), but an
// edge can render between two instances that sit right next to each other
// — typically because a ghost (ADR-015/ADR-028) was placed to make
// exactly that reference local. Bundling such an edge pulls it toward a
// corridor centroid computed from OTHER members' (possibly far-away)
// midpoints — up to MAX_BUNDLE_PULL of detour on a chord shorter than
// that, which rendered as two adjacent nodes joined by a loop over the
// top with both attachments dragged toward the distant corridor (a real
// user report, screenshot-confirmed). A short edge has nothing to
// declutter — the ghost already did that job — so it renders the ordinary
// way. The excluded edge also stops dragging its bundle's centroid toward
// itself. ~240px ≈ three node diameters: anything shorter already reads
// as a local connection.
export const MIN_BUNDLE_CHORD = 240;

// The main entry point: from a flat list of cross-lane edge-position
// records, returns Map<edgeId, {x,y}> — only the edges that actually ended
// up in a 2+ bundle get an entry; every other edge (a lone cross-lane
// link, one whose rendered endpoints sit closer than MIN_BUNDLE_CHORD, or
// one the caller never included at all) is simply absent, which the
// caller reads as "render this one the ordinary way."
export function computeBundlePoints(edges) {
  const eligible = edges.filter(e => Math.hypot(e.targetX - e.sourceX, e.targetY - e.sourceY) >= MIN_BUNDLE_CHORD);
  const groups = groupBundlableEdges(eligible);
  const byId = new Map(eligible.map(e => [e.id, e]));
  const result = new Map();
  for (const ids of groups.values()) {
    const members = ids.map(id => byId.get(id));
    const point = computeBundlePoint(members);
    for (const id of ids) result.set(id, point);
  }
  return result;
}

const DEFAULT_BUNDLE_STRENGTH = 0.6;

// Cap (px) on how far THIS edge's own curve midpoint may deviate from its
// straight chord, regardless of how far the shared bundle point sits from
// that chord (ADR-030). Uncapped, an edge whose endpoints happen to be far
// from the rest of its bundle's centroid swept in a grotesque, unreadable
// detour toward that distant point — and its polarity badge (placed at the
// curve's own t=0.5) rode along, appearing stranded mid-canvas nowhere
// near the visible line between its actual endpoints. See cappedStrength
// below for the exact relationship this caps.
const MAX_BUNDLE_PULL = 80;

// For getBundledPath's construction, the cubic's t=0.5 point deviates from
// the chord midpoint by exactly 0.75 * strength * d, where d is the bundle
// point's own distance from that midpoint: B(0.5) = 0.125*P0 + 0.375*C1 +
// 0.375*C2 + 0.125*P3 with C1/C2 = lerp(endpoint, bundlePoint, strength);
// substituting and simplifying against the plain chord midpoint isolates
// exactly the 0.75*strength*d term. Solving that for the strength that
// would produce MAX_BUNDLE_PULL of deviation gives the cap below — nearby
// edges (small d) are completely unaffected (their own unclamped strength
// already stays under the cap), while a far edge's pull shrinks in
// proportion to how far away the bundle point actually is, rather than
// yanking it the same fixed amount as every other member of the group.
function cappedStrength(midX, midY, bundlePoint, strength) {
  const d = Math.hypot(bundlePoint.x - midX, bundlePoint.y - midY);
  if (d < 1e-6) return strength;
  return Math.min(strength, MAX_BUNDLE_PULL / (0.75 * d));
}

function lerp(a, b, t) { return a + (b - a) * t; }

// Builds a cubic-bezier path pulling THIS edge's curve toward the shared
// bundlePoint by `strength` at each end (0 = no pull, a straight line; 1 =
// both control points collapse onto the bundle point itself, an
// unreadably sharp kink) — so a bundle of several edges visually converges
// in the middle and fans out again only near each individual endpoint.
// sourceX/sourceY/targetX/targetY are expected to already be each edge's
// own individual border-attachment points AIMED AT bundlePoint (see
// CausalLinkEdge.jsx, which calls edgeGeometry.js's getNodeBorderPoint
// with bundlePoint as the aim target for exactly this reason) — aiming the
// attachment itself at the shared point, not just the curve's middle, is
// what keeps the entry/exit angle visually consistent with the rest of the
// bundle instead of kinking right at the node boundary.
export function getBundledPath(sourceX, sourceY, targetX, targetY, bundlePoint, strength = DEFAULT_BUNDLE_STRENGTH) {
  const c1x = lerp(sourceX, bundlePoint.x, strength);
  const c1y = lerp(sourceY, bundlePoint.y, strength);
  const c2x = lerp(targetX, bundlePoint.x, strength);
  const c2y = lerp(targetY, bundlePoint.y, strength);
  const path = `M${sourceX},${sourceY} C${c1x},${c1y} ${c2x},${c2y} ${targetX},${targetY}`;
  // Point at t=0.5 on this cubic bezier: B(0.5) = 0.125*P0 + 0.375*P1 + 0.375*P2 + 0.125*P3.
  const labelX = 0.125 * sourceX + 0.375 * c1x + 0.375 * c2x + 0.125 * targetX;
  const labelY = 0.125 * sourceY + 0.375 * c1y + 0.375 * c2y + 0.125 * targetY;
  return { path, labelX, labelY };
}

// Full attachment + path computation for one bundled edge, given both
// ends' FLOATING NODE boxes (edgeGeometry.js's {cx,cy,width,height,shape}
// — the TRUE, unwidened node shape; see avoidChipRow's own comment for why
// pre-widening the shape itself was the wrong approach). This is the
// module's actual entry point for rendering a bundled edge (CausalLinkEdge.
// jsx calls this instead of hand-rolling the getNodeBorderPoint +
// getBundledPath pair itself) — mirrors edgeGeometry.js's own
// getFloatingEdgeParamsWithBow two-pass shape: first work out where this
// edge's curve is actually heading (the distance-capped control points,
// from each node's own CENTER — see cappedStrength above), THEN re-attach
// each end toward that point rather than the raw shared bundlePoint.
// Capping the ATTACHMENT aim too, not just the final path's bow, is what
// stops a far edge's entry/exit angle from also warping toward a distant
// centroid.
//
// sourceChipCount/targetChipCount (optional, ADR-030): each end's own
// docked-chip count, applied via avoidChipRow the same way the ordinary
// (unbundled) case does — a bundled edge is just as capable of aiming at a
// chip row as an ordinary one. The target end additionally gets
// pullBackFromCenter — a bundled causal link still renders an arrowhead at
// its target, same gap requirement as every other edge.
export function getBundledEdgeParams(sourceNode, targetNode, bundlePoint, strength = DEFAULT_BUNDLE_STRENGTH, sourceChipCount = 0, targetChipCount = 0) {
  const midX = (sourceNode.cx + targetNode.cx) / 2;
  const midY = (sourceNode.cy + targetNode.cy) / 2;
  const sEff = cappedStrength(midX, midY, bundlePoint, strength);
  const c1 = { x: lerp(sourceNode.cx, bundlePoint.x, sEff), y: lerp(sourceNode.cy, bundlePoint.y, sEff) };
  const c2 = { x: lerp(targetNode.cx, bundlePoint.x, sEff), y: lerp(targetNode.cy, bundlePoint.y, sEff) };
  let sourcePoint = avoidChipRow(getNodeBorderPoint(sourceNode, c1), sourceNode, sourceChipCount);
  let targetPoint = avoidChipRow(getNodeBorderPoint(targetNode, c2), targetNode, targetChipCount);
  targetPoint = pullBackFromCenter(targetPoint, targetNode.cx, targetNode.cy);
  const { path, labelX, labelY } = getBundledPath(sourcePoint.x, sourcePoint.y, targetPoint.x, targetPoint.y, bundlePoint, sEff);
  return { sourceX: sourcePoint.x, sourceY: sourcePoint.y, targetX: targetPoint.x, targetY: targetPoint.y, path, labelX, labelY };
}
