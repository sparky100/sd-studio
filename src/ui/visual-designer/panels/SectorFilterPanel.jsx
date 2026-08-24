import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { IconTag, IconChevronsLeft } from '../../shared/Icon.jsx';

// Floating sub-model filter — hidden in read-only mode. Purely a canvas
// display aid (dims non-member nodes); zero model/engine impact. The
// `sectors` prop is the model's `subModels` registry (still named `sectors`
// here since it's the same param/component name ADR-007 established — see
// docs/decisions/ADR-024-sub-models.md, which upgrades ADR-007-sectors.md's
// original color-tag-only concept; only the user-facing text changed).
//
// `collapsed`/`onCollapsedChange` mirror LoopsPanel's toggle-button pattern —
// defaults collapsed on phones (set by the caller).
export default function SectorFilterPanel({ sectors, activeSectorId, onSelectSector, collapsed, onCollapsedChange, flattenSubModels = false, onToggleFlattenSubModels = null }) {
  const { C: d } = useTheme();

  if (sectors.length === 0) return null;

  if (collapsed) {
    return (
      <button
        onClick={() => onCollapsedChange(false)} title="Sub-models" aria-label="Show Sub-models panel"
        style={{
          flexShrink: 0,
          width: '44px', height: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
          color: d.textMuted, cursor: 'pointer', boxShadow: t.shadow.sm,
        }}
      ><IconTag size={18} /></button>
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
      <div style={{ display: 'flex', alignItems: 'center', gap: t.space.xs, marginBottom: t.space.xs }}>
        <div style={{ flex: 1, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, letterSpacing: '0.08em', textTransform: 'uppercase' }}>Sub-models</div>
        {onCollapsedChange && (
          <button
            onClick={() => onCollapsedChange(true)} title="Collapse" aria-label="Collapse"
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: '32px', minHeight: '32px', padding: 0, lineHeight: 1, flexShrink: 0 }}
          ><IconChevronsLeft size={13} /></button>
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
      {onToggleFlattenSubModels && (
        <div style={{ borderTop: `1px solid ${d.border}`, marginTop: t.space.xs, paddingTop: t.space.xs }}>
          <label
            title="Expand every sub-model and hide its colored container — members render flat on the canvas. Turning this off restores the colored boxes and each sub-model's own fold state."
            style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}
          >
            <input type="checkbox" checked={flattenSubModels} onChange={e => onToggleFlattenSubModels(e.target.checked)} />
            <span style={{ fontSize: t.fontSize.xs, color: d.text }}>Flatten sub-models</span>
          </label>
        </div>
      )}
    </div>
  );
}
