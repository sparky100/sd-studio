// Deterministic string → chart color mapping, so a series keeps the same
// color regardless of what else is currently hidden or what position it
// happens to render in (unlike the old `chartColors[i % n]` scheme, where
// hiding one series shifted every later series' color).
import t from '../tokens.js';

export function colorForId(id, palette = t.chartColors) {
  let h = 0;
  const s = String(id);
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}

// UX-39: colorForId's own header comment already concedes it "can't
// guarantee two simultaneously visible series always land on non-adjacent
// slots" — a real risk once several output variables share one Overlay
// chart. This assigns by a series' FIXED position in `seriesList` instead
// (the full, unfiltered list a view's parent resolves once per run) —
// sequential, so adjacent series never collide, and stable across
// hide/show toggles specifically BECAUSE it's indexed against the full
// list, not whatever subset happens to be currently visible (indexing
// against a filtered/visible-only view would reintroduce the exact
// "hiding one series shifts every later one's color" bug colorForId was
// itself built to avoid).
//
// Callers sharing one `seriesList` reference (e.g. ResultsOverlayChart's
// chart legend and SeriesSelectList's swatches, both fed the same list by
// their common parent) get matching colors for the same variable "for
// free" — canvas node colouring keeps colorForId's hash, this is for
// results-chart series only.
export function stableSeriesColor(key, seriesList, palette = t.chartColors) {
  const idx = (seriesList || []).findIndex(s => s.key === key);
  return palette[(idx >= 0 ? idx : 0) % palette.length];
}

// Colour for one RUN on a chart that plots a single variable (a per-variable
// tile, a causes-strip tile, or an overlay narrowed to one series). There
// the variable's own colour would paint every run identically, so colour
// identifies the run instead: -1 is the run being viewed, 0..n are the
// comparison runs in order. Hues are the same CVD-safe set as the variable
// palette, and the dash pattern (comparisonLineStyle) still differs per run
// so the lines stay distinguishable in greyscale.
export function runColor(runIdx, palette = t.chartColors) {
  return palette[(runIdx + 1) % palette.length];
}
