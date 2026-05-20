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
  xs:  '4px',
  sm:  '8px',
  md:  '12px',
  lg:  '16px',
  xl:  '24px',
  xxl: '32px',
  '3xl': '48px',
};

// ── Border radius ─────────────────────────────────────────────────────────────
export const radius = { sm: '4px', md: '6px', lg: '10px', xl: '16px', full: '9999px' };

// ── Shadows ───────────────────────────────────────────────────────────────────
export const shadow = {
  sm:  '0 1px 3px rgba(0,0,0,0.12)',
  md:  '0 2px 8px rgba(0,0,0,0.15)',
  lg:  '0 4px 16px rgba(0,0,0,0.18)',
  xl:  '0 8px 32px rgba(0,0,0,0.20)',
};

// ── UI surfaces ───────────────────────────────────────────────────────────────
export const surface = {
  background: '#F5F6FA',
  panel:      '#FFFFFF',
  border:     '#DDE1E7',
  hover:      '#EEF1F6',
  selected:   '#E8F0FE',
  active:     '#D2E3FC',
};

// ── SD Studio node colours ────────────────────────────────────────────────────
export const sdStock    = { border: '#1A5276', fill: '#D6EAF8' };
export const sdFlow     = { border: '#1E8449', fill: '#D5F5E3' };
export const sdAux      = { border: '#784212', fill: '#FDEBD0' };
export const sdConstant = { border: '#555555', fill: '#F2F3F4' };
export const sdTable    = { border: '#6C3483', fill: '#F5EEF8' };

// ── Chart colours ─────────────────────────────────────────────────────────────
export const chartColors = [
  '#2980B9', '#E74C3C', '#27AE60', '#F39C12', '#8E44AD',
  '#1ABC9C', '#E67E22', '#34495E', '#16A085', '#C0392B',
];

// ── Convenience composite ─────────────────────────────────────────────────────
const tokens = {
  navy, slate, steel, silver, cloud, white,
  danger, warning, success, info, red, green, amber, blue, purple,
  fontFamily, fontMono, fontSize, fontWeight, lineHeight,
  space, radius, shadow, surface,
  sdStock, sdFlow, sdAux, sdConstant, sdTable,
  chartColors,
};

export default tokens;
