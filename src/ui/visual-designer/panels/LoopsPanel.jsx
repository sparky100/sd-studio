import { useState } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { IconLink } from '../../shared/Icon.jsx';

// Floating loop/causal-link overlay — renders in both Design and Flow/Replay
// (readOnly) so there's always a way to see the causal-link count and
// toggle them back on, even when showCausalLinks defaults off. Auto-synced
// causal links can pile up fast on a model with more than a few
// cross-referencing equations, so the checkbox here is the escape hatch:
// switch the whole overlay off to read the physical stock-flow structure
// clearly. onSelectLoop/onHoverLoop/onHoverPattern come in as null from
// VisualDesigner in readOnly mode (they'd otherwise drive the Inspector,
// which is hidden there) — every callback here is guarded accordingly.
//
// `collapsed`/`onCollapsedChange` let this shrink to a small toggle button —
// defaults collapsed on phones (set by the caller) so it doesn't bury the
// canvas alongside SectorFilterPanel/EvidenceCoveragePanel, matching the
// collapse affordance VariableExplorer already uses.
//
// `archetypeHints` (from src/engine/archetypes.js, see ADR-018) lists
// system-archetype candidates — hedged questions to check, never a
// diagnosis. Collapsed by default (own local state, not lifted) since it's
// secondary to the loop list itself.
export default function LoopsPanel({ allLoops, causalLinkCount, showCausalLinks, onToggleShowCausalLinks, onHoverLoop, onSelectLoop, selectedLoopId, collapsed, onCollapsedChange, archetypeHints = [], onHoverPattern, nameOf }) {
  const { C: d } = useTheme();
  const [patternsOpen, setPatternsOpen] = useState(false);

  if (allLoops.length === 0 && causalLinkCount === 0) return null;

  if (collapsed) {
    return (
      <button
        onClick={() => onCollapsedChange(false)} title={`Causal links (${causalLinkCount})`}
        style={{
          flexShrink: 0,
          width: '44px', height: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
          color: d.textMuted, cursor: 'pointer', boxShadow: t.shadow.sm,
        }}
      ><IconLink size={18} /></button>
    );
  }

  return (
    <div
      style={{
        flexShrink: 0, maxWidth: 'min(200px, 82vw)',
        background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
        padding: t.space.sm, boxShadow: t.shadow.md,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: t.space.xs }}>
        <label style={{ display: 'flex', flex: 1, alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
          <input type="checkbox" checked={showCausalLinks} onChange={e => onToggleShowCausalLinks(e.target.checked)} />
          <span style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            {`Causal links (${causalLinkCount})`}
          </span>
        </label>
        {onCollapsedChange && (
          <button
            onClick={() => onCollapsedChange(true)} title="Collapse"
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '13px', minWidth: '32px', minHeight: '32px', padding: 0, lineHeight: 1, flexShrink: 0 }}
          >✕</button>
        )}
      </div>
      {showCausalLinks && causalLinkCount > 0 && (
        <div style={{ fontSize: '10px', color: d.textMuted, lineHeight: 1.4, marginBottom: t.space.xs }}>
          Tap a link's <span style={{ color: d.success, fontWeight: t.fontWeight.bold }}>+</span>/<span style={{ color: d.danger, fontWeight: t.fontWeight.bold }}>−</span> badge to say whether it increases or decreases the target.
        </div>
      )}
      {showCausalLinks && allLoops.length > 0 && (
        <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, margin: `${t.space.xs} 0`, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Loops</div>
      )}
      <div style={{ maxHeight: '30vh', overflowY: 'auto' }}>
        {(showCausalLinks ? allLoops : []).map(loop => {
          const path = nameOf
            ? loop.nodeIds.map(nameOf).join(' → ')
            : loop.nodeIds.join(' → ');
          const label = `${loop.type === 'R' ? 'R' : 'B'}: ${path}`;
          return (
            <div
              key={loop.id}
              title={label}
              onMouseEnter={() => onHoverLoop && onHoverLoop(loop.id)}
              onMouseLeave={() => onHoverLoop && onHoverLoop(null)}
              onClick={() => onSelectLoop && onSelectLoop(loop.stableId)}
              style={{
                padding: '3px 8px', borderRadius: t.radius.sm, cursor: onSelectLoop ? 'pointer' : 'default', marginBottom: '2px',
                background: loop.type === 'R' ? d.success + '22' : d.warning + '22',
                color: loop.type === 'R' ? d.success : d.warning,
                border: `1px solid ${loop.type === 'R' ? d.success : d.warning}${selectedLoopId === loop.stableId ? 'ff' : '44'}`,
                fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.xs,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}
            >{label}</div>
          );
        })}
      </div>

      {showCausalLinks && archetypeHints.length > 0 && (
        <div style={{ marginTop: t.space.xs, paddingTop: t.space.xs, borderTop: `1px solid ${d.border}` }}>
          <div
            onClick={() => setPatternsOpen(o => !o)}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer',
              fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted,
              letterSpacing: '0.08em', textTransform: 'uppercase',
            }}
          >
            <span>{`Patterns (${archetypeHints.length})`}</span>
            <span style={{ fontSize: '10px' }}>{patternsOpen ? '▾' : '▸'}</span>
          </div>
          {patternsOpen && (
            <div style={{ maxHeight: '30vh', overflowY: 'auto', marginTop: t.space.xs }}>
              <div style={{ fontSize: '10px', color: d.textMuted, lineHeight: 1.4, marginBottom: '4px' }}>
                Loop shapes that match known system archetypes — questions to check, not diagnoses.
              </div>
              {archetypeHints.map((h, i) => (
                <div
                  key={i}
                  onMouseEnter={() => onHoverPattern && onHoverPattern(h.loopIds)}
                  onMouseLeave={() => onHoverPattern && onHoverPattern(null)}
                  style={{
                    padding: '4px 6px', borderRadius: t.radius.sm, marginBottom: '3px',
                    background: d.accent + '14', border: `1px solid ${d.accent}33`,
                    fontSize: '10px', color: d.text, lineHeight: 1.4,
                  }}
                >
                  <div style={{ fontWeight: t.fontWeight.semibold, color: d.accent, marginBottom: '2px' }}>{h.archetypeName}</div>
                  {h.hint}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
