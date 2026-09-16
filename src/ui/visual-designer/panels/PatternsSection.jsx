import { useState } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

// System-archetype candidates (src/engine/archetypes.js, ADR-018) — hedged
// questions to check, never a diagnosis. Content unchanged from the old
// LoopsPanel.jsx; extracted into its own file purely so ModelTab.jsx and
// the readOnly LoopsPanel.jsx can share one implementation (Step 4,
// design-panel-consolidation sprint) instead of each inlining the same
// markup. Collapsed by default, same as before.
export default function PatternsSection({ archetypeHints, onHoverPattern }) {
  const { C: d } = useTheme();
  const [open, setOpen] = useState(false);

  if (archetypeHints.length === 0) return null;

  return (
    <div>
      <div
        onClick={() => setOpen(o => !o)}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(o => !o); } }}
        role="button" tabIndex={0} aria-expanded={open}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer',
          fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted,
          letterSpacing: '0.08em', textTransform: 'uppercase',
        }}
      >
        <span>{`Patterns (${archetypeHints.length})`}</span>
        <span style={{ fontSize: '10px' }}>{open ? '▾' : '▸'}</span>
      </div>
      {open && (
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
  );
}
