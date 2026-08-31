import { useState } from 'react';
import { useTheme } from './ThemeContext.jsx';
import { IconPencil } from './Icon.jsx';
import t from './tokens.js';

// Shared onBlur-commit rename field — was duplicated near-identically in
// HistoryPanel.jsx and VersionHistoryPanel.jsx, both styled
// `border: '1px solid transparent'` with the border only appearing on
// FOCUS. That reads as plain static text right up until you happen to
// click directly into it — no hover state, no icon, nothing hints it's
// editable at all (the reported "no way to rename a run in Run History"
// gap turned out to be a genuine feature with an invisible affordance,
// not a missing one). This adds a hover state (border/background lighten,
// a small pencil fades in) on top of the identical onBlur/onFocus
// behavior both call sites already had, so the field visibly reads as
// editable *before* the click, not only after.
//
// Deliberately uncontrolled (`defaultValue`, not `value`) — matches both
// pre-existing call sites: a rename from elsewhere (another tab, a
// different component instance) won't live-update an already-mounted
// field. Not a regression this introduces, just preserved as-is.
export default function InlineRenameInput({ value, onRename, ariaLabel, style }) {
  const { C: d } = useTheme();
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const active = hover || focused;
  return (
    <span
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', minWidth: 0, flex: '1 1 auto' }}
    >
      <input
        type="text" defaultValue={value} aria-label={ariaLabel ?? `Rename ${value}`}
        onFocus={() => setFocused(true)}
        onBlur={e => {
          setFocused(false);
          if (e.target.value !== value && e.target.value.trim()) onRename(e.target.value.trim());
        }}
        style={{
          flex: 1, minWidth: 0, boxSizing: 'border-box', padding: '2px 4px', margin: '-2px -4px',
          fontSize: t.fontSize.sm, color: d.text, borderRadius: t.radius.sm,
          border: `1px solid ${active ? d.border : 'transparent'}`,
          background: active ? d.surfaceHover : 'none',
          overflow: 'hidden', textOverflow: 'ellipsis',
          ...style,
        }}
      />
      {/* aria-hidden: purely a visual "this is editable" cue — the input's
          own aria-label already names the field for assistive tech, and
          this icon has no click behavior of its own (clicking it just
          focuses the input like clicking anywhere else in this field). */}
      <IconPencil size={11} aria-hidden="true" style={{ color: d.textMuted, flexShrink: 0, opacity: active ? 1 : 0, transition: 'opacity 100ms ease' }} />
    </span>
  );
}
