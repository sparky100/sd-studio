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
  // Sub-model containers store their real bounds in
  // model.graph.subModelLayout[id].{width,height} (see ADR-024) — this is
  // only the fallback used before that layout entry exists (a sub-model
  // just grouped, not yet resized) or before measured.width/height fires.
  subModel:      { shape: 'rect',   width: 320, height: 220 },
  // Collapsed sub-models render as a small fixed-size box regardless of
  // their expanded bounds (draw.io's fold-to-a-box pattern) — used both as
  // the fallback here and as the actual rendered size in SubModelNode.jsx.
  subModelCollapsed: { shape: 'rect', width: 160, height: 64 },
};

export const DEFAULT_SHAPE = { shape: 'rect', width: 140, height: 60 };
