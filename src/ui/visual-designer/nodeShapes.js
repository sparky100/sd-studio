// Fallback-only shape/dimension lookup for floating-edge routing
// (edgeGeometry.js) — live measured.width/height from React Flow always
// wins when available; this table only covers the first-paint gap before
// the ResizeObserver fires, so exact dimensions here matter less than
// getting `shape` (rect vs circle) right.
export const NODE_SHAPES = {
  stock:         { shape: 'rect',   width: 140, height: 60 },
  flow:          { shape: 'circle', diameter: 64 },
  auxiliary:     { shape: 'circle', diameter: 84 },
  constant:      { shape: 'circle', diameter: 76 },
  tableFunction: { shape: 'circle', diameter: 76 },
};

export const DEFAULT_SHAPE = { shape: 'rect', width: 140, height: 60 };
