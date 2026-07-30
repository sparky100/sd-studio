import { useTheme } from '../../shared/ThemeContext.jsx';

// Small corner badge shown on a stock/flow/auxiliary/constant node when a
// reference mode targets it — same 16px circle-badge visual language as the
// ghost-variable badge (top-right) and the causal-link polarity badge on
// CausalLinkEdge.jsx. Sits top-left so it never collides with the ghost
// badge. Clicking selects the reference mode in the Inspector rather than
// opening a separate list panel — see docs/decisions/ADR-017.
export default function ReferenceModeBadge({ referenceMode, onSelect }) {
  const { C: d } = useTheme();
  if (!referenceMode) return null;

  return (
    <div
      className="nodrag nopan"
      title="Reference mode — click to view"
      onClick={e => { e.stopPropagation(); onSelect(referenceMode.id); }}
      style={{
        position: 'absolute', top: '-6px', left: '-6px', width: '16px', height: '16px',
        display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '9px', lineHeight: 1,
        background: d.surfaceAlt, border: `1px solid ${d.accent}`, borderRadius: '50%', color: d.accent,
        cursor: 'pointer',
      }}
    >📈</div>
  );
}
