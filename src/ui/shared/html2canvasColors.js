// html2canvas 1.4.1 only understands hex, rgb(), rgba(), hsl() and hsla()
// colours. Anything newer -- color(), oklch(), oklab(), lab(), lch() --
// throws "Attempting to parse an unsupported color function", which
// aborts the whole capture.
//
// The app never writes those functions directly, but the browser can
// produce one: Chrome reports the computed value of a `color-mix(in srgb,
// …)` as `color(srgb r g b)`, and html2canvas reads computed styles. The
// sub-model overview titles (SubModelNode.jsx) use color-mix, so any
// model with a sub-model made the diagram download fail.
//
// Pass `rewriteUnsupportedColors` as html2canvas's `onclone`: it walks the
// cloned document and rewrites every such value to rgba() on the clone's
// inline style, before html2canvas reads it. The live page is not touched.

const UNSUPPORTED_FN = /\b(?:color|oklch|oklab|lab|lch)\([^()]*\)/g;
const HAS_UNSUPPORTED_FN = /\b(?:color|oklch|oklab|lab|lch)\(/;

const COLOR_PROPS = [
  'color', 'background-color', 'background-image',
  'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
  'outline-color', 'text-decoration-color', 'box-shadow', 'text-shadow',
  'fill', 'stroke', 'stop-color', 'flood-color', 'lighting-color',
];

function clamp255(n) {
  return Math.max(0, Math.min(255, Math.round(n * 255)));
}

function rgba(r, g, b, a) {
  return a >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${a})`;
}

// `color(srgb 0.69 0.8 0.97)` / `color(srgb 0.69 0.8 0.97 / 0.5)` -> rgb()/rgba().
// Returns null for anything that isn't srgb.
export function srgbColorToRgba(value) {
  const m = /^color\(\s*srgb\s+([-\d.e]+)\s+([-\d.e]+)\s+([-\d.e]+)(?:\s*\/\s*([-\d.e]+%?))?\s*\)$/i.exec(value.trim());
  if (!m) return null;
  let a = 1;
  if (m[4] != null) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  if ([m[1], m[2], m[3]].some(v => Number.isNaN(parseFloat(v))) || Number.isNaN(a)) return null;
  return rgba(clamp255(parseFloat(m[1])), clamp255(parseFloat(m[2])), clamp255(parseFloat(m[3])), Math.max(0, Math.min(1, a)));
}

// Any other colour syntax the browser understands: paint it onto a 1x1
// canvas and read the pixel back.
let probe = null;
function canvasColorToRgba(value, doc) {
  try {
    if (!probe) {
      const c = doc.createElement('canvas');
      c.width = 1; c.height = 1;
      probe = c.getContext('2d', { willReadFrequently: true });
    }
    if (!probe) return null;
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = '#000';
    probe.fillStyle = value;
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
    return rgba(r, g, b, Math.round((a / 255) * 1000) / 1000);
  } catch (_) {
    return null;
  }
}

export function toSupportedColor(value, doc = document) {
  return srgbColorToRgba(value) || canvasColorToRgba(value, doc) || 'rgba(0, 0, 0, 0)';
}

export function replaceUnsupportedColors(value, doc = document) {
  return value.replace(UNSUPPORTED_FN, fn => toSupportedColor(fn, doc));
}

export function rewriteUnsupportedColors(clonedDoc) {
  const win = clonedDoc.defaultView;
  if (!win) return;
  for (const el of clonedDoc.querySelectorAll('*')) {
    const cs = win.getComputedStyle(el);
    for (const prop of COLOR_PROPS) {
      const v = cs.getPropertyValue(prop);
      if (v && HAS_UNSUPPORTED_FN.test(v)) {
        el.style.setProperty(prop, replaceUnsupportedColors(v, clonedDoc), 'important');
      }
    }
  }
}
