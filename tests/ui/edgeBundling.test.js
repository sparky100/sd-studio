import { describe, test, expect } from 'vitest';
import { groupBundlableEdges, computeBundlePoint, computeBundlePoints, getBundledPath, getBundledEdgeParams } from '../../src/ui/visual-designer/edgeBundling.js';

describe('groupBundlableEdges', () => {
  test('two edges sharing the same lane pair are grouped together', () => {
    const edges = [
      { id: 'e1', sourceSubModelId: 'smA', targetSubModelId: 'smB' },
      { id: 'e2', sourceSubModelId: 'smA', targetSubModelId: 'smB' },
    ];
    const groups = groupBundlableEdges(edges);
    expect(groups.size).toBe(1);
    expect([...groups.values()][0].sort()).toEqual(['e1', 'e2']);
  });

  test('the pair is unordered — A->B and B->A group together', () => {
    const edges = [
      { id: 'e1', sourceSubModelId: 'smA', targetSubModelId: 'smB' },
      { id: 'e2', sourceSubModelId: 'smB', targetSubModelId: 'smA' },
    ];
    expect(groupBundlableEdges(edges).size).toBe(1);
  });

  test('a lone edge for a pair (no partner) is pruned from the result entirely', () => {
    const edges = [{ id: 'e1', sourceSubModelId: 'smA', targetSubModelId: 'smB' }];
    expect(groupBundlableEdges(edges).size).toBe(0);
  });

  test('a same-lane edge (equal ids) is never grouped', () => {
    const edges = [
      { id: 'e1', sourceSubModelId: 'smA', targetSubModelId: 'smA' },
      { id: 'e2', sourceSubModelId: 'smA', targetSubModelId: 'smA' },
    ];
    expect(groupBundlableEdges(edges).size).toBe(0);
  });

  test('an edge with a null sub-model id on either end is never grouped', () => {
    const edges = [
      { id: 'e1', sourceSubModelId: null, targetSubModelId: 'smB' },
      { id: 'e2', sourceSubModelId: null, targetSubModelId: 'smB' },
    ];
    expect(groupBundlableEdges(edges).size).toBe(0);
  });

  test('three different lane pairs each form their own group', () => {
    const edges = [
      { id: 'a1', sourceSubModelId: 'smA', targetSubModelId: 'smB' },
      { id: 'a2', sourceSubModelId: 'smA', targetSubModelId: 'smB' },
      { id: 'b1', sourceSubModelId: 'smA', targetSubModelId: 'smC' },
      { id: 'b2', sourceSubModelId: 'smC', targetSubModelId: 'smA' },
      { id: 'lone', sourceSubModelId: 'smB', targetSubModelId: 'smC' },
    ];
    const groups = groupBundlableEdges(edges);
    expect(groups.size).toBe(2); // smA::smB and smA::smC — "lone" has no partner
  });
});

describe('computeBundlePoint', () => {
  test('a single member: the bundle point is exactly its own midpoint', () => {
    const point = computeBundlePoint([{ sourceX: 0, sourceY: 0, targetX: 100, targetY: 0 }]);
    expect(point).toEqual({ x: 50, y: 0 });
  });

  test('two members: the bundle point is the centroid of both midpoints', () => {
    const point = computeBundlePoint([
      { sourceX: 0, sourceY: 0, targetX: 100, targetY: 0 },   // midpoint (50, 0)
      { sourceX: 0, sourceY: 100, targetX: 100, targetY: 100 }, // midpoint (50, 100)
    ]);
    expect(point).toEqual({ x: 50, y: 50 });
  });
});

describe('computeBundlePoints', () => {
  test('bundled edges get the SAME shared point', () => {
    const edges = [
      { id: 'e1', sourceSubModelId: 'smA', targetSubModelId: 'smB', sourceX: 0, sourceY: 0, targetX: 600, targetY: 0 },
      { id: 'e2', sourceSubModelId: 'smA', targetSubModelId: 'smB', sourceX: 0, sourceY: 100, targetX: 600, targetY: 100 },
    ];
    const points = computeBundlePoints(edges);
    expect(points.get('e1')).toEqual(points.get('e2'));
  });

  test('an unbundled (lone) edge has no entry at all', () => {
    const edges = [{ id: 'e1', sourceSubModelId: 'smA', targetSubModelId: 'smB', sourceX: 0, sourceY: 0, targetX: 600, targetY: 0 }];
    expect(computeBundlePoints(edges).has('e1')).toBe(false);
  });

  test('empty input produces an empty map, never throws', () => {
    expect(computeBundlePoints([]).size).toBe(0);
  });

  // MIN_BUNDLE_CHORD — an edge whose RENDERED endpoints already sit close
  // (typically because a ghost made the reference local, ADR-015/028) is
  // still classified cross-lane by its variables' sub-models, but has
  // nothing to declutter: bundling it dragged two adjacent nodes into a
  // loop toward a distant corridor (screenshot-confirmed user report).
  test('an edge shorter than MIN_BUNDLE_CHORD is never bundled, even with a same-pair partner', () => {
    const edges = [
      { id: 'short', sourceSubModelId: 'smA', targetSubModelId: 'smB', sourceX: 0, sourceY: 0, targetX: 150, targetY: 0 },
      { id: 'long1', sourceSubModelId: 'smA', targetSubModelId: 'smB', sourceX: 0, sourceY: 400, targetX: 600, targetY: 400 },
      { id: 'long2', sourceSubModelId: 'smA', targetSubModelId: 'smB', sourceX: 0, sourceY: 500, targetX: 600, targetY: 500 },
    ];
    const points = computeBundlePoints(edges);
    expect(points.has('short')).toBe(false);
    expect(points.has('long1')).toBe(true);
    expect(points.has('long2')).toBe(true);
  });

  test('an excluded short edge does not drag its pair\'s bundle centroid toward itself', () => {
    const longOnly = computeBundlePoints([
      { id: 'long1', sourceSubModelId: 'smA', targetSubModelId: 'smB', sourceX: 0, sourceY: 400, targetX: 600, targetY: 400 },
      { id: 'long2', sourceSubModelId: 'smA', targetSubModelId: 'smB', sourceX: 0, sourceY: 500, targetX: 600, targetY: 500 },
    ]);
    const withShort = computeBundlePoints([
      { id: 'short', sourceSubModelId: 'smA', targetSubModelId: 'smB', sourceX: 0, sourceY: 0, targetX: 150, targetY: 0 },
      { id: 'long1', sourceSubModelId: 'smA', targetSubModelId: 'smB', sourceX: 0, sourceY: 400, targetX: 600, targetY: 400 },
      { id: 'long2', sourceSubModelId: 'smA', targetSubModelId: 'smB', sourceX: 0, sourceY: 500, targetX: 600, targetY: 500 },
    ]);
    expect(withShort.get('long1')).toEqual(longOnly.get('long1'));
  });

  test('a pair left with only one member after the short-edge exclusion has no bundle at all', () => {
    const edges = [
      { id: 'short', sourceSubModelId: 'smA', targetSubModelId: 'smB', sourceX: 0, sourceY: 0, targetX: 150, targetY: 0 },
      { id: 'long1', sourceSubModelId: 'smA', targetSubModelId: 'smB', sourceX: 0, sourceY: 400, targetX: 600, targetY: 400 },
    ];
    expect(computeBundlePoints(edges).size).toBe(0);
  });
});

describe('getBundledPath', () => {
  test('the built path starts and ends at exactly the given source/target points', () => {
    const { path } = getBundledPath(0, 0, 200, 0, { x: 100, y: 100 });
    expect(path.startsWith('M0,0')).toBe(true);
    expect(path.endsWith('200,0')).toBe(true);
  });

  test('a strength of 0 collapses to a straight line through the endpoints (no pull toward the bundle point)', () => {
    const { labelX, labelY } = getBundledPath(0, 0, 200, 0, { x: 100, y: 500 }, 0);
    // With zero pull, the curve's own midpoint sits on the straight chord between the endpoints.
    expect(labelX).toBeCloseTo(100, 5);
    expect(labelY).toBeCloseTo(0, 5);
  });

  test('a higher strength pulls the curve\'s midpoint closer to the bundle point', () => {
    const low = getBundledPath(0, 0, 200, 0, { x: 100, y: 500 }, 0.2);
    const high = getBundledPath(0, 0, 200, 0, { x: 100, y: 500 }, 0.8);
    expect(high.labelY).toBeGreaterThan(low.labelY);
  });
});

// ADR-030 — MAX_BUNDLE_PULL caps how far a bundled edge's own curve
// deviates from its straight chord, regardless of how far the shared
// bundle point sits from it (the "grotesque detour, stranded polarity
// badge" defect).
describe('getBundledEdgeParams', () => {
  const rectNode = (cx, cy) => ({ cx, cy, width: 84, height: 84, shape: 'circle' });

  test('a nearby bundle point (well within the cap) behaves exactly like the uncapped getBundledPath', () => {
    // Chord midpoint (100, 0); bundle point 40px away — 0.75 * 0.6 * 40 =
    // 18px deviation, comfortably under MAX_BUNDLE_PULL (80), so the cap
    // never engages and this should match the plain getBundledPath call.
    const source = rectNode(0, 0), target = rectNode(200, 0);
    const bundlePoint = { x: 100, y: 40 };
    const result = getBundledEdgeParams(source, target, bundlePoint);
    const plain = getBundledPath(result.sourceX, result.sourceY, result.targetX, result.targetY, bundlePoint, 0.6);
    expect(result.labelY).toBeCloseTo(plain.labelY, 5);
  });

  test('a distant bundle point is capped — the curve midpoint deviates from the chord by at most MAX_BUNDLE_PULL', () => {
    const source = rectNode(0, 0), target = rectNode(200, 0);
    const bundlePoint = { x: 100, y: 5000 }; // absurdly far — would be a huge uncapped detour
    const result = getBundledEdgeParams(source, target, bundlePoint);
    const chordMidY = (result.sourceY + result.targetY) / 2;
    expect(Math.abs(result.labelY - chordMidY)).toBeLessThanOrEqual(80 + 1e-6);
  });

  test('the cap still pulls TOWARD the bundle point, just by less — never past a nearer, uncapped pull', () => {
    const source = rectNode(0, 0), target = rectNode(200, 0);
    const nearBundle = { x: 100, y: 40 };
    const farBundle = { x: 100, y: 5000 };
    const near = getBundledEdgeParams(source, target, nearBundle);
    const far = getBundledEdgeParams(source, target, farBundle);
    // Both pull downward (positive Y), but the far one is capped to a
    // gentler deviation than a naive scale-with-distance would produce.
    expect(far.labelY).toBeGreaterThan(0);
    expect(far.labelY).toBeGreaterThan(near.labelY); // still pulled further, just not proportionally
  });

  test('attachment points land on each node\'s own border, not floating in space (source) — target is pulled back outside the boundary by the arrowhead gap', () => {
    const source = rectNode(0, 0), target = rectNode(200, 0);
    const result = getBundledEdgeParams(source, target, { x: 100, y: 5000 });
    expect(Math.hypot(result.sourceX - 0, result.sourceY - 0)).toBeCloseTo(42, 1); // radius of an 84px circle
    // Target end always gets pullBackFromCenter (ARROW_GAP=4) so its
    // arrowhead tip stops short of the node's own boundary, outside it —
    // see edgeGeometry.js's own comment on pullBackFromCenter.
    expect(Math.hypot(result.targetX - 200, result.targetY - 0)).toBeCloseTo(46, 1);
  });

  test('the built path starts and ends exactly at the returned source/target attachment points', () => {
    const source = rectNode(0, 0), target = rectNode(200, 0);
    const result = getBundledEdgeParams(source, target, { x: 100, y: 100 });
    expect(result.path.startsWith(`M${result.sourceX},${result.sourceY}`)).toBe(true);
    expect(result.path.endsWith(`${result.targetX},${result.targetY}`)).toBe(true);
  });

  // ADR-030 amendment — a bundled edge is just as capable of aiming at a
  // docked chip row as an ordinary (unbundled) one; getBundledEdgeParams
  // applies avoidChipRow to each end the same way CausalLinkEdge.jsx's
  // ordinary branch does.
  test('a non-downward bundle point leaves attachment on the natural side, not pulled toward either end\'s chip row', () => {
    const source = rectNode(0, 0), target = rectNode(200, 0);
    // Bundle point straight out to the sides (not below either node) — the
    // natural attachment for a horizontal pair stays on the left/right
    // sides regardless of chip counts, since neither end's natural point
    // falls within its own chip row's bottom band.
    const bundlePoint = { x: -50, y: 0 };
    const withChips = getBundledEdgeParams(source, target, bundlePoint, undefined, 3, 3);
    const withoutChips = getBundledEdgeParams(source, target, bundlePoint, undefined, 0, 0);
    expect(withChips.sourceX).toBeCloseTo(withoutChips.sourceX, 5);
    expect(withChips.sourceY).toBeCloseTo(withoutChips.sourceY, 5);
    expect(withChips.targetX).toBeCloseTo(withoutChips.targetX, 5);
    expect(withChips.targetY).toBeCloseTo(withoutChips.targetY, 5);
  });

  test('a bundle point straight below DOES get nudged past the chip row when chips are present', () => {
    const source = rectNode(0, 0), target = rectNode(200, 0);
    const bundlePoint = { x: 100, y: 300 }; // pulls both ends' attachment downward
    const withChips = getBundledEdgeParams(source, target, bundlePoint, undefined, 2, 2);
    const withoutChips = getBundledEdgeParams(source, target, bundlePoint, undefined, 0, 0);
    expect(withChips.sourceY).toBeGreaterThan(withoutChips.sourceY);
    expect(withChips.targetY).toBeGreaterThan(withoutChips.targetY);
  });

  test('chip counts default to 0 (no avoidance) when omitted, matching every pre-ADR-030-amendment call', () => {
    const source = rectNode(0, 0), target = rectNode(200, 0);
    const bundlePoint = { x: 100, y: 300 };
    const omitted = getBundledEdgeParams(source, target, bundlePoint);
    const explicitZero = getBundledEdgeParams(source, target, bundlePoint, undefined, 0, 0);
    expect(omitted).toEqual(explicitZero);
  });
});
