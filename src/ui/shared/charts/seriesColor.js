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
