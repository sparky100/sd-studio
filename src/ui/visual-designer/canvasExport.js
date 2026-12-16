import { rewriteUnsupportedColors } from '../shared/html2canvasColors.js';
import { loadHtml2canvas } from '../shared/loadHtml2canvas.js';

// Captures the @xyflow/react canvas as a base64 PNG data URL.
//
// Why this is not just `html2canvas(canvas)`
// -------------------------------------------
// html2canvas re-renders a *clone* of the DOM, and that clone does not
// behave like the live canvas in three ways, each of which silently
// corrupted the picture:
//
// 1. **Pipes and causal links disappeared.** @xyflow/react 12 draws every
//    edge as its own `<svg>` with NO width/height/viewBox, positioned at
//    the flow origin, whose paths use absolute flow coordinates and
//    escape the element's 300x150 CSS box via `overflow: visible`.
//    html2canvas rasterises an inline `<svg>` by serialising it into an
//    `<img>`, and an image has no `overflow: visible` — everything outside
//    that 300x150 box was clipped away. Every link in the diagram fell
//    outside it, so the export showed stocks and flows with nothing
//    joining them.
// 2. **Arrowheads went missing too.** The `marker-end` arrows are
//    `url(#…)` references to `<defs>` that live in a *different* `<svg>`
//    (`.react-flow__marker`), so they do not resolve inside the
//    serialised, standalone edge image.
// 3. **The crop was not the visible window.** The capture target was
//    `.react-flow__renderer`, which is `overflow: visible`; the clip lives
//    on its parent `.react-flow` (`overflow: hidden`). html2canvas only
//    applies clipping for elements *inside* the target, so the export
//    painted parts of the diagram that were panned or zoomed out of view
//    and cut others at the wrong place — "close, but something is missing
//    and something is there that shouldn't be".
//
// So: capture `.react-flow` itself (whose own `overflow: hidden` gives
// exactly the visible window), drop the canvas chrome (minimap, zoom
// controls, attribution) and, for every edge `<svg>`, size the clone to
// its content's bounding box (measured on the live DOM, where the browser
// still knows it) and inline the marker `<defs>` it references.
//
// The background is left as the canvas paints it (`backgroundColor: null`)
// rather than forced white, so a dark-theme diagram exports as the
// diagram, not as white text on white.

export const EDGE_SVG_SELECTOR = '.react-flow__edges > svg';
const MARKER_SVG_SELECTOR = '.react-flow__marker';

// Canvas chrome that is not part of the diagram.
const CHROME_SELECTORS = [
  '.react-flow__minimap',
  '.react-flow__controls',
  '.react-flow__attribution',
  '.react-flow__panel',
  '.react-flow__selection',
  '.react-flow__nodesselection-rect',
];

// Room for the stroke width and the arrowhead, which sit outside the
// path's own bounding box.
const EDGE_PADDING = 12;

function areaOf(el) {
  if (!el?.getBoundingClientRect) return 0;
  const r = el.getBoundingClientRect();
  return Math.max(0, r.width) * Math.max(0, r.height);
}

// The canvas to capture. `host` may be a React ref, an element, or a
// document. A page can hold more than one React Flow canvas at once (the
// AI designer's preview, the Dominance diagram, the Run replay), and
// capturing "the first `.react-flow__renderer` in the document" is how an
// export ends up showing a different canvas than the one on screen — so
// prefer the largest one that is actually laid out.
export function resolveCanvasRoot(host) {
  const target = host?.current ?? host;
  if (!target) return null;
  const scope = target.nodeType === 9 ? target.documentElement : target;
  if (!scope?.querySelectorAll) return null;
  const all = scope.matches?.('.react-flow')
    ? [scope]
    : Array.from(scope.querySelectorAll('.react-flow'));
  if (all.length === 0) return null;
  const laidOut = all.filter(el => el.getClientRects && el.getClientRects().length > 0);
  const pool = laidOut.length > 0 ? laidOut : all;
  return pool.reduce((best, el) => (areaOf(el) > areaOf(best) ? el : best), pool[0]);
}

function bboxOf(g) {
  try {
    if (typeof g.getBBox !== 'function') return null;
    const b = g.getBBox();
    if (!b || !Number.isFinite(b.width) || !Number.isFinite(b.height)) return null;
    if (b.width === 0 && b.height === 0) return null;
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  } catch (_) {
    return null;
  }
}

// data-id -> content box, for every edge in the LIVE canvas (where the
// browser can still measure the paths). Keyed by the edge's data-id so the
// same edge can be found again in the html2canvas clone.
export function measureEdgeBoxes(root) {
  const boxes = new Map();
  if (!root?.querySelectorAll) return boxes;
  for (const svg of root.querySelectorAll(EDGE_SVG_SELECTOR)) {
    if (svg.classList?.contains('react-flow__marker')) continue;
    const g = svg.querySelector('g[data-id]');
    if (!g) continue;
    const box = bboxOf(g);
    if (box) boxes.set(g.getAttribute('data-id'), box);
  }
  return boxes;
}

// Rewrites the html2canvas clone in place so the diagram survives the
// trip. Returns what it did, so a test (and a future bug report) can see
// it without a browser.
export function prepareClonedCanvas(clonedDoc, { boxes = new Map(), canvasSize = null } = {}) {
  if (!clonedDoc?.querySelectorAll) return { edgesFixed: 0, edgesSkipped: 0, chromeRemoved: 0, backgroundFixed: false };

  let chromeRemoved = 0;
  for (const selector of CHROME_SELECTORS) {
    for (const el of clonedDoc.querySelectorAll(selector)) {
      el.remove();
      chromeRemoved++;
    }
  }

  // The dot grid is an <svg> at width/height 100% with no size attributes,
  // so it has the same missing-intrinsic-size problem as an edge and
  // vanishes from the clone. Give it the canvas's own pixel size.
  let backgroundFixed = false;
  const background = clonedDoc.querySelector('.react-flow__background');
  if (background && canvasSize && canvasSize.w > 0 && canvasSize.h > 0) {
    background.setAttribute('width', String(canvasSize.w));
    background.setAttribute('height', String(canvasSize.h));
    if (background.style) {
      background.style.width = `${canvasSize.w}px`;
      background.style.height = `${canvasSize.h}px`;
    }
    backgroundFixed = true;
  }

  const markerDefs = clonedDoc.querySelector(`${MARKER_SVG_SELECTOR} defs`);
  let edgesFixed = 0;
  let edgesSkipped = 0;
  for (const svg of clonedDoc.querySelectorAll(EDGE_SVG_SELECTOR)) {
    if (svg.classList?.contains('react-flow__marker')) continue;
    const g = svg.querySelector('g[data-id]');
    const box = g ? boxes.get(g.getAttribute('data-id')) : null;
    if (!box) { edgesSkipped++; continue; }
    const x = box.x - EDGE_PADDING;
    const y = box.y - EDGE_PADDING;
    const w = box.w + EDGE_PADDING * 2;
    const h = box.h + EDGE_PADDING * 2;
    // A viewBox plus a matching on-page offset keeps every path exactly
    // where it was, while giving the serialised image a real size that
    // contains all of it. The inline width/height matter as much as the
    // attributes: the element's CSS box is what html2canvas draws the
    // serialised image into, and React Flow's own CSS sizes these to
    // 300x150 — leaving it there scales the whole edge down to fit.
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(h));
    svg.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
    if (svg.style) {
      svg.style.width = `${w}px`;
      svg.style.height = `${h}px`;
      svg.style.left = `${x}px`;
      svg.style.top = `${y}px`;
      svg.style.overflow = 'visible';
    }
    // The arrowheads are url(#…) references into a sibling <svg>; inside a
    // standalone serialised image they have to be in the same file.
    if (markerDefs && !svg.querySelector('defs')) {
      svg.insertBefore(markerDefs.cloneNode(true), svg.firstChild);
    }
    edgesFixed++;
  }
  return { edgesFixed, edgesSkipped, chromeRemoved, backgroundFixed };
}

export async function getModelImageDataUrl({ root = null, scale = 2, backgroundColor = null } = {}) {
  const host = root?.current ?? root ?? null;
  const el = resolveCanvasRoot(host || document);
  if (!el) return null;
  const boxes = measureEdgeBoxes(el);
  const rect = el.getBoundingClientRect?.();
  const canvasSize = rect && rect.width > 0 && rect.height > 0 ? { w: Math.round(rect.width), h: Math.round(rect.height) } : null;
  // A stale app (the capture code can no longer be loaded) is thrown, not
  // swallowed, so the caller can ask for a reload instead of saying the
  // diagram is unavailable.
  const html2canvas = await loadHtml2canvas();
  try {
    const canvas = await html2canvas(el, {
      backgroundColor,
      scale,
      onclone: (clonedDoc, clonedElement) => {
        rewriteUnsupportedColors(clonedDoc);
        // Focus and the hidden authoring canvas coexist. Marker definitions
        // and background sizing must belong to the canvas being captured.
        prepareClonedCanvas(clonedElement || clonedDoc, { boxes, canvasSize });
      },
    });
    return canvas.toDataURL('image/png');
  } catch (_) {
    return null;
  }
}
