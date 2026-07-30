import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

// Floating sector filter — hidden in read-only mode. Purely a canvas
// display aid (dims non-member nodes); zero model/engine impact.
// See docs/decisions/ADR-007-sectors.md.
//
// `collapsed`/`onCollapsedChange` mirror LoopsPanel's toggle-button pattern —
// defaults collapsed on phones (set by the caller).
export default function SectorFilterPanel({ sectors, activeSectorId, onSelectSector, offsetTop, collapsed, onCollapsedChange }) {
  const { C: d } = useTheme();

  if (sectors.length === 0) return null;

  if (collapsed) {
    return (
      <button
        onClick={() => onCollapsedChange(false)} title="Sectors"
        style={{
          position: 'absolute', top: offsetTop, right: '12px', zIndex: 10,
          width: '44px', height: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
          color: d.textMuted, fontSize: '17px', cursor: 'pointer', boxShadow: t.shadow.sm,
        }}
      >🏷️</button>
    );
  }

  return (
    <div
      style={{
        position: 'absolute', top: offsetTop, right: '12px', zIndex: 10, maxWidth: 'min(200px, 82vw)',
        background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
        padding: t.space.sm, boxShadow: t.shadow.md,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: t.space.xs, marginBottom: t.space.xs }}>
        <div style={{ flex: 1, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Sectors</div>
        {onCollapsedChange && (
          <button
            onClick={() => onCollapsedChange(true)} title="Collapse"
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '13px', minWidth: '32px', minHeight: '32px', padding: 0, lineHeight: 1, flexShrink: 0 }}
          >✕</button>
        )}
      </div>
      {sectors.map(sec => (
        <div
          key={sec.id}
          onClick={() => onSelectSector(activeSectorId === sec.id ? null : sec.id)}
          style={{
            display: 'flex', alignItems: 'center', gap: '6px',
            padding: '3px 8px', borderRadius: t.radius.sm, cursor: 'pointer', marginBottom: '2px',
            background: activeSectorId === sec.id ? sec.color + '33' : 'transparent',
            border: `1px solid ${activeSectorId === sec.id ? sec.color : 'transparent'}`,
            fontSize: t.fontSize.xs, color: d.text,
          }}
        >
          <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: sec.color, flexShrink: 0 }} />
          {sec.name}
        </div>
      ))}
      {activeSectorId && (
        <button
          onClick={() => onSelectSector(null)}
          style={{ marginTop: '4px', width: '100%', padding: '3px 6px', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, color: d.textMuted, fontSize: t.fontSize.xs, cursor: 'pointer' }}
        >Clear filter</button>
      )}
    </div>
  );
}
