// Runs before first paint (blocking <script src> in <head>, same effect as
// the inline version it replaces) to set the background colour for the
// resolved theme, avoiding a flash of the wrong theme. Kept as an external
// file — not inline — so the CSP script-src in public/_headers can omit
// 'unsafe-inline' without needing a content hash that drifts on every edit.
(function () {
  var t = localStorage.getItem('sd.themeId') || 'system';
  var resolved = t;
  if (t === 'system') {
    resolved = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark' : 'light';
  }
  document.documentElement.style.background = {
    'light': '#f0f4f8',
    'high-contrast-dark': '#000000'
  }[resolved] || '#080c10';
})();
