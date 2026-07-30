import { useState } from 'react';
import t from '../tokens.js';
import { useTheme } from '../ThemeContext.jsx';
import { colorForId } from './seriesColor.js';

// Explicit per-item selection for "N small charts, one line each" views
// (the Per-variable grid) — a persistent checkbox list rather than a
// per-tile legend click, since a 120px tile has no room for one and hiding
// a whole tile is a different action than hiding a line within a chart.
// Modeled on HistoryPanel's selectedIds (Set) + toggle/toggleAll + filter
// pattern. `hiddenKeys` / `onChange` are shared with the Overlay chart's
// legend-click-to-hide, so a variable hidden here stays hidden there too.
export default function SeriesSelectList({ series, hiddenKeys, onChange }) {
  const { C: d } = useTheme();
  const [filter, setFilter] = useState('');

  const filtered = filter
    ? series.filter(s => s.label.toLowerCase().includes(filter.toLowerCase()))
    : series;
  const allVisible = filtered.length > 0 && filtered.every(s => !hiddenKeys.has(s.key));

  function toggle(key) {
    const next = new Set(hiddenKeys);
    if (next.has(key)) next.delete(key); else next.add(key);
    onChange(next);
  }

  function toggleAll() {
    const next = new Set(hiddenKeys);
    for (const s of filtered) { if (allVisible) next.add(s.key); else next.delete(s.key); }
    onChange(next);
  }

  return (
    <div style={{ border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: t.space.md, marginBottom: t.space.lg }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: t.space.sm, gap: t.space.sm }}>
        <span style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.text }}>Series</span>
        {series.length > 6 && (
          <input
            type="text" value={filter} placeholder="Filter…" onChange={e => setFilter(e.target.value)}
            style={{ flex: 1, maxWidth: '220px', padding: '5px 8px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm, fontSize: t.fontSize.xs, color: d.text, outline: 'none' }}
          />
        )}
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.textMuted, padding: '4px 0', borderBottom: `1px solid ${d.border}`, marginBottom: '6px' }}>
        <input type="checkbox" checked={allVisible} onChange={toggleAll} />
        {allVisible ? 'Hide all' : 'Show all'}
      </label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: t.space.sm }}>
        {filtered.map(s => {
          const hidden = hiddenKeys.has(s.key);
          return (
            <label
              key={s.key}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: t.fontSize.xs, color: hidden ? d.textMuted : d.text, padding: '3px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.full }}
            >
              <input type="checkbox" checked={!hidden} onChange={() => toggle(s.key)} />
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: s.color ?? colorForId(s.colorKey ?? s.key), opacity: hidden ? 0.35 : 1, flexShrink: 0 }} />
              {s.label}
            </label>
          );
        })}
        {filtered.length === 0 && <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>No variables match the filter.</span>}
      </div>
    </div>
  );
}
