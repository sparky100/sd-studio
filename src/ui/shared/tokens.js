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
export const dark = {
  bg:           '#0D1B2A',   // page background
  surface:      '#152236',   // panels, cards
  surfaceAlt:   '#1C2F45',   // slightly raised surface (sidebars, headers)
  border:       '#2C3E50',   // dividers
  borderLight:  '#3D5166',   // subtle borders
  text:         '#E2E8F0',   // primary text
  textMuted:    '#8AA3B5',   // secondary / placeholder text
  accent:       '#1ABC9C',   // teal — active tabs, buttons, highlights
  accentHover:  '#17A589',
  accentText:   '#0D1B2A',   // text ON accent buttons
  danger:       '#E74C3C',
  warning:      '#F39C12',
  success:      '#27AE60',
  inputBg:      '#1C2F45',
  inputBorder:  '#3D5166',
};

// ── Typography ────────────────────────────────────────────────────────────────
export const fontFamily = "'Inter', 'Segoe UI', system-ui, sans-serif";
export const fontMono   = "'JetBrains Mono', 'Fira Mono', 'Consolas', monospace";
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

// ── Light surface colours (kept for compatibility) ────────────────────────────
export const surface = {
  background: dark.bg,
  panel:      dark.surface,
  border:     dark.border,
  hover:      dark.surfaceAlt,
  selected:   '#1E3A5A',
  active:     '#1E4D6B',
};

// ── SD Studio node colours ────────────────────────────────────────────────────
export const sdStock    = { border: '#3498DB', fill: '#1A2B3C', text: '#5DADE2' };
export const sdFlow     = { border: '#1ABC9C', fill: '#152236', text: '#1ABC9C' };
export const sdAux      = { border: '#F39C12', fill: '#1C2B1A', text: '#F39C12' };
export const sdConstant = { border: '#8AA3B5', fill: '#1A2332', text: '#8AA3B5' };
export const sdTable    = { border: '#9B59B6', fill: '#1E1A2E', text: '#9B59B6' };

// ── Chart colours ─────────────────────────────────────────────────────────────
export const chartColors = [
  '#1ABC9C', '#3498DB', '#E74C3C', '#F39C12', '#9B59B6',
  '#2ECC71', '#E67E22', '#1A8CFF', '#EC407A', '#26C6DA',
];

// ── Convenience composite ─────────────────────────────────────────────────────
const tokens = {
  navy, slate, steel, silver, cloud, white,
  danger, warning, success, info, red, green, amber, blue, purple,
  dark,
  fontFamily, fontMono, fontSize, fontWeight, lineHeight,
  space, radius, shadow, surface,
  sdStock, sdFlow, sdAux, sdConstant, sdTable,
  chartColors,
};

export default tokens;
