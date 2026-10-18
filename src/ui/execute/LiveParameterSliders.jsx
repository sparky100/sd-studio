import { useState, useRef, useEffect } from 'react';
import { listOverridableVariables } from '../../engine/applyOverrides.js';
import { computeSliderRange, groupSliderParams } from './sliderUtils.js';
import { isBooleanConstant } from './resultsSeries.js';
import { formatDisplayNumber } from '../shared/charts/formatValue.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { useMediaQuery } from '../shared/useMediaQuery.js';
import { IconInfo } from '../shared/Icon.jsx';

// Live parameter sliders — feeds into the main simulation pipeline via
// onRunWithOverrides (debounced), so dragging a slider re-runs the model
// with that constant overridden. Only shown when the model has overridable
// constants. The list is collapsible so a model with many constants doesn't
// dominate the Run view.
export default function LiveParameterSliders({ model, onRunWithOverrides }) {
  const { C: d } = useTheme();
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);
  const hiddenParams = new Set(model.experimentDefaults?.hiddenSliderParams || []);
  const params = listOverridableVariables(model).filter(p => p.kind === 'constant' && !hiddenParams.has(p.id));
  const [overrides, setOverrides] = useState(() => Object.fromEntries(params.map(p => [p.id, p.value])));
  const [collapsed, setCollapsed] = useState(true);
  // A display-only filter over which rows are shown — never touches
  // `overrides` (a hidden-by-filter param keeps whatever override it
  // already has), same convention as SeriesSelectList.jsx's own filter.
  const [filter, setFilter] = useState('');
  // Which single param's description is expanded inline — desktop already
  // gets the description on hover via the info icon's `title`; this is the
  // tap-reveal path for touch devices, which have no hover state at all.
  // One at a time is enough (no reason to stack several open at once).
  const [expandedId, setExpandedId] = useState(null);
  const debounceRef = useRef(null);

  useEffect(() => {
    if (params.length === 0 || !onRunWithOverrides) return;
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => onRunWithOverrides(overrides), 300);
    return () => clearTimeout(debounceRef.current);
  }, [overrides]);

  if (params.length === 0) return null;

  const filtered = filter ? params.filter(p => p.name.toLowerCase().includes(filter.toLowerCase())) : params;

  // Info icon shown next to a param's name only when it actually has a
  // `description` (LiveParameterSliders.jsx never invents one) — hovering
  // it shows the full text via the plain `title=` tooltip convention used
  // throughout this file's siblings (e.g. ConstantNode.jsx's identical
  // `description` tooltip); clicking/tapping it toggles the inline
  // expanded line below instead, since mobile has no hover to rely on.
  // Plain functions returning JSX, not nested components (`<Foo/>`) — a
  // component defined inside another component's body gets a fresh
  // identity every render, which would remount this subtree on every
  // keystroke/drag instead of just re-rendering it.
  function renderDescriptionIcon(param) {
    if (!param.description) return null;
    return (
      <span
        role="button" tabIndex={0}
        title={param.description}
        aria-label={`About ${param.name}`}
        aria-expanded={expandedId === param.id}
        onClick={e => { e.preventDefault(); e.stopPropagation(); setExpandedId(cur => (cur === param.id ? null : param.id)); }}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setExpandedId(cur => (cur === param.id ? null : param.id)); } }}
        style={{ display: 'inline-flex', color: d.textMuted, cursor: 'pointer', flexShrink: 0 }}
      >
        <IconInfo size={12} />
      </span>
    );
  }

  function renderDescriptionText(param) {
    if (expandedId !== param.id || !param.description) return null;
    return (
      <div style={{ marginTop: '4px', fontSize: t.fontSize.xs, color: d.textMuted, lineHeight: 1.4 }}>
        {param.description}
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '900px', margin: `${t.space.xl} auto 0`, borderTop: `1px solid ${d.border}`, paddingTop: t.space.lg }}>
      <button
        onClick={() => setCollapsed(c => !c)}
        aria-expanded={!collapsed}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: t.space.sm,
          background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
          padding: `${t.space.md} ${t.space.lg}`, cursor: 'pointer', textAlign: 'left',
          boxShadow: t.shadow.sm, transition: 'background 120ms ease, border-color 120ms ease',
        }}
        onMouseEnter={e => { e.currentTarget.style.background = d.surfaceHover; e.currentTarget.style.borderColor = d.accent + '44'; }}
        onMouseLeave={e => { e.currentTarget.style.background = d.surface; e.currentTarget.style.borderColor = d.border; }}
      >
        <div>
          <p style={{ fontSize: '11px', color: d.textMuted, margin: 0, lineHeight: 1.4 }}>Adjust parameters to preview — click "Save this preview" to keep a result.</p>
        </div>
        <span style={{
          fontSize: '12px', fontWeight: t.fontWeight.bold, color: d.text, flexShrink: 0,
          width: '24px', height: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center',
          borderRadius: t.radius.full, background: d.accent + '14', border: `1px solid ${d.accent}33`,
        }}>{collapsed ? '▸' : '▾'}</span>
      </button>
      {!collapsed && <div style={{ marginTop: t.space.md }}>
        {/* Filter — shown only once the list is long enough to need one,
            same threshold SeriesSelectList.jsx already uses. */}
        {params.length > 6 && (
          <input
            type="text" value={filter} placeholder="Filter parameters…" onChange={e => setFilter(e.target.value)}
            style={{
              width: '100%', maxWidth: '320px', marginBottom: t.space.md, padding: '7px 10px',
              background: d.inputBg, border: `1px solid ${d.inputBorder ?? d.border}`, borderRadius: t.radius.sm,
              fontSize: t.fontSize.sm, color: d.text, boxSizing: 'border-box',
            }}
          />
        )}
        {filtered.length === 0 && (
          <p style={{ fontSize: t.fontSize.sm, color: d.textMuted }}>No parameters match "{filter}".</p>
        )}
        {groupSliderParams(filtered, model).map((g, _, groups) => (
          <div key={g.id ?? 'none'}>
            {g.name && groups.length > 1 && (
              <p style={{ fontSize: '10px', fontWeight: t.fontWeight.semibold, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', margin: `${t.space.md} 0 ${t.space.sm}` }}>{g.name}</p>
            )}
            {g.items.map(p => {
        const isBool = isBooleanConstant(p, model);
        if (isBool) {
          const boolVal = overrides[p.id] ?? p.value ?? 0;
          return (
            <div key={p.id} style={{ marginBottom: t.space.md }}>
              {/* A plain div, not a <label> — the nested <label> below
                  already handles click-to-toggle for the checkbox itself
                  (aria-label on the input covers accessibility); wrapping
                  the whole row in a second, outer <label> would make the
                  new info icon's click ALSO toggle the checkbox, since a
                  <label> forwards a click anywhere inside it (including on
                  the icon) to its nested form control. */}
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.sm, fontSize: t.fontSize.sm, color: d.text }}>
                <span style={{ minWidth: isMobile ? '60px' : '120px', fontWeight: t.fontWeight.medium, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  {p.name}
                  {renderDescriptionIcon(p)}
                </span>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                  <input
                    type="checkbox" checked={!!boolVal}
                    aria-label={p.name}
                    onChange={e => setOverrides(o => ({ ...o, [p.id]: e.target.checked ? 1 : 0 }))}
                  />
                  <span style={{ fontSize: t.fontSize.xs, color: boolVal ? d.success : d.textMuted, fontWeight: t.fontWeight.semibold }}>{boolVal ? 'ON' : 'OFF'}</span>
                </label>
              </div>
              {renderDescriptionText(p)}
            </div>
          );
        }
        const range = computeSliderRange(p);
        const val = overrides[p.id] ?? p.value;
        const displayVal = (model.constants || []).find(c => c.id === (p.baseId || p.id))?.displayAsPercent ? `${formatDisplayNumber(val * 100)}%` : formatDisplayNumber(Number(val));
        return (
          <div key={p.id} style={{ marginBottom: t.space.md }}>
            {/* A plain div, not a <label> — see the boolean row's identical
                note above; the range input already has its own aria-label. */}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.sm, fontSize: t.fontSize.sm, color: d.text }}>
              <span style={{ minWidth: isMobile ? '60px' : '120px', fontWeight: t.fontWeight.medium, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                {p.name}
                {renderDescriptionIcon(p)}
              </span>
              <input
                type="range" min={range.min} max={range.max} step={(range.max - range.min) / 100}
                value={val}
                aria-label={p.name}
                onChange={e => setOverrides(o => ({ ...o, [p.id]: Number(e.target.value) }))}
                style={{ flex: 1, minWidth: 0 }}
              />
              <span style={{ minWidth: isMobile ? '48px' : '60px', textAlign: 'right', fontFamily: t.fontMono, fontSize: t.fontSize.xs }}>{displayVal}</span>
            </div>
            {renderDescriptionText(p)}
          </div>
        );
      })}
          </div>
        ))}</div>}
    </div>
  );
}
