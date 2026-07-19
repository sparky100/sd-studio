// Single source of truth for all colours, spacing, and font values.
// AB Studio extends the base tokens from SD Studio / DES Studio.
// Never hardcode a colour hex, font size, or spacing value in a component.

// ── Base palette ────────────────────────────────────────────────────────────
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

// ── Typography ───────────────────────────────────────────────────────────────
export const fontFamily  = "'Inter', 'Segoe UI', system-ui, sans-serif";
export const fontMono    = "'JetBrains Mono', 'Fira Mono', 'Consolas', monospace";
export const fontSize = {
  xs:   '11px',
  sm:   '12px',
  base: '14px',
  md:   '15px',
  lg:   '16px',
  xl:   '18px',
  xxl:  '22px',
};
export const fontWeight = { normal: 400, medium: 500, semibold: 600, bold: 700 };

// ── Spacing ──────────────────────────────────────────────────────────────────
export const space = {
  xs:  '4px',
  sm:  '8px',
  md:  '12px',
  lg:  '16px',
  xl:  '24px',
  xxl: '32px',
};

// ── Border radius ────────────────────────────────────────────────────────────
export const radius = { sm: '4px', md: '6px', lg: '10px', full: '9999px' };

// ── Shadows ──────────────────────────────────────────────────────────────────
export const shadow = {
  sm:  '0 1px 3px rgba(0,0,0,0.12)',
  md:  '0 2px 8px rgba(0,0,0,0.15)',
  lg:  '0 4px 16px rgba(0,0,0,0.18)',
};

// ── SD Studio node colours ───────────────────────────────────────────────────
export const sdStock    = { border: '#1A5276', fill: '#D6EAF8' };
export const sdFlow     = { border: '#1E8449', fill: '#D5F5E3' };
export const sdAux      = { border: '#784212', fill: '#FDEBD0' };
export const sdConstant = { border: '#555555', fill: '#F2F3F4' };
export const sdTable    = { border: '#6C3483', fill: '#F5EEF8' };

// ── AB Studio — agent class colours (12 distinct, accessible) ────────────────
export const abAgentColors = [
  '#E74C3C', '#3498DB', '#2ECC71', '#F39C12', '#9B59B6',
  '#1ABC9C', '#E67E22', '#34495E', '#16A085', '#8E44AD',
  '#2980B9', '#27AE60',
];

// ── AB Studio — execution tier badge colours ─────────────────────────────────
export const abTier1 = '#27AE60';  // green  — browser WASM (≤5K agents)
export const abTier2 = '#F39C12';  // amber  — server 4-vCPU (≤100K agents)
export const abTier3 = '#E67E22';  // orange — server 16-vCPU (≤1M agents)
export const abTier4 = '#E74C3C';  // red    — distributed cluster (≤10M agents)

// ── AB Studio — density heatmap ramp ────────────────────────────────────────
export const abDensityLow  = '#EAF4FB';
export const abDensityHigh = '#1A5276';

// ── UI surface colours ───────────────────────────────────────────────────────
export const surface = {
  background: '#F5F6FA',
  panel:      '#FFFFFF',
  border:     '#DDE1E7',
  hover:      '#EEF1F6',
  selected:   '#E8F0FE',
};

// ── Convenience composite ────────────────────────────────────────────────────
const tokens = {
  navy, slate, steel, silver, cloud, white,
  danger, warning, success, info,
  fontFamily, fontMono, fontSize, fontWeight,
  space, radius, shadow,
  sdStock, sdFlow, sdAux, sdConstant, sdTable,
  abAgentColors, abTier1, abTier2, abTier3, abTier4,
  abDensityLow, abDensityHigh,
  surface,
};

export default tokens;
