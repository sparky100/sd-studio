// Single source of truth for all colours, spacing, and font values.
// NEVER hardcode a colour hex, font size, or spacing value in a component.
// If a value is not here, add it here first, then use the token.

// ── Base palette ─────────────────────────────────────────────────────────────
export const navy    = '#1A252F';
export const slate   = '#2C3E50';
export const steel   = '#34495E';
export const silver  = '#BDC3C7';
export const cloud   = '#ECF0F1';
export const white   = '#FFFFFF';
export const danger  = '#E74C3C';
export const warning = '#F39C12';
export const success = '#27AE60';
export const info    = '#3498DB';
export const red     = '#C0392B';
export const green   = '#27AE60';
export const amber   = '#E67E22';
export const blue    = '#2980B9';
export const purple  = '#8E44AD';

// ── Dark theme (matches DES Studio) ──────────────────────────────────────────
// This is also PALETTES.dark in ThemeContext.jsx — the canonical default theme,
// exported here (rather than the other way round) so canvas modules that can't
// call the useTheme() hook (module-scope constants in visual-designer/nodes/*)
// still have a static palette to read from.
export const dark = {
  bg:           '#080c10',   // page background
  surface:      '#0d1117',   // panels, cards
  surfaceAlt:   '#111820',   // slightly raised surface (sidebars, headers) — DES's "panel"
  border:       '#1e2d3d',   // dividers
  borderLight:  '#2a3f52',   // subtle borders (SD-only shade, one step lighter than border)
  text:         '#cdd9e5',   // primary text
  textMuted:    '#7a98bb',   // secondary / placeholder text — DES's "muted"
  accent:       '#06b6d4',   // cyan — active tabs, buttons, highlights
  accentHover:  '#0891b2',
  accentText:   '#080c10',   // text ON accent buttons
  danger:       '#f85149',
  warning:      '#f0883e',
  success:      '#3fb950',
  // UX-24: polarity (+/-) and loop type (R/B) are model semantics, not
  // status — a negative link or a balancing loop is not an error. These
  // borrow the CVD-safe chart palette's first two hues (chartColors[0]/[1]
  // above) rather than danger/success, so danger/warning/success stay
  // reserved for actual validation/status signalling everywhere else.
  polarityPositive: '#3987e5',
  polarityNegative: '#d95926',
  // A picked feedback loop's links and variables on the diagram. Its own
  // hue, kept clear of accent (selection) and the polarity pair.
  loopHighlight: '#e879f9',
  // UX-31/CR-41: the replay "heat" ramp on StockNode.jsx's border — how far
  // the current scrubbed value sits from the middle of this run's range —
  // used to hard-code a raw #ff4444..#44bb44 red/green ramp (unthemed, and
  // the classic protanopia/deuteranopia clash pair). Two-stop themed ramp
  // instead: calm (mid-range) is `accent`, hot (near either extreme) is
  // this token, lerped via t.lerpColor.
  heatHigh:     '#f0883e',
  inputBg:      '#111820',
  inputBorder:  '#1e2d3d',
  overlay:      'rgba(0,0,0,0.67)',
  surfaceHover: '#ffffff0a',
  chartGrid:    'rgba(255,255,255,0.06)',
};

// ── Typography ────────────────────────────────────────────────────────────────
// `fontFamily` used to be JetBrains Mono for the whole app — every prose
// surface (descriptions, evidence/assumption text, Help Assistant, dialog
// copy, panel chrome) inherited a monospace face never meant for long-form
// reading, which reads worse than a proportional face at any size and gets
// worse exactly as screens get smaller (R8). `fontMono` already existed as
// its own token and most equation/formula/code call sites already
// reference it by name rather than `fontFamily` (EquationEditor.jsx,
// TableTab.jsx's formula cells, etc.) — so this split needed no call-site
// migration, just diverging two tokens that happened to hold the same
// value. System-ui stack: renders instantly (no webfont fetch/FOUT) and
// matches the OS's own UI font on every platform.
export const fontFamilyBody = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
export const fontFamily = fontFamilyBody;
export const fontMono   = "'JetBrains Mono', 'Fira Code', monospace";
export const googleFontUrl = 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&display=swap';
export const fontSize = {
  xs:   '11px',
  sm:   '12px',
  base: '14px',
  md:   '15px',
  lg:   '16px',
  xl:   '18px',
  xxl:  '22px',
  h1:   '28px',
};
export const fontWeight = { normal: 400, medium: 500, semibold: 600, bold: 700 };
export const lineHeight = { tight: 1.2, normal: 1.5, loose: 1.8 };

// One letterspacing for every small UPPERCASE label/heading — the inspectors
// used to drift between 0.06em / 0.08em / 0.1em for the same kind of text.
export const letterSpacing = { label: '0.08em' };

// ── Spacing ───────────────────────────────────────────────────────────────────
export const space = {
  xs:    '4px',
  sm:    '8px',
  md:    '12px',
  lg:    '16px',
  xl:    '24px',
  xxl:   '32px',
  '3xl': '48px',
};

// ── Border radius ─────────────────────────────────────────────────────────────
export const radius = { sm: '4px', md: '6px', lg: '10px', xl: '16px', full: '9999px' };

// ── Shadows ───────────────────────────────────────────────────────────────────
export const shadow = {
  sm:  '0 1px 3px rgba(0,0,0,0.4)',
  md:  '0 2px 8px rgba(0,0,0,0.5)',
  lg:  '0 4px 16px rgba(0,0,0,0.6)',
  xl:  '0 8px 32px rgba(0,0,0,0.7)',
};

// ── Z-index stack (matches DES Studio) ────────────────────────────────────────
export const zIndex = { dropdown: 100, tooltip: 150, overlay: 180, modal: 200 };

// ── Responsive breakpoints (max-width, px) — mobile-first: styles below these
// widths adapt for touch/small screens. Use with useMediaQuery, e.g.
// useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`).
export const breakpoints = { mobile: 640, tablet: 1024 };

// ── Typography scale — spread onto a style object: style={{ ...t.typo.label }} ─
export const typo = {
  label:   { fontSize: '11px', fontWeight: 700, letterSpacing: '1.2px', textTransform: 'uppercase' },
  body:    { fontSize: '12px', fontWeight: 400, lineHeight: 1.5 },
  caption: { fontSize: '11px', fontWeight: 400 },
  heading: { fontSize: '14px', fontWeight: 700 },
  title:   { fontSize: '16px', fontWeight: 700 },
};

// Append a 2-digit hex opacity to a hex colour token: alpha(t.dark.accent, 0.1) → "#06b6d41a"
export const alpha = (hex, opacity) =>
  `${hex}${Math.round(opacity * 255).toString(16).padStart(2, '0')}`;

// Linearly interpolate between two hex colours. mix in [0,1].
export const lerpColor = (hexA, hexB, mix) => {
  const parse = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const [r1, g1, b1] = parse(hexA);
  const [r2, g2, b2] = parse(hexB);
  return `rgb(${Math.round(r1 + mix * (r2 - r1))}, ${Math.round(g1 + mix * (g2 - g1))}, ${Math.round(b1 + mix * (b2 - b1))})`;
};

// ── Light surface colours (kept for compatibility) ────────────────────────────
export const surface = {
  background: dark.bg,
  panel:      dark.surface,
  border:     dark.border,
  hover:      dark.surfaceAlt,
  selected:   '#1E3A5A',
  active:     '#1E4D6B',
};

// ── Loop node colours ─────────────────────────────────────────────────────────
export const sdStock    = { border: '#3498DB', fill: '#1A2B3C', text: '#5DADE2' };
export const sdFlow     = { border: '#1ABC9C', fill: '#152236', text: '#1ABC9C' };
export const sdAux      = { border: '#F39C12', fill: '#1C2B1A', text: '#F39C12' };
export const sdConstant = { border: '#8AA3B5', fill: '#1A2332', text: '#8AA3B5' };
export const sdTable    = { border: '#9B59B6', fill: '#1E1A2E', text: '#9B59B6' };

// ── Chart colours ─────────────────────────────────────────────────────────────
// Colorblind-safe categorical palette (validated via the dataviz skill's
// six-check script: lightness band, chroma floor, CVD separation ≥8 ΔE
// adjacent, normal-vision floor ≥15, contrast — see PR notes). Replaces the
// old ad-hoc set, which put a red and two greens in the same rotation — a
// classic protanopia/deuteranopia clash. Order is the CVD-safety mechanism
// (do not re-sort). `colorForId` still hashes a series' id into this array
// rather than assigning slots in legend order, so it can't guarantee two
// *simultaneously visible* series always land on non-adjacent, maximally
// separated slots the way strict sequential assignment would — for models
// with many concurrent series, the line-style differentiation in
// resultsSeries.js (solid stock / dashed flow / dotted auxiliary) is the
// secondary encoding that keeps identity legible even when two hashed
// colors land close together.
export const chartColors = [
  '#3987e5', '#d95926', '#199e70', '#c98500',
  '#d55181', '#008300', '#9085e9', '#e66767',
];
// Light-theme steps of the same eight hues (see chartColors above) — swap in
// whenever the resolved theme is 'light' so series colors keep ≥3:1 contrast
// against the light chart surface instead of the dark-tuned steps washing out.
export const chartColorsLight = [
  '#2a78d6', '#eb6834', '#1baf7a', '#eda100',
  '#e87ba4', '#008300', '#4a3aa7', '#e34948',
];

// Recharts tick/label font sizes — numeric (SVG props), not CSS px strings,
// so kept separate from fontSize above.
export const chartTick = { small: 10, base: 11 };

export const page = { editor: '1200px', prose: '900px', gutter: 'clamp(12px, 2vw, 32px)' };

// ── Convenience composite ─────────────────────────────────────────────────────
const tokens = {
  navy, slate, steel, silver, cloud, white,
  danger, warning, success, info, red, green, amber, blue, purple,
  dark,
  fontFamily, fontFamilyBody, fontMono, googleFontUrl, fontSize, fontWeight, lineHeight, letterSpacing,
  page, space, radius, shadow, zIndex, breakpoints, typo, alpha, lerpColor, surface,
  sdStock, sdFlow, sdAux, sdConstant, sdTable,
  chartColors, chartColorsLight, chartTick,
};

export default tokens;
