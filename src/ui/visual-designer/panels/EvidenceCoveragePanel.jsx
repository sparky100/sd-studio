import { useState } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'evidenced', label: 'Evidenced' },
  { key: 'assumed', label: 'Assumed' },
  { key: 'unbacked', label: 'Unbacked' },
];

function backingOf(link) {
  if ((link.evidenceIds || []).length > 0) return 'evidenced';
  if ((link.assumptionIds || []).length > 0) return 'assumed';
  return 'unbacked';
}

// Floating model-level "how much of this model rests on data versus belief"
// summary — modeled directly on LoopsPanel.jsx's floating-overlay pattern
// (including its hover-to-highlight mechanism), scoped to causal-link
// evidence/assumption backing rather than loop membership. Hidden in
// read-only mode, same as LoopsPanel/SectorFilterPanel.
//
// `collapsed`/`onCollapsedChange` mirror LoopsPanel's toggle-button pattern —
// defaults collapsed on phones (set by the caller).
export default function EvidenceCoveragePanel({ causalLinks, model, hoveredLinkId, onHoverLink, offsetTop, collapsed, onCollapsedChange }) {
  const { C: d } = useTheme();
  const [filter, setFilter] = useState('all');

  if (!causalLinks || causalLinks.length === 0) return null;

  const allVars = [...(model?.stocks || []), ...(model?.flows || []), ...(model?.auxiliaries || []), ...(model?.constants || [])];
  const nameOf = id => allVars.find(v => v.id === id)?.name || id;

  const byBacking = { evidenced: [], assumed: [], unbacked: [] };
  for (const link of causalLinks) byBacking[backingOf(link)].push(link);

  const total = causalLinks.length;
  const pct = n => Math.round((n / total) * 100);
  const colorFor = { evidenced: d.success, assumed: d.accent, unbacked: d.danger };

  const shown = filter === 'all' ? causalLinks : byBacking[filter];

  if (collapsed) {
    return (
      <button
        onClick={() => onCollapsedChange(false)} title="Evidence coverage"
        style={{
          position: 'absolute', top: offsetTop, right: '12px', zIndex: 10,
          width: '44px', height: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
          color: d.textMuted, fontSize: '17px', cursor: 'pointer', boxShadow: t.shadow.sm,
        }}
      >📊</button>
    );
  }

  return (
    <div
      style={{
        position: 'absolute', top: offsetTop, right: '12px', zIndex: 10, maxWidth: 'min(220px, 82vw)',
        background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
        padding: t.space.sm, boxShadow: t.shadow.md,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: t.space.xs, marginBottom: t.space.xs }}>
        <div style={{ flex: 1, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
          Evidence coverage
        </div>
        {onCollapsedChange && (
          <button
            onClick={() => onCollapsedChange(true)} title="Collapse"
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '13px', minWidth: '32px', minHeight: '32px', padding: 0, lineHeight: 1, flexShrink: 0 }}
          >✕</button>
        )}
      </div>

      {/* Stacked coverage bar — evidenced / assumed / unbacked, left to right */}
      <div style={{ display: 'flex', height: '6px', borderRadius: t.radius.full, overflow: 'hidden', marginBottom: t.space.xs }}>
        {['evidenced', 'assumed', 'unbacked'].map(key => byBacking[key].length > 0 && (
          <div key={key} style={{ width: `${pct(byBacking[key].length)}%`, background: colorFor[key] }} />
        ))}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: t.space.xs }}>
        {FILTERS.map(f => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            style={{
              padding: '2px 7px', borderRadius: t.radius.sm, cursor: 'pointer',
              border: `1px solid ${filter === f.key ? d.accent : d.border}`,
              background: filter === f.key ? d.accent + '18' : 'transparent',
              color: filter === f.key ? d.accent : d.textMuted,
              fontSize: '10px', fontWeight: t.fontWeight.medium,
            }}
          >
            {f.label}{f.key !== 'all' ? ` (${byBacking[f.key].length})` : ` (${total})`}
          </button>
        ))}
      </div>

      <div style={{ maxHeight: '140px', overflowY: 'auto' }}>
        {shown.map(link => (
          <div
            key={link.id}
            onMouseEnter={() => onHoverLink(link.id)}
            onMouseLeave={() => onHoverLink(null)}
            style={{
              padding: '3px 8px', borderRadius: t.radius.sm, cursor: 'default', marginBottom: '2px',
              background: link.id === hoveredLinkId ? colorFor[backingOf(link)] + '22' : 'transparent',
              border: `1px solid ${colorFor[backingOf(link)]}44`,
              color: d.text, fontSize: '10px',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}
          >{nameOf(link.fromId)} → {nameOf(link.toId)}</div>
        ))}
      </div>
    </div>
  );
}
