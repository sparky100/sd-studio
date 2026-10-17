import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// Sub-model filter strip for Define's variable tabs — the same pattern as
// Flow's SectionFilterTabs (des-studio src/ui/editors/helpers.jsx): "All",
// one pill per sub-model in its own colour (several can be on at once),
// and "Unassigned" for items in no sub-model.
//
// selected: [] = all, [UNASSIGNED], or sub-model ids.
export const UNASSIGNED = 'unassigned';

export function toggleSubModelPill(selected, id) {
  if (id === 'all') return [];
  if (id === UNASSIGNED) return selected.includes(UNASSIGNED) ? [] : [UNASSIGNED];
  const next = new Set(selected.filter(s => s !== UNASSIGNED));
  if (next.has(id)) next.delete(id); else next.add(id);
  return [...next];
}

export function matchesSubModelFilter(item, selected) {
  if (!selected.length) return true;
  if (selected.includes(UNASSIGNED)) return !item.subModelId;
  return selected.includes(item.subModelId);
}

export default function SubModelFilterPills({ subModels, selected, onChange }) {
  const { C: d } = useTheme();
  if (!subModels?.length) return null;
  const pills = [
    { id: 'all', label: 'All', color: d.textMuted },
    ...subModels.map(sm => ({ id: sm.id, label: sm.name || 'Untitled sub-model', color: sm.color || d.accent })),
    { id: UNASSIGNED, label: 'Unassigned', color: d.textMuted },
  ];
  return (
    <div role="group" aria-label="Filter by sub-model" style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
      {pills.map(p => {
        const active = p.id === 'all' ? selected.length === 0 : selected.includes(p.id);
        return (
          <button
            key={p.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(toggleSubModelPill(selected, p.id))}
            style={{
              fontSize: '11px', fontWeight: active ? t.fontWeight.bold : t.fontWeight.normal, fontFamily: 'inherit',
              padding: '5px 12px', borderRadius: 14, cursor: 'pointer',
              border: `1px solid ${active ? p.color : `${p.color}55`}`,
              background: active ? `${p.color}22` : 'transparent',
              color: active ? p.color : d.textMuted,
              transition: 'border-color 120ms ease, background 120ms ease',
            }}
          >
            {active && p.id !== 'all' && p.id !== UNASSIGNED && (
              <span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', background: p.color, marginRight: 5, verticalAlign: 'middle' }} />
            )}
            {p.label}
          </button>
        );
      })}
    </div>
  );
}
