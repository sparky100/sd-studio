import { describe, test, expect } from 'vitest';
import { computeAlignmentGuides } from '../../src/ui/visual-designer/alignmentGuides.js';

// stock: rect 140x60 (see nodeShapes.js)
const stockAt = (id, x, y) => ({ id, type: 'stock', position: { x, y } });
// flow: circle, 64 diameter
const flowAt = (id, x, y) => ({ id, type: 'flow', position: { x, y } });

describe('computeAlignmentGuides', () => {
  test('no other nodes → no guides, position unchanged', () => {
    const dragged = stockAt('a', 100, 100);
    const { snappedPosition, guides } = computeAlignmentGuides(dragged, []);
    expect(guides).toEqual([]);
    expect(snappedPosition).toEqual({ x: 100, y: 100 });
  });

  test('left edges within threshold snap to align, producing a vertical guide', () => {
    const dragged = stockAt('a', 203, 100); // left edge at 203, other's left edge at 200 → 3px off
    const other = stockAt('b', 200, 400);
    const { snappedPosition, guides } = computeAlignmentGuides(dragged, [other]);
    expect(snappedPosition.x).toBe(200);
    expect(guides.some(g => g.orientation === 'vertical' && g.position === 200)).toBe(true);
  });

  test('beyond the snap threshold, no snap and no guide', () => {
    const dragged = stockAt('a', 250, 100); // 50px off from other's left edge
    const other = stockAt('b', 200, 400);
    const { snappedPosition, guides } = computeAlignmentGuides(dragged, [other]);
    expect(snappedPosition.x).toBe(250);
    expect(guides).toEqual([]);
  });

  test('centers aligning on the y axis produce a horizontal guide', () => {
    // stock center y = position.y + 30 (half of 60 height)
    const dragged = stockAt('a', 100, 100 + 2); // center y = 132
    const other = stockAt('b', 400, 100); // center y = 130
    const { snappedPosition, guides } = computeAlignmentGuides(dragged, [other]);
    expect(snappedPosition.y).toBe(100); // snapped so centers line up (132 - 2 = 130 offset applied to position)
    expect(guides.some(g => g.orientation === 'horizontal')).toBe(true);
  });

  test('snap threshold shrinks in flow-space as zoom increases', () => {
    const dragged = stockAt('a', 204, 100); // 4px off — within the 5px default threshold at zoom 1
    const other = stockAt('b', 200, 400);
    const atZoom1 = computeAlignmentGuides(dragged, [other], 1);
    expect(atZoom1.guides.length).toBe(1); // snaps at zoom 1 (4px < 5px)

    const atZoom4 = computeAlignmentGuides(dragged, [other], 4);
    expect(atZoom4.guides).toEqual([]); // 4px flow-space is a 16px on-screen distance at 4x zoom, no longer within 5 screen px
  });

  test('multiple candidate nodes: snaps to the closest match', () => {
    const dragged = stockAt('a', 203, 100);
    const near = stockAt('near', 200, 400);   // 3px away
    const far = stockAt('far', 500, 400);     // no match within threshold
    const { snappedPosition } = computeAlignmentGuides(dragged, [far, near]);
    expect(snappedPosition.x).toBe(200);
  });

  test('falls back to the DEFAULT_SHAPE bounds for an unknown node type', () => {
    const dragged = { id: 'a', type: 'not-a-real-type', position: { x: 203, y: 100 } };
    const other = { id: 'b', type: 'not-a-real-type', position: { x: 200, y: 400 } };
    expect(() => computeAlignmentGuides(dragged, [other])).not.toThrow();
  });

  // Ghost nodes (see ghosts.js's buildGhostNodes) carry a real `type` (the
  // underlying variable's kind, e.g. 'auxiliary') and a normal
  // {id, type, position} shape — this module only ever reads those fields,
  // never `data`/`data.isGhost`, so a ghost node snaps exactly like any
  // other node of the same type with no ghost-specific code needed here.
  test('a ghost-shaped node (real type, extra data.isGhost flag) snaps identically to a plain node', () => {
    const draggedGhost = { id: 'ghost:g1', type: 'auxiliary', position: { x: 203, y: 100 }, data: { isGhost: true } };
    const other = { id: 'a1', type: 'auxiliary', position: { x: 200, y: 400 } };
    const plain = { id: 'a1b', type: 'auxiliary', position: { x: 203, y: 100 } };
    const ghostResult = computeAlignmentGuides(draggedGhost, [other]);
    const plainResult = computeAlignmentGuides(plain, [other]);
    expect(ghostResult.snappedPosition).toEqual(plainResult.snappedPosition);
    expect(ghostResult.guides).toEqual(plainResult.guides);
  });
});
