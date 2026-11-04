// ui/shared/ThemeContext.jsx — Theme provider, palettes, and useTheme hook
import React, { createContext, useContext, useEffect, useState } from 'react';
import { dark, fontFamily } from './tokens.js';

// SD-specific node/domain colours per palette. The dark set matches tokens.js's
// existing sdStock/sdFlow/sdAux/sdConstant/sdTable exactly (kept theme-invariant
// there since the canvas is out of scope for this pass); light/high-contrast
// variants are provided here so any future theme-aware canvas work has them ready.
const sdNodeColors = {
  dark: {
    sdStock:    { border: '#3498DB', fill: '#1A2B3C', text: '#5DADE2' },
    sdFlow:     { border: '#06b6d4', fill: '#0d1117', text: '#06b6d4' },
    sdAux:      { border: '#f0883e', fill: '#1C2B1A', text: '#f0883e' },
    sdConstant: { border: '#7a98bb', fill: '#1A2332', text: '#7a98bb' },
    sdTable:    { border: '#9B59B6', fill: '#1E1A2E', text: '#9B59B6' },
  },
  light: {
    sdStock:    { border: '#2563a8', fill: '#dbeafe', text: '#1d4ed8' },
    sdFlow:     { border: '#0891b2', fill: '#cffafe', text: '#0e7490' },
    sdAux:      { border: '#c2650f', fill: '#ffedd5', text: '#9a4a0a' },
    sdConstant: { border: '#4a6280', fill: '#e2e8f0', text: '#334155' },
    sdTable:    { border: '#7c3aed', fill: '#ede9fe', text: '#6d28d9' },
  },
  highContrastDark: {
    sdStock:    { border: '#5dadeb', fill: '#0a1826', text: '#8fc4f0' },
    sdFlow:     { border: '#00d4f5', fill: '#001a1f', text: '#00d4f5' },
    sdAux:      { border: '#f0a050', fill: '#1f1206', text: '#f0a050' },
    sdConstant: { border: '#a8c0d8', fill: '#10151b', text: '#a8c0d8' },
    sdTable:    { border: '#c4b5fd', fill: '#150f24', text: '#c4b5fd' },
  },
};

export const PALETTES = {
  dark,
  light: {
    bg:           '#f0f4f8',
    surface:      '#ffffff',
    surfaceAlt:   '#e8edf2',
    border:       '#c5d0dc',
    borderLight:  '#d5dee7',
    text:         '#0f1923',
    textMuted:    '#4a6280',
    accent:       '#0891b2',
    accentHover:  '#0e7490',
    accentText:   '#ffffff',
    danger:       '#dc2626',
    warning:      '#d97706',
    success:      '#16a34a',
    // UX-24/UX-31 — see the matching comment on tokens.js's `dark` export.
    polarityPositive: '#2a78d6',
    polarityNegative: '#eb6834',
    loopHighlight: '#c026d3',
    heatHigh:     '#d97706',
    inputBg:      '#ffffff',
    inputBorder:  '#c5d0dc',
    overlay:      'rgba(0,0,0,0.5)',
    surfaceHover: '#0000000a',
    chartGrid:    'rgba(0,0,0,0.08)',
    ...sdNodeColors.light,
  },
  highContrastDark: {
    bg:           '#000000',
    surface:      '#0a0a0a',
    surfaceAlt:   '#111111',
    border:       '#3a5a7a',
    borderLight:  '#4a6f92',
    text:         '#f0f6fc',
    textMuted:    '#a8c0d8',
    accent:       '#00d4f5',
    accentHover:  '#00a8c4',
    accentText:   '#000000',
    danger:       '#ff6b6b',
    warning:      '#f0a050',
    success:      '#56d364',
    // UX-24/UX-31 — see the matching comment on tokens.js's `dark` export.
    // Brightened versions of the dark-theme pair (same convention this
    // theme's other tokens already follow — e.g. accent '#00d4f5' vs
    // dark's '#06b6d4') so they hold contrast against the pure-black bg.
    polarityPositive: '#5dadeb',
    polarityNegative: '#ffa64d',
    loopHighlight: '#ff80ff',
    heatHigh:     '#f0a050',
    inputBg:      '#0a0a0a',
    inputBorder:  '#3a5a7a',
    overlay:      'rgba(0,0,0,0.75)',
    surfaceHover: '#ffffff14',
    chartGrid:    'rgba(255,255,255,0.10)',
    ...sdNodeColors.highContrastDark,
  },
};
// The dark palette's own sd* colors already live in tokens.js's dark-adjacent
// exports (sdStock etc.) — merge them in here too so `C.sdStock` works the same
// way in every theme.
PALETTES.dark = { ...PALETTES.dark, ...sdNodeColors.dark };

export const THEME_OPTIONS = [
  { id: 'system',             label: 'System default' },
  { id: 'dark',               label: 'Dark' },
  { id: 'light',              label: 'Light' },
  { id: 'high-contrast-dark', label: 'High Contrast Dark' },
];

function resolveThemeId(themeId) {
  if (themeId !== 'system') return themeId;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function paletteForId(resolvedId) {
  if (resolvedId === 'light') return PALETTES.light;
  if (resolvedId === 'high-contrast-dark') return PALETTES.highContrastDark;
  return PALETTES.dark;
}

const ThemeContext = createContext({
  C:        PALETTES.dark,
  FONT:     fontFamily,
  themeId:  'dark',
  resolvedThemeId: 'dark',
  setTheme: () => {},
});

export function ThemeProvider({ themeId, onThemeChange, children }) {
  const [resolvedId, setResolvedId] = useState(() => resolveThemeId(themeId));

  // Re-resolve whenever themeId prop changes
  useEffect(() => {
    setResolvedId(resolveThemeId(themeId));
  }, [themeId]);

  // Listen for OS preference changes when in "system" mode
  useEffect(() => {
    if (themeId !== 'system') return;
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e) => setResolvedId(e.matches ? 'dark' : 'light');
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }, [themeId]);

  // Sync body background and localStorage whenever resolved palette changes
  useEffect(() => {
    const C = paletteForId(resolvedId);
    document.body.style.background = C.bg;
    try { localStorage.setItem('sd.themeId', themeId); } catch (_) { /* ignore */ }
  }, [resolvedId, themeId]);

  const value = {
    C:        paletteForId(resolvedId),
    FONT:     fontFamily,
    themeId,
    // The resolved theme ('dark' | 'light' | 'high-contrast-dark') — unlike
    // `themeId` above, this is never 'system', so consumers that need to
    // branch on light-vs-dark (e.g. picking a chart color palette tuned for
    // the actual surface) don't have to re-derive resolveThemeId themselves.
    resolvedThemeId: resolvedId,
    setTheme: onThemeChange,
  };

  return React.createElement(ThemeContext.Provider, { value }, children);
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  // Safe fallback — components rendered outside a provider (e.g. unit tests) get dark palette
  if (!ctx) return { C: PALETTES.dark, FONT: fontFamily, themeId: 'dark', resolvedThemeId: 'dark', setTheme: () => {} };
  return ctx;
}
