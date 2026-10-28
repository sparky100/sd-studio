// Gentle tidy (layout stream B3): fix overlaps and crammed pairs by moving
// as little as possible, instead of re-arranging the diagram. A full Tidy
// rebuilds every lane from scratch, which loses an arrangement someone has
// already learned to read. This keeps every node where it is unless it is
// on top of, or closer than `gap` to, another one, and then pushes the pair
// apart along whichever axis needs the shorter move.
//
// Pure — no React. Input and output use the same top-left + size rects as
// layoutMetrics.js, so the result can be measured with computeLayoutMetrics.

import { TIGHT_CLEARANCE_THRESHOLD } from './layoutMetrics.js';

const MAX_PASSES = 60;

// Separation on each axis: positive is a real gap, negative an overlap.
function axisGaps(a, b) {
  return {
    x: Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width)),
    y: Math.max(b.y - (a.y + a.height), a.y - (b.y + b.height)),
  };
}

/**
 * rects: [{ id, x, y, width, height }]. movableIds: the ids that may move;
 * every other rect is a fixed obstacle (pinned nodes, ghosts, anything
 * outside the chosen scope). Returns { positions: { id: {x, y} } } for the
 * nodes that moved, and `remaining`, the number of conflicts left when the
 * pass limit was hit (0 when everything was resolved). Deterministic: pairs
 * are visited in input order and ties go right and down.
 */
export function computeGentleTidy(rects, { movableIds, gap = TIGHT_CLEARANCE_THRESHOLD } = {}) {
  const movable = new Set(movableIds ?? rects.map(r => r.id));
  const boxes = rects.map(r => ({ ...r }));
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    let moved = false;
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        const aMoves = movable.has(a.id), bMoves = movable.has(b.id);
        const gaps = axisGaps(a, b);
        if (Math.max(gaps.x, gaps.y) >= gap) continue;
        if (!aMoves && !bMoves) continue; // two fixed nodes: not ours to fix
        // The axis that already has the larger gap needs the shorter push.
        const axis = gaps.x >= gaps.y ? 'x' : 'y';
        const size = axis === 'x' ? 'width' : 'height';
        // A hair over the gap, so float rounding can't leave the pair one
        // ulp short of it and still counted as crammed.
        const need = gap - gaps[axis] + 0.01;
        const aCentre = a[axis] + a[size] / 2, bCentre = b[axis] + b[size] / 2;
        const direction = bCentre >= aCentre ? 1 : -1; // b goes this way, a the other
        if (aMoves && bMoves) {
          a[axis] -= direction * need / 2;
          b[axis] += direction * need / 2;
        } else if (bMoves) b[axis] += direction * need;
        else a[axis] -= direction * need;
        moved = true;
      }
    }
    if (!moved) break;
  }
  let remaining = 0;
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const g = axisGaps(boxes[i], boxes[j]);
      if (Math.max(g.x, g.y) < gap && (movable.has(boxes[i].id) || movable.has(boxes[j].id))) remaining++;
    }
  }
  const positions = {};
  boxes.forEach((box, i) => {
    const before = rects[i];
    if (box.x !== before.x || box.y !== before.y) positions[box.id] = { x: box.x, y: box.y };
  });
  return { positions, remaining };
}
