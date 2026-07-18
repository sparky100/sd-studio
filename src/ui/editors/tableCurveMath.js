// Pure coordinate-transform math for the graphical table-function curve
// editor (TableCurveEditor.jsx). Kept separate from the component so
// drag-gesture behavior can be tested without simulating pointer events in
// jsdom, which is brittle. See docs/decisions/ADR-009-table-curve-editor.md.

// Bounds of the data space to display, with a 10% padding margin so points
// never sit exactly on the plot edge. Degenerate (single-value) axes get a
// +/-1 span so the plot never divides by zero.
export function computeBounds(xyData) {
  if (!xyData || xyData.length === 0) return { xMin: 0, xMax: 1, yMin: 0, yMax: 1 };
  const xs = xyData.map(p => p.x), ys = xyData.map(p => p.y);
  let xMin = Math.min(...xs), xMax = Math.max(...xs);
  let yMin = Math.min(...ys), yMax = Math.max(...ys);
  if (xMin === xMax) { xMin -= 1; xMax += 1; }
  if (yMin === yMax) { yMin -= 1; yMax += 1; }
  const xPad = (xMax - xMin) * 0.1, yPad = (yMax - yMin) * 0.1;
  return { xMin: xMin - xPad, xMax: xMax + xPad, yMin: yMin - yPad, yMax: yMax + yPad };
}

// Data space → SVG pixel space. Screen y grows downward; data y grows
// upward, so the y axis is inverted here.
export function dataToScreen(x, y, bounds, width, height) {
  const px = ((x - bounds.xMin) / (bounds.xMax - bounds.xMin)) * width;
  const py = height - ((y - bounds.yMin) / (bounds.yMax - bounds.yMin)) * height;
  return { px, py };
}

export function screenToData(px, py, bounds, width, height) {
  const x = bounds.xMin + (px / width) * (bounds.xMax - bounds.xMin);
  const y = bounds.yMin + ((height - py) / height) * (bounds.yMax - bounds.yMin);
  return { x, y };
}

// Rounds to a sane number of significant decimals for display/storage —
// raw pointer-drag math otherwise accumulates long floating-point tails.
export function roundData(v) {
  return Math.round(v * 1000) / 1000;
}
