import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

// Small corner badge shown on a stock/flow node when it has hidden
// (off-canvas) auxiliary/constant inputs — the passive "something feeds
// this" indicator that replaces permanently drawing causal-link arrows once
// those are hidden by default (see VisualDesigner's hiddenDepsByNodeId).
// Sits bottom-right so it never collides with ReferenceModeBadge (top-left)
// or the ghost badge (top-right). Clicking focuses this node (VisualDesigner's
// existing focus mode) and narrows VariableExplorer down to just these
// inputs, rather than drawing a second permanent overlay.
//
// The visible circle stays a compact 16px (a 44px badge on every stock/flow
// node would be its own clutter), but the clickable area is a larger
// ~36px transparent wrapper around it — on a phone the visible size alone
// was too small a target to reliably hit, and reports confirmed users
// weren't sure it was tappable at all (hence also the accent-colored
// ring, matching ReferenceModeBadge's own accent border, instead of a
// neutral textMuted one that reads as a plain static count).
export default function HiddenDepsBadge({ hiddenDeps, onFocus }) {
  const { C: d } = useTheme();
  if (!hiddenDeps || hiddenDeps.length === 0) return null;

  const label = `Fed by ${hiddenDeps.length} hidden variable${hiddenDeps.length === 1 ? '' : 's'}: ${hiddenDeps.map(dep => dep.name).join(', ')}`;
  function activate(e) { e.stopPropagation(); onFocus(); }

  return (
    <div
      className="nodrag nopan"
      role="button"
      tabIndex={0}
      title={`${label} — tap to see`}
      aria-label={label}
      onClick={activate}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(e); } }}
      style={{
        position: 'absolute', bottom: '-16px', right: '-16px', width: '36px', height: '36px',
        display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
      }}
    >
      <div
        style={{
          minWidth: '16px', height: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: '9px', lineHeight: 1, padding: '0 3px',
          background: d.surfaceAlt, border: `1px solid ${d.accent}`, borderRadius: t.radius.full,
          color: d.accent,
        }}
      >{hiddenDeps.length}</div>
    </div>
  );
}
