import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

// Floating loop/causal-link overlay — hidden in read-only mode (Run Diagram
// view). Auto-synced causal links can pile up fast on a model with more than
// a few cross-referencing equations, so the checkbox here is the escape
// hatch: switch the whole overlay off to read the physical stock-flow
// structure clearly.
export default function LoopsPanel({ allLoops, causalLinkCount, showCausalLinks, onToggleShowCausalLinks, onHoverLoop, onSelectLoop, selectedLoopId }) {
  const { C: d } = useTheme();

  if (allLoops.length === 0 && causalLinkCount === 0) return null;

  return (
    <div
      style={{
        position: 'absolute', top: '12px', right: '12px', zIndex: 10, maxWidth: '200px',
        background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
        padding: t.space.sm, boxShadow: t.shadow.md,
      }}
    >
      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', marginBottom: allLoops.length > 0 ? t.space.xs : 0 }}>
        <input type="checkbox" checked={showCausalLinks} onChange={e => onToggleShowCausalLinks(e.target.checked)} />
        <span style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
          {`Causal links (${causalLinkCount})`}
        </span>
      </label>
      {showCausalLinks && causalLinkCount > 0 && (
        <div style={{ fontSize: '10px', color: d.textMuted, lineHeight: 1.4, marginBottom: t.space.xs }}>
          Tap a link's <span style={{ color: d.success, fontWeight: t.fontWeight.bold }}>+</span>/<span style={{ color: d.danger, fontWeight: t.fontWeight.bold }}>−</span> badge to say whether it increases or decreases the target.
        </div>
      )}
      {showCausalLinks && allLoops.length > 0 && (
        <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, margin: `${t.space.xs} 0`, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Loops</div>
      )}
      {(showCausalLinks ? allLoops : []).map(loop => (
        <div
          key={loop.id}
          onMouseEnter={() => onHoverLoop(loop.id)}
          onMouseLeave={() => onHoverLoop(null)}
          onClick={() => onSelectLoop && onSelectLoop(loop.stableId)}
          style={{
            padding: '3px 8px', borderRadius: t.radius.sm, cursor: onSelectLoop ? 'pointer' : 'default', marginBottom: '2px',
            background: loop.type === 'R' ? d.success + '22' : d.warning + '22',
            color: loop.type === 'R' ? d.success : d.warning,
            border: `1px solid ${loop.type === 'R' ? d.success : d.warning}${selectedLoopId === loop.stableId ? 'ff' : '44'}`,
            fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.xs,
          }}
        >{loop.label + (loop.type === 'R' ? ' (R)' : ' (B)')}</div>
      ))}
    </div>
  );
}
