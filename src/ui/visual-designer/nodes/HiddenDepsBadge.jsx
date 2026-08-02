import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

// Small corner badge shown on a stock/flow node when it has hidden
// (off-canvas) auxiliary/constant inputs — the passive "something feeds
// this" indicator that replaces permanently drawing causal-link arrows once
// those are hidden by default (see VisualDesigner's hiddenDepsByNodeId).
// Same 16px circle-badge visual language as ReferenceModeBadge (top-left)
// and the ghost badge (top-right); sits bottom-right so it never collides
// with either. Clicking focuses this node (VisualDesigner's existing focus
// mode) and narrows VariableExplorer down to just these inputs, rather than
// drawing a second permanent overlay.
export default function HiddenDepsBadge({ hiddenDeps, onFocus }) {
  const { C: d } = useTheme();
  if (!hiddenDeps || hiddenDeps.length === 0) return null;

  return (
    <div
      className="nodrag nopan"
      title={`Fed by ${hiddenDeps.length} hidden variable${hiddenDeps.length === 1 ? '' : 's'}: ${hiddenDeps.map(dep => dep.name).join(', ')} — tap to see`}
      onClick={e => { e.stopPropagation(); onFocus(); }}
      style={{
        position: 'absolute', bottom: '-6px', right: '-6px', minWidth: '16px', height: '16px',
        display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '9px', lineHeight: 1,
        padding: '0 3px', background: d.surfaceAlt, border: `1px solid ${d.textMuted}`, borderRadius: t.radius.full,
        color: d.textMuted, cursor: 'pointer',
      }}
    >{hiddenDeps.length}</div>
  );
}
