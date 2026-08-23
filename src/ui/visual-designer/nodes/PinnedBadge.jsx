import { useTheme } from '../../shared/ThemeContext.jsx';
import { IconLock } from '../../shared/Icon.jsx';

// Small corner badge shown on a pinned node — same 16px circle-badge visual
// language as ReferenceModeBadge (top-left)/the ghost badge (top-right)/
// HiddenDepsBadge (bottom-right on stocks/flows); sits bottom-left, the one
// corner none of those three ever use, so it's free on every node kind.
//
// Pinning itself (pinning.js, ADR-026) had no per-node visual at all before
// this — the ONLY way to discover a node was pinned was to right-click and
// read whether the context menu said "Pin" or "Unpin". That's a real
// discoverability gap: dragging a node auto-pins it (VisualDesigner.jsx's
// onNodeDragStop, "dragging IS the pin signal"), so a node can silently end
// up pinned from an ordinary drag, with nothing on the canvas hinting that
// Re-layout will now skip it. Display-only (no click action) — Unpin stays
// a context-menu action rather than gaining a second, redundant control
// surface here.
export default function PinnedBadge({ isPinned }) {
  const { C: d } = useTheme();
  if (!isPinned) return null;

  return (
    <div
      title="Pinned — Re-layout won't move this. Right-click to unpin."
      style={{
        position: 'absolute', bottom: '-6px', left: '-6px', width: '16px', height: '16px',
        display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1,
        background: d.surfaceAlt, border: `1px solid ${d.textMuted}`, borderRadius: '50%', color: d.textMuted,
        pointerEvents: 'none',
      }}
    ><IconLock size={9} /></div>
  );
}
