import { useState } from 'react';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';

const storageKeyFor = key => `sd.hint.${key}`;

export function hintSeen(key) {
  try { return localStorage.getItem(storageKeyFor(key)) === '1'; } catch { return false; }
}

// Exported (not just used internally) so a richer one-time UI that doesn't
// fit this component's single-line layout — e.g. OverviewTab's new-model
// checklist (R12) — can still share the same 'sd.hint.*' dismiss bookkeeping
// instead of inventing a second storage convention.
export function markSeen(key) {
  try { localStorage.setItem(storageKeyFor(key), '1'); } catch { /* ignore — private browsing etc. */ }
}

// One-time coach-mark banner (R6/R11) — shows once ever per `storageKey`
// (localStorage, 'sd.hint.*' namespace matching ThemeContext's 'sd.themeId'
// and VisualDesigner's 'sd.explorerWidth' convention), then never again
// once dismissed. This component only owns the "have I been dismissed"
// bookkeeping — the caller still decides *when* to mount it at all (e.g.
// only on a matching tab/viewport), so a hint that's conditionally
// relevant (like R6's phone-only Draw tip) doesn't burn its one showing on
// a session where the condition never applied.
export default function DismissibleHint({ storageKey, children }) {
  const { C: d } = useTheme();
  const [dismissed, setDismissed] = useState(() => hintSeen(storageKey));
  if (dismissed) return null;

  return (
    <div
      role="note"
      style={{
        display: 'flex', alignItems: 'center', gap: t.space.sm,
        padding: `${t.space.xs} ${t.space.lg}`, background: t.alpha(d.accent, 0.12),
        borderBottom: `1px solid ${t.alpha(d.accent, 0.3)}`,
        fontSize: t.fontSize.xs, color: d.text, flexShrink: 0,
      }}
    >
      <span style={{ flex: 1, lineHeight: 1.4 }}>{children}</span>
      <button
        onClick={() => { markSeen(storageKey); setDismissed(true); }}
        title="Got it, don't show this again" aria-label="Dismiss hint"
        style={{
          flexShrink: 0, background: 'none', border: 'none', cursor: 'pointer',
          color: d.textMuted, padding: '4px', display: 'flex', borderRadius: t.radius.sm,
        }}
      >✕</button>
    </div>
  );
}
