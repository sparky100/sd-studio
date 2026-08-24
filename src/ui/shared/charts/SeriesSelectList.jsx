import { useState } from 'react';
import t from '../tokens.js';
import { useTheme } from '../ThemeContext.jsx';
import { stableSeriesColor } from './seriesColor.js';

// Explicit per-item selection for "N small charts, one line each" views
// (the Per-variable grid) — a persistent checkbox list rather than a
// per-tile legend click, since a 120px tile has no room for one and hiding
// a whole tile is a different action than hiding a line within a chart.
// Modeled on HistoryPanel's selectedIds (Set) + toggle/toggleAll + filter
// pattern. `hiddenKeys` / `onChange` are shared with the Overlay chart's
// legend-click-to-hide, so a variable hidden here stays hidden there too.
export default function SeriesSelectList({ series, hiddenKeys, onChange }) {
  const { C: d, resolvedThemeId } = useTheme();
  const [filter, setFilter] = useState('');
  const chartPalette = resolvedThemeId === 'light' ? t.chartColorsLight : t.chartColors;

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
    <div style={{
      maxWidth: '900px', margin: '0 auto', marginBottom: t.space.lg,
      border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: d.surface,
      boxShadow: t.shadow.sm, overflow: 'hidden',
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: t.space.sm,
        padding: `${t.space.md} ${t.space.lg}`, borderBottom: `1px solid ${d.border}`,
        background: d.surfaceAlt,
      }}>
        <span style={{ ...t.typo.label, color: d.text }}>Series</span>
        {series.length > 6 && (
          <input
            type="text" value={filter} placeholder="Filter series…" onChange={e => setFilter(e.target.value)}
            style={{
              flex: 1, maxWidth: '220px', padding: '5px 8px', background: d.inputBg, border: `1px solid ${d.inputBorder}`,
              borderRadius: t.radius.sm, fontSize: t.fontSize.xs, color: d.text,
            }}
          />
        )}
      </div>
      <div style={{ padding: `${t.space.sm} 0` }}>
        <label style={{
          display: 'flex', alignItems: 'center', gap: t.space.sm, cursor: 'pointer',
          fontSize: t.fontSize.xs, color: d.textMuted, padding: `8px ${t.space.lg}`,
          borderBottom: `1px solid ${d.border}`, marginBottom: t.space.sm,
        }}>
          <input type="checkbox" checked={allVisible} onChange={toggleAll} />
          {allVisible ? 'Hide all series' : 'Show all series'}
        </label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', padding: `0 ${t.space.lg}` }}>
          {filtered.map(s => {
            const hidden = hiddenKeys.has(s.key);
            // UX-39: indexed against the full `series` prop (not
            // `filtered`) so typing into the search box above doesn't
            // renumber — and therefore recolor — anything still showing.
            const color = s.color ?? stableSeriesColor(s.key, series, chartPalette);
            return (
              <label
                key={s.key}
                style={{
                  display: 'flex', alignItems: 'center', gap: t.space.sm, cursor: 'pointer',
                  fontSize: t.fontSize.xs, color: hidden ? d.textMuted : d.text,
                  padding: '6px 8px', borderRadius: t.radius.sm,
                  textDecoration: hidden ? 'line-through' : 'none',
                  transition: 'background 120ms ease',
                }}
                onMouseEnter={e => { e.currentTarget.style.background = d.surfaceHover; }}
                onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
              >
                <input type="checkbox" checked={!hidden} onChange={() => toggle(s.key)} />
                <span style={{
                  width: '8px', height: '8px', borderRadius: '50%', background: color,
                  opacity: hidden ? 0.35 : 1, flexShrink: 0,
                }} />
                {s.label}
              </label>
            );
          })}
          {filtered.length === 0 && (
            <span style={{ fontSize: t.fontSize.xs, color: d.textMuted, padding: `6px ${t.space.lg}` }}>
              No variables match the filter.
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
