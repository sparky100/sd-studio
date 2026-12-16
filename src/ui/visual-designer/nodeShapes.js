// Fallback-only shape/dimension lookup shared by floating-edge routing
// (edgeGeometry.js) and canvas auto-layout (autoLayout.js). Live
// measured.width/height from React Flow always wins when available; this
// table only covers the first-paint gap before the ResizeObserver fires,
// so exact dimensions here matter less than getting `shape` (rect vs
// circle) right — except for autoLayout, which derives its whole layout
// grid from these numbers and must match the rendered node sizes (a flow
// renders 84x84, not the old 64x64).
//
// Stock and flow heights were measured in Chrome (December 2026) after
// every stock and flow began reserving its Run value/sparkline footer even
// in Design: a one-line stock with no units draws 140x65 and a one-line
// flow 88x76. A stock that shows units draws taller still (see
// STOCK_WITH_UNITS_HEIGHT and estimatedNodeSizes below). Longer names wrap
// taller again; only a live measurement knows that.
export const NODE_SHAPES = {
  stock:         { shape: 'rect',   width: 140, height: 65 },
  // 2G3 (ADR-031/UX-01): valve-on-pipe rendering, was { shape: 'circle',
  // diameter: 84 } -- a flow used to be visually almost identical to an
  // auxiliary (also an 84px circle), differing only by border color.
  // shape stays 'rect' (not a new shape kind) so edge attachment targets
  // the box's edges -- pipes attach to its left/right per
  // PipeFlowEdge.jsx's attachAxis: 'horizontal' hint (edgeGeometry.js),
  // causal links to the ordinary box border, same as every other rect
  // node.
  flow:          { shape: 'rect', width: 88, height: 76 },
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
  // 2G2 (ADR-031/UX-02): a boundary flow's cloud source/sink. Never a
  // dagre input (see cloudOverlay.js — clouds are a render-time overlay,
  // not laid out), so this entry exists only so edgeGeometry.js's generic
  // attachment-point math has a size to route the cloud<->flow pipe
  // against — the one place a cloud touches shared geometry code, and
  // it's read-only (attachment math), not a layout-algorithm input.
  cloud:         { shape: 'circle', diameter: 36 },
};

export const DEFAULT_SHAPE = { shape: 'rect', width: 140, height: 60 };

// A stock that shows units draws an extra line (measured 140x78).
export const STOCK_WITH_UNITS_HEIGHT = 78;

// Best-known size per node id before anything has been drawn: a stock that
// shows units is taller than NODE_SHAPES.stock. Live measured sizes, when a
// caller has them, always win. Used by the layouts an imported, AI-built or
// template model gets before it renders (laneLayout.js, autoLayout.js's
// backfill, initialSubModelLayout.js), so they space stocks at the height
// they will actually draw.
export function estimatedNodeSizes(model, measuredSizeByNodeId = null) {
  const sizes = new Map();
  for (const s of model?.stocks || []) {
    if (s.units) sizes.set(s.id, { width: NODE_SHAPES.stock.width, height: STOCK_WITH_UNITS_HEIGHT });
  }
  if (measuredSizeByNodeId) {
    for (const [id, size] of measuredSizeByNodeId) if (size?.width && size?.height) sizes.set(id, size);
  }
  return sizes;
}

// Visual padding/header allowance around a sub-model container's auto-fit
// bounding box. Shared by VisualDesigner.jsx's subModelContainerGeometry
// (the actual rendered chrome) and laneLayout.js's chrome-aware lane
// stacking (ADR-030) — both need the SAME numbers so a lane gap computed
// during layout renders as the gap it was computed to be, rather than
// having this chrome silently eaten out of it.
export const SUBMODEL_PADDING = 24;
export const SUBMODEL_HEADER_HEIGHT = 28;

// The one fallback position for a member with NO stored graph.nodes entry —
// buildGraphFromModel renders it here (index = its position in the model's
// own kind list), so every layout/anchor calculation that has to name "where
// this node currently renders" must use this SAME function (shared between
// VisualDesigner.jsx and laneLayout.js's per-submodel tidy anchor — a
// private copy of the position table is exactly how the anchor and the
// canvas drift apart).
export function autoPosition(kind, index) {
  const p = { stock: { y: 220, xBase: 100, xStep: 220 }, flow: { y: 220, xBase: 220, xStep: 220 }, auxiliary: { y: 420, xBase: 100, xStep: 180 }, constant: { y: 560, xBase: 100, xStep: 180 }, tableFunction: { y: 420, xBase: 300, xStep: 180 }, annotation: { y: 40, xBase: 100, xStep: 200 } }[kind] || { y: 300, xBase: 100, xStep: 180 };
  return { x: p.xBase + index * p.xStep, y: p.y };
}
