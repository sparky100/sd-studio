import { describe, test, expect } from 'vitest';
import { getRectBorderPoint, getCircleBorderPoint, getNodeBorderPoint, getFloatingEdgeParams, getFloatingEdgeParamsWithBow, getFloatingCurvedPath, avoidChipRow, pullBackFromCenter } from '../../src/ui/visual-designer/edgeGeometry.js';
import { chipRowExtent } from '../../src/ui/visual-designer/satellites.js';

describe('getRectBorderPoint', () => {
  const rect = { cx: 100, cy: 100, halfWidth: 50, halfHeight: 30 };

  test('target due right lands on the right edge midpoint', () => {
    expect(getRectBorderPoint(rect, { x: 500, y: 100 })).toEqual({ x: 150, y: 100 });
  });

  test('target due left lands on the left edge midpoint', () => {
    expect(getRectBorderPoint(rect, { x: -500, y: 100 })).toEqual({ x: 50, y: 100 });
  });

  test('target due up lands on the top edge midpoint', () => {
    expect(getRectBorderPoint(rect, { x: 100, y: -500 })).toEqual({ x: 100, y: 70 });
  });

  test('target due down lands on the bottom edge midpoint', () => {
    expect(getRectBorderPoint(rect, { x: 100, y: 500 })).toEqual({ x: 100, y: 130 });
  });

  test('target toward a corner still lands exactly on the rect border', () => {
    const p = getRectBorderPoint(rect, { x: 1000, y: 1000 });
    const onVerticalEdge = Math.abs(Math.abs(p.x - rect.cx) - rect.halfWidth) < 1e-9;
    const onHorizontalEdge = Math.abs(Math.abs(p.y - rect.cy) - rect.halfHeight) < 1e-9;
    expect(onVerticalEdge || onHorizontalEdge).toBe(true);
    expect(Math.abs(p.x - rect.cx)).toBeLessThanOrEqual(rect.halfWidth + 1e-9);
    expect(Math.abs(p.y - rect.cy)).toBeLessThanOrEqual(rect.halfHeight + 1e-9);
  });

  test('degenerate same-center target returns the center without NaN', () => {
    expect(getRectBorderPoint(rect, { x: rect.cx, y: rect.cy })).toEqual({ x: 100, y: 100 });
  });
});

describe('getCircleBorderPoint', () => {
  const circle = { cx: 200, cy: 200, radius: 32 };

  test('border point is always exactly radius from center', () => {
    for (const target of [{ x: 500, y: 200 }, { x: 200, y: -50 }, { x: 0, y: 0 }, { x: 300, y: 350 }]) {
      const p = getCircleBorderPoint(circle, target);
      expect(Math.hypot(p.x - circle.cx, p.y - circle.cy)).toBeCloseTo(circle.radius, 9);
    }
  });

  test('target due right lands at (cx + radius, cy)', () => {
    const p = getCircleBorderPoint(circle, { x: 1000, y: 200 });
    expect(p.x).toBeCloseTo(232, 9);
    expect(p.y).toBeCloseTo(200, 9);
  });

  test('degenerate same-center target returns the center without NaN', () => {
    const p = getCircleBorderPoint(circle, { x: circle.cx, y: circle.cy });
    expect(p).toEqual({ x: 200, y: 200 });
    expect(Number.isNaN(p.x)).toBe(false);
  });

  // A circle-shaped node that's grown taller than wide (a long variable
  // name wrapped onto more lines) is really an ellipse -- these attach
  // along each of its own two axes, not a stale uniform radius.
  test('a non-square ellipse (grown oval) attaches along its own taller/narrower axis', () => {
    const ellipse = { cx: 200, cy: 200, radiusX: 42, radiusY: 80 }; // 84-wide, 160-tall oval
    const down = getCircleBorderPoint(ellipse, { x: 200, y: 1000 }); // straight down (tall axis)
    expect(down.x).toBeCloseTo(200, 9);
    expect(down.y).toBeCloseTo(200 + 80, 9); // the real, taller boundary
    const right = getCircleBorderPoint(ellipse, { x: 1000, y: 200 }); // straight right (narrow axis)
    expect(right.x).toBeCloseTo(200 + 42, 9);
    expect(right.y).toBeCloseTo(200, 9);
  });

  test('reduces to exactly the legacy circle formula when radiusX === radiusY', () => {
    const target = { x: 500, y: 350 };
    const viaRadiusXY = getCircleBorderPoint({ cx: 0, cy: 0, radiusX: 32, radiusY: 32 }, target);
    const viaLegacyRadius = getCircleBorderPoint({ cx: 0, cy: 0, radius: 32 }, target);
    expect(viaRadiusXY).toEqual(viaLegacyRadius);
  });
});

describe('getNodeBorderPoint', () => {
  test('dispatches to rect math for shape: "rect"', () => {
    const node = { cx: 0, cy: 0, width: 140, height: 60, shape: 'rect' };
    expect(getNodeBorderPoint(node, { x: 1000, y: 0 })).toEqual({ x: 70, y: 0 });
  });

  test('dispatches to circle math for shape: "circle"', () => {
    const node = { cx: 0, cy: 0, width: 64, height: 64, shape: 'circle' };
    const p = getNodeBorderPoint(node, { x: 1000, y: 0 });
    expect(p.x).toBeCloseTo(32, 9);
    expect(p.y).toBeCloseTo(0, 9);
  });

  test('a grown (non-square) circle-shape node attaches along its own taller boundary, not a stale square radius', () => {
    const node = { cx: 0, cy: 0, width: 84, height: 160, shape: 'circle' };
    const p = getNodeBorderPoint(node, { x: 0, y: 1000 }); // straight down, toward the tall axis
    expect(p.y).toBeCloseTo(80, 9); // half of 160, not half of 84
    expect(p.x).toBeCloseTo(0, 9);
  });
});

describe('getFloatingEdgeParams', () => {
  test('attaches each end to the border facing the other node', () => {
    const source = { cx: 0, cy: 0, width: 140, height: 60, shape: 'rect' };
    const target = { cx: 500, cy: 0, width: 64, height: 64, shape: 'circle' };
    const params = getFloatingEdgeParams(source, target);
    expect(params.sourceX).toBeCloseTo(70, 9); // right edge of the rect
    expect(params.targetX).toBeCloseTo(468, 9); // left edge of the circle (500 - 32)
  });

  test('swapping source and target swaps the returned points', () => {
    const a = { cx: 0, cy: 0, width: 140, height: 60, shape: 'rect' };
    const b = { cx: 300, cy: 200, width: 84, height: 84, shape: 'circle' };
    const forward = getFloatingEdgeParams(a, b);
    const backward = getFloatingEdgeParams(b, a);
    expect(backward.sourceX).toBeCloseTo(forward.targetX, 9);
    expect(backward.sourceY).toBeCloseTo(forward.targetY, 9);
    expect(backward.targetX).toBeCloseTo(forward.sourceX, 9);
    expect(backward.targetY).toBeCloseTo(forward.sourceY, 9);
  });

  test('degenerate same-position nodes do not throw or produce NaN', () => {
    const node = { cx: 50, cy: 50, width: 64, height: 64, shape: 'circle' };
    const params = getFloatingEdgeParams(node, { ...node });
    expect(Number.isNaN(params.sourceX)).toBe(false);
    expect(Number.isNaN(params.targetX)).toBe(false);
  });
});

// Regression: getFloatingEdgeParams (plain) attaches each end toward the
// OTHER NODE'S RAW CENTER -- identical for every edge connecting the same
// two nodes, no matter how differently their curves bow apart in the
// middle. Live report: a pipe and its causal link, even after bowing to
// opposite sides (opposePipe), still both attached at the same point on the
// shared node -- their arrowheads collided with each other and with that
// node's own connection-point dot. getFloatingEdgeParamsWithBow attaches
// toward the edge's own control point instead, so two edges with different
// bow directions naturally fan apart at their endpoints too.
describe('getFloatingEdgeParamsWithBow', () => {
  const a = { cx: 0, cy: 0, width: 140, height: 60, shape: 'rect' };
  const b = { cx: 500, cy: 0, width: 64, height: 64, shape: 'circle' };

  test('with no bow-side difference, still attaches close to the plain straight-line points (small angular correction only)', () => {
    const plain = getFloatingEdgeParams(a, b);
    const bowed = getFloatingEdgeParamsWithBow(a, b, 0, undefined, false);
    // Same side of the node, not a wildly different attachment point --
    // node radii are small relative to the 500px inter-node distance here.
    expect(Math.abs(bowed.sourceX - plain.sourceX)).toBeLessThan(20);
    expect(Math.abs(bowed.targetX - plain.targetX)).toBeLessThan(20);
  });

  test('a pipe (opposeSide: false/omitted) and its causal link (opposeSide: true) attach at DIFFERENT points on the shared node — the actual fix', () => {
    const pipeAttach = getFloatingEdgeParamsWithBow(a, b, 0, { min: 10, max: 28 }, false);
    const causalAttach = getFloatingEdgeParamsWithBow(a, b, 0, { min: 40, max: 100 }, true);
    // Before this fix, both would land on the exact same point (the plain
    // straight-line attachment) regardless of bow side or magnitude.
    expect(pipeAttach.targetY).not.toBeCloseTo(causalAttach.targetY, 3);
    expect(pipeAttach.sourceY).not.toBeCloseTo(causalAttach.sourceY, 3);
  });

  test('the two attachment points still land exactly on each node\'s actual border, not floating off it', () => {
    const { sourceX, sourceY, targetX, targetY } = getFloatingEdgeParamsWithBow(a, b, 0, undefined, true);
    // a is a 140x60 rect centered at (0,0) — border is at |x|<=70, |y|<=30.
    expect(Math.abs(sourceX)).toBeLessThanOrEqual(70 + 1e-9);
    expect(Math.abs(sourceY)).toBeLessThanOrEqual(30 + 1e-9);
    // b is a 64-diameter circle centered at (500,0) — border is exactly 32 from center.
    expect(Math.hypot(targetX - 500, targetY - 0)).toBeCloseTo(32, 6);
  });

  test('degenerate same-position nodes do not throw or produce NaN', () => {
    const node = { cx: 50, cy: 50, width: 64, height: 64, shape: 'circle' };
    const params = getFloatingEdgeParamsWithBow(node, { ...node });
    expect(Number.isNaN(params.sourceX)).toBe(false);
    expect(Number.isNaN(params.targetX)).toBe(false);
  });
});

describe('getFloatingCurvedPath', () => {
  test('starts and ends exactly at the given source/target points', () => {
    const { path } = getFloatingCurvedPath(0, 0, 200, 0);
    expect(path.startsWith('M0,0')).toBe(true);
    expect(path.endsWith('200,0')).toBe(true);
  });

  test('bows away from the straight line -- the midpoint is not exactly on it', () => {
    // A straight line from (0,0) to (200,0) has midpoint (100,0); the curve's
    // actual midpoint must be offset from that, which is the whole point --
    // it must never coincide with a straight pipe between the same two nodes.
    const { labelX, labelY } = getFloatingCurvedPath(0, 0, 200, 0);
    expect(labelX).toBeCloseTo(100, 9); // still centered along the axis...
    expect(Math.abs(labelY)).toBeGreaterThan(10); // ...but bowed off it perpendicular
  });

  test('bow direction is consistent regardless of edge length or angle (same rotational sense)', () => {
    const short = getFloatingCurvedPath(0, 0, 50, 0);
    const long = getFloatingCurvedPath(0, 0, 500, 0);
    // Both bow to the same side (same sign) for the same left-to-right direction.
    expect(Math.sign(short.labelY)).toBe(Math.sign(long.labelY));
  });

  test('bow magnitude is clamped -- does not grow unbounded for very long edges', () => {
    const { labelY } = getFloatingCurvedPath(0, 0, 5000, 0);
    expect(Math.abs(labelY)).toBeLessThanOrEqual(50); // half of the 100px max control-point offset (midpoint of quadratic bezier)
  });

  test('does not throw or produce NaN for a zero-length edge', () => {
    const { path, labelX, labelY } = getFloatingCurvedPath(10, 10, 10, 10);
    expect(Number.isNaN(labelX)).toBe(false);
    expect(Number.isNaN(labelY)).toBe(false);
    expect(typeof path).toBe('string');
  });

  // Regression: PipeFlowEdge.jsx used to pick one of 4 fixed cardinal exit
  // sides based purely on whichever of dx/dy was larger — a target only
  // slightly more vertical than horizontal from its source (a shallow
  // diagonal, e.g. an outflow auto-layout placed a bit above its stock)
  // still got snapped to a top/bottom exit, which made getBezierPath shoot
  // the curve straight up before bending toward the actual target: a
  // visibly wrong, exaggerated swoop. Floating border points + a direct
  // curve have no such snapping threshold to get wrong, at any angle.
  test('a shallow-diagonal target produces a curve that stays close to the straight chord (no cardinal-snap swoop)', () => {
    // Mostly-rightward, slightly-upward — the exact shape of the reported
    // bug (dx=333, dy=-341: dy is marginally LARGER, so the old cardinal
    // model snapped this to a vertical top/bottom exit).
    const { labelY } = getFloatingCurvedPath(0, 0, 333, -341, 0, { min: 10, max: 28 });
    // The straight chord's midpoint is at y=-170.5; a swoop-free curve's
    // label point should sit close to that, not swing far off it the way an
    // artificial vertical exit would.
    expect(Math.abs(labelY - -170.5)).toBeLessThan(30);
  });

  test('a custom bowRange overrides the default clamp — a pipe-sized range bows less than a causal-link-sized one for the same edge', () => {
    const causalLinkSized = getFloatingCurvedPath(0, 0, 200, 0); // default range
    const pipeSized = getFloatingCurvedPath(0, 0, 200, 0, 0, { min: 10, max: 28 });
    expect(Math.abs(pipeSized.labelY)).toBeLessThan(Math.abs(causalLinkSized.labelY));
  });

  test('a very short edge never collapses to an exactly straight line', () => {
    const { labelY } = getFloatingCurvedPath(0, 0, 20, 0, 0, { min: 10, max: 28 });
    expect(Math.abs(labelY)).toBeGreaterThan(0);
  });

  // Short-edge bow ramp (FULL_BOW_DISTANCE) — screenshot-confirmed user
  // report: two adjacent nodes read as joined by a loop over the top
  // instead of a line between them, because the min-40 floor + 0.35 slope
  // gave a ~150px chord a bow that was ~17% of its own length.
  describe('bow scales down proportionally for short chords', () => {
    test('a neighbor-distance chord (150px) bows gently — a near-direct line, not a loop', () => {
      const { labelY } = getFloatingCurvedPath(0, 0, 150, 0);
      expect(Math.abs(labelY)).toBeLessThan(15); // was ~26 before the ramp
      expect(Math.abs(labelY)).toBeGreaterThan(5); // still visibly curved
    });

    test('a long chord is completely unchanged by the ramp — full clamped bow', () => {
      const { labelY } = getFloatingCurvedPath(0, 0, 400, 0);
      expect(Math.abs(labelY)).toBeCloseTo(50, 6); // half the 100 control-point cap, exactly as before
    });

    test('parallelIndex fan-out spacing is NOT scaled down on short chords', () => {
      const first = getFloatingCurvedPath(0, 0, 150, 0, 0);
      const second = getFloatingCurvedPath(0, 0, 150, 0, 1);
      // The siblings stay a full PARALLEL_SPACING/2 (14px visible) apart.
      expect(Math.abs(second.labelY) - Math.abs(first.labelY)).toBeCloseTo(14, 6);
    });

    // Regression: a naive "always ramp short chords" version of this fix
    // shrank the pipe/causal-link loop (below) down to near-overlap for a
    // typical adjacent flow-stock distance, reading as two arrows stacked
    // on each other instead of a loop — caught before shipping, via a real
    // user screenshot of exactly this pattern.
    test('opposeSide (the pipe/causal-link loop pair) is exempt from the ramp — stays fully bowed even on a short chord', () => {
      const withRamp = getFloatingCurvedPath(0, 0, 180, 0, 0, undefined, true);
      // Full magnitude for this bowRange/distance combo (min(100, max(40, 180*0.35))=63),
      // matching what opposeSide:true produced before the ramp existed at all.
      const withoutRampEquivalent = getFloatingCurvedPath(0, 0, 5000, 0, 0, { min: 63, max: 63 }, true);
      expect(Math.abs(withRamp.labelY)).toBeCloseTo(Math.abs(withoutRampEquivalent.labelY), 1);
    });

    test('a pipe (opposeSide false) sharing a pair with an opposed causal link still separates visibly on a short adjacent flow/stock chord', () => {
      const flow = { cx: 0, cy: 0, width: 84, height: 84, shape: 'circle' };
      const stock = { cx: 180, cy: 0, width: 140, height: 60, shape: 'rect' };
      const pipe = getFloatingEdgeParamsWithBow(flow, stock, 0, { min: 10, max: 28 }, false);
      const causal = getFloatingEdgeParamsWithBow(flow, stock, 0, undefined, true);
      // Comfortably distinct lines, not two arrows landing on top of each
      // other — well above the ~9px an unguarded ramp produced here.
      expect(Math.abs(pipe.targetY - causal.targetY)).toBeGreaterThan(20);
    });
  });

  // Regression: two causal links between the SAME pair of nodes running in
  // OPPOSITE directions (e.g. an equation-synced link, always created
  // referenced-var -> owner, versus a manually-drawn one whose direction
  // depends on click order) used to bow to opposite physical sides, since
  // the bow's rotational sense was derived from this edge's own
  // source->target vector. One link would form a clean loop shape with any
  // parallel pipe between the same pair; the other would bow the opposite
  // way and run back alongside it as two adjacent lines instead of a loop.
  // The bow side must depend only on the unordered node PAIR, not on which
  // end happens to be source vs target for a particular link.
  describe('bow side is independent of which end is source vs target (regression)', () => {
    test('swapping source and target keeps the control point (and therefore the bow side) identical', () => {
      const forward = getFloatingCurvedPath(0, 0, 200, 100, 0, { min: 10, max: 28 });
      const reversed = getFloatingCurvedPath(200, 100, 0, 0, 0, { min: 10, max: 28 });
      // The control point is the same physical point in space regardless of
      // which end is source vs target — same side of the chord.
      const controlOf = ({ path }) => path.match(/Q([\d.-]+),([\d.-]+)/).slice(1, 3).map(Number);
      expect(controlOf(forward)).toEqual(controlOf(reversed));
    });

    test('the path\'s own start/end — and therefore the rendered arrowhead\'s direction — still follows the real source/target, unaffected by the canonical bow-side fix', () => {
      const forward = getFloatingCurvedPath(0, 0, 200, 100);
      const reversed = getFloatingCurvedPath(200, 100, 0, 0);
      expect(forward.path.startsWith('M0,0')).toBe(true);
      expect(forward.path.endsWith('200,100')).toBe(true);
      expect(reversed.path.startsWith('M200,100')).toBe(true);
      expect(reversed.path.endsWith('0,0')).toBe(true);
    });

    test('two links between the same pair, drawn in opposite directions, bow to the same side even with different parallelIndex values (a +/- pair fanning out)', () => {
      const linkAtoB = getFloatingCurvedPath(0, 0, 300, 0, 0);
      const linkBtoA = getFloatingCurvedPath(300, 0, 0, 0, 1); // second link of the pair, opposite direction, fanned one step out
      // Same sign — both bow to the same physical side of the A-B chord.
      expect(Math.sign(linkAtoB.labelY)).toBe(Math.sign(linkBtoA.labelY));
    });
  });

  // Regression: PipeFlowEdge.jsx and CausalLinkEdge.jsx both call this same
  // function. Once the bow side became a fixed property of the node pair
  // (the fix above), a pipe and a causal link sharing a pair landed on the
  // SAME canonical side by default — just at different bow magnitudes —
  // reading as two nearly-parallel lines rather than a loop shape. opposeSide
  // is how VisualDesigner.jsx's buildGraphFromModel tells a causal link "a
  // pipe already occupies the canonical side for this pair, bow the other way".
  describe('opposeSide flips the bow to the other physical side (for a causal link sharing a pair with a pipe)', () => {
    test('opposeSide: true bows to the opposite side from the default (false) for the same source/target', () => {
      // A horizontal chord through the origin (my = 0), same convention as
      // the "bow direction is consistent" test above — isolates the
      // perpendicular deviation in labelY's sign. A diagonal chord's own
      // nonzero midpoint-y can dominate labelY's sign even when the
      // underlying control point correctly reflects to the other side.
      const withoutOppose = getFloatingCurvedPath(0, 0, 200, 0, 0, undefined, false);
      const withOppose = getFloatingCurvedPath(0, 0, 200, 0, 0, undefined, true);
      expect(Math.sign(withOppose.labelY)).toBe(-Math.sign(withoutOppose.labelY));
    });

    test('opposeSide leaves the path\'s start/end (and so the arrowhead direction) untouched — only the bow side changes', () => {
      const { path } = getFloatingCurvedPath(0, 0, 200, 100, 0, undefined, true);
      expect(path.startsWith('M0,0')).toBe(true);
      expect(path.endsWith('200,100')).toBe(true);
    });

    test('opposeSide still bows consistently regardless of which end is source vs target, same as the non-opposed case', () => {
      const forward = getFloatingCurvedPath(0, 0, 200, 100, 0, undefined, true);
      const reversed = getFloatingCurvedPath(200, 100, 0, 0, 0, undefined, true);
      const controlOf = ({ path }) => path.match(/Q([\d.-]+),([\d.-]+)/).slice(1, 3).map(Number);
      expect(controlOf(forward)).toEqual(controlOf(reversed));
    });

    test('defaults to false (unopposed) when omitted, matching every existing caller\'s behavior', () => {
      const omitted = getFloatingCurvedPath(0, 0, 200, 100);
      const explicitFalse = getFloatingCurvedPath(0, 0, 200, 100, 0, undefined, false);
      expect(omitted).toEqual(explicitFalse);
    });
  });
});

// ADR-030 amendment — an edge attaching to a node one or more satellite
// constants dock under should clear the chip row only when it's actually
// approaching from underneath; every other direction (side, above, steep
// diagonal) must land exactly where it would on the bare node, so the
// attachment side always faces the OTHER end of the edge, not the chips.
// (Supersedes the original expandNodeBoxForChips, which pre-widened the
// whole node shape and distorted attachment for every direction — see
// edgeGeometry.js's own comment on avoidChipRow for the real screenshot
// that caught this.)
describe('avoidChipRow', () => {
  const auxNode = { cx: 100, cy: 100, width: 84, height: 84, shape: 'circle' };

  test('zero chips: returns the exact same object (no-op, no new allocation)', () => {
    const point = { x: 100, y: 142 };
    expect(avoidChipRow(point, auxNode, 0)).toBe(point);
  });

  test('a point straight below, within the chip span and bottom band, is pushed past the chip row', () => {
    const point = { x: 100, y: 140 }; // near the bottom of the 84px circle
    const pushed = avoidChipRow(point, auxNode, 1);
    const chipRow = chipRowExtent(1);
    const bottom = auxNode.cy + auxNode.height / 2;
    expect(pushed.x).toBe(point.x);
    expect(pushed.y).toBe(bottom + chipRow.height);
  });

  test('a point directly to the side (same y as center) is returned untouched', () => {
    const point = { x: 142, y: 100 };
    expect(avoidChipRow(point, auxNode, 3)).toEqual(point);
  });

  test('a point above the node is returned untouched', () => {
    const point = { x: 100, y: 58 };
    expect(avoidChipRow(point, auxNode, 3)).toEqual(point);
  });

  test('a point outside the chip row\'s horizontal span (even if low) is returned untouched', () => {
    const chipRow = chipRowExtent(1);
    const point = { x: auxNode.cx + chipRow.width / 2 + 50, y: auxNode.cy + auxNode.height / 2 - 1 };
    expect(avoidChipRow(point, auxNode, 1)).toEqual(point);
  });

  // Regression case mirroring the screenshot: subsidy_generation_cost has 3
  // docked chips; the ghost it connects to sits up-and-to-the-right. The
  // natural (unwidened) attachment point already lands on the node's right
  // side, well clear of the chip span/bottom band — avoidChipRow must leave
  // it there, not drag it back down toward the chips.
  test('a natural attachment point on the side facing an up-right target is left alone, not pulled toward the chip row', () => {
    const threeChipNode = { cx: 300, cy: 300, width: 84, height: 84, shape: 'circle' };
    const target = { x: 500, y: 150 }; // up and to the right
    const natural = getNodeBorderPoint(threeChipNode, target);
    const result = avoidChipRow(natural, threeChipNode, 3);
    expect(result).toEqual(natural);
    expect(Math.abs(result.x - threeChipNode.cx)).toBeGreaterThan(10);
  });

  // Second regression, caught on a real model: for a point that's within
  // the trigger zone but NOT dead-center (e.g. an approach from below AND
  // to the side — comfortably inside the node's own true radius), the
  // original fix held x fixed and pushed y down by the chip row's height,
  // which for anything off-center walks the point well outside the node's
  // actual circular boundary — a visibly floating, disconnected-looking
  // arrowhead (confirmed: a point 42px from center on an 84px circle was
  // pushed to 74px from center, i.e. 32px of empty space past the node).
  // Real numbers below are annual_emissions -> annual_carbon_cost from a
  // pasted model, where annual_carbon_cost has 2 docked chips.
  test('an off-center approach (below AND to the side) stays close to the node, not walked far outside it', () => {
    const node = { cx: 423.5, cy: 2412, width: 84, height: 84, shape: 'circle' };
    // The natural (pre-avoidance) attachment point for this real edge —
    // already exactly on the node's true 42px-radius boundary.
    const natural = { x: 399.4067683010728, y: 2446.4022700748337 };
    const pushed = avoidChipRow(natural, node, 2);
    const distFromCenter = Math.hypot(pushed.x - node.cx, pushed.y - node.cy);
    // The clearance grows with the two-line chip height, but stays inside
    // the expanded ellipse instead of pushing all the way down at fixed x.
    const extent = chipRowExtent(2);
    const fixedXPushDistance = Math.hypot(natural.x - node.cx, node.height / 2 + extent.height);
    expect(distFromCenter).toBeLessThan(fixedXPushDistance);
    expect(distFromCenter).toBeLessThan(42 + extent.height);
    expect(distFromCenter).toBeGreaterThan(42); // still genuinely past the node, not a no-op
  });

  test('the off-center fix degenerates to the exact same result as the straight-down case when x is already centered', () => {
    // dx=0 is the one case where "hold x fixed, push y down" and "re-clip
    // along the same direction on a taller ellipse" must agree exactly —
    // confirms the fix is a strict generalization, not a behavior change
    // for the case the original tests already covered.
    const point = { x: 100, y: 140 };
    const pushed = avoidChipRow(point, auxNode, 1);
    const chipRow = chipRowExtent(1);
    const bottom = auxNode.cy + auxNode.height / 2;
    expect(pushed.x).toBeCloseTo(100, 9);
    expect(pushed.y).toBeCloseTo(bottom + chipRow.height, 9);
  });

  test('a rect-shaped consumer (e.g. a stock with a docked satellite) also stays close to its own boundary, not just circles', () => {
    const stockNode = { cx: 200, cy: 200, width: 140, height: 60, shape: 'rect' };
    // Off-center-below, within the chip span and bottom band.
    const natural = { x: 230, y: 230 };
    const pushed = avoidChipRow(natural, stockNode, 2);
    const distFromCenter = Math.hypot(pushed.x - stockNode.cx, pushed.y - stockNode.cy);
    // True corner-to-center distance is at most hypot(70,30)=~76; the push
    // should stay in the same ballpark, not balloon arbitrarily.
    expect(distFromCenter).toBeLessThan(110);
  });
});

// New feedback: an edge's arrowhead (always the target end) landed exactly
// ON the node's rendered boundary with zero visual buffer. The marker's tip
// is at the path's endpoint and its body trails back along the line, so the
// endpoint must sit OUTSIDE the boundary — pullBackFromCenter moves the
// FINAL target-end point away from the node's center by a small fixed gap,
// leaving the whole arrowhead visible just short of the boundary. (Moving
// it toward the center put the tip inside the node and buried the arrowhead
// under the node's fill — the reported missing-arrowhead bug.)
describe('pullBackFromCenter', () => {
  test('moves a point ARROW_GAP (4px) farther from the center along the same direction', () => {
    const cx = 0, cy = 0;
    const point = { x: 100, y: 0 };
    const pulled = pullBackFromCenter(point, cx, cy);
    expect(pulled.x).toBeCloseTo(104, 6);
    expect(pulled.y).toBeCloseTo(0, 6);
  });

  test('preserves direction for a diagonal point', () => {
    const cx = 10, cy = 10;
    const point = { x: 10 + 30, y: 10 + 40 }; // dist 50, unit (0.6, 0.8)
    const pulled = pullBackFromCenter(point, cx, cy, 5);
    expect(pulled.x).toBeCloseTo(10 + 55 * 0.6, 6);
    expect(pulled.y).toBeCloseTo(10 + 55 * 0.8, 6);
  });

  test('a point inside the gap distance still moves outward by the gap, never inward', () => {
    const cx = 0, cy = 0;
    const point = { x: 2, y: 0 }; // dist 2, gap 4
    const pulled = pullBackFromCenter(point, cx, cy);
    expect(pulled.x).toBeCloseTo(6, 6);
    expect(pulled.y).toBeCloseTo(0, 6);
  });

  test('a point exactly at the center stays at the center (no divide-by-zero blowup)', () => {
    const pulled = pullBackFromCenter({ x: 5, y: 5 }, 5, 5);
    expect(pulled.x).toBeCloseTo(5, 6);
    expect(pulled.y).toBeCloseTo(5, 6);
  });
});
