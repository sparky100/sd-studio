// Fallback-only shape/dimension lookup shared by floating-edge routing
// (edgeGeometry.js) and canvas auto-layout (autoLayout.js). Live
// measured.width/height from React Flow always wins when available; this
// table only covers the first-paint gap before the ResizeObserver fires,
// so exact dimensions here matter less than getting `shape` (rect vs
// circle) right — except for autoLayout, which derives its whole layout
// grid from these numbers and must match the rendered node sizes (a flow
// renders 84x84, not the old 64x64).
export const NODE_SHAPES = {
  stock:         { shape: 'rect',   width: 140, height: 60 },
  flow:          { shape: 'circle', diameter: 84 },
  auxiliary:     { shape: 'circle', diameter: 84 },
  constant:      { shape: 'circle', diameter: 76 },
  tableFunction: { shape: 'circle', diameter: 76 },
  annotation:    { shape: 'rect',   width: 180, height: 90 },
};

export const DEFAULT_SHAPE = { shape: 'rect', width: 140, height: 60 };
