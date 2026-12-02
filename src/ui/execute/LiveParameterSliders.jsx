import { useState, useRef, useEffect } from 'react';
import { computeSliderRange, groupSliderParams, sliderParameters, sliderRowId } from './sliderUtils.js';
import { isBooleanConstant } from './resultsSeries.js';
import { formatDisplayNumber } from '../shared/charts/formatValue.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { useMediaQuery } from '../shared/useMediaQuery.js';
import { IconInfo } from '../shared/Icon.jsx';

// Live parameter sliders — feeds into the main simulation pipeline via
// onRunWithOverrides (debounced), so dragging a slider re-runs the model
// with that constant overridden. Only shown when the model has overridable
// constants.
//
// Collapsed/expanded is controlled by the parent when it passes
// `expanded` (ExecutePanel does, driven by the "Parameters" button in
// RunControls' top row — same line as Settings, since a full-width
// header card of its own was too much real estate). No `expanded` prop
// (standalone use/tests), it renders open.
//
// `includeIds` (optional, a Set of variable ids) restricts the sliders to
// a chosen subset. The published simulator uses it: the model owner
// decides which parameters a client may move, rather than every constant
// in the model being handed over. When it is given it REPLACES the
// model's own hidden-parameter list — an explicit published list is the
// owner's decision, not a filter on top of the model's defaults.
// `intro` (optional) replaces the default instruction line. The default
// mentions the Run tab's "Save this preview" button, which does not exist
// everywhere these sliders are used — the published simulator has no such
// button, because a visitor's run is not a saved run.
//
// `resetKey` + `resetTo` re-seed the sliders from the model plus a set of
// values. The published simulator uses it to load a published case into
// the sliders. The key is what triggers the reset, so it must change when
// the values do; the values themselves are read from a ref, because a
// fresh object every render would re-seed on every render.
export default function LiveParameterSliders({ model, onRunWithOverrides, expanded, includeIds = null, intro, resetKey = null, resetTo = null, highlightIds = null, groupOf = null, valueText = null, reveal = null }) {
  const { C: d } = useTheme();
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);
  // An explicit include-list — the published simulator — decides what is
  // shown; otherwise the model's own hidden-parameter list applies. The rule
  // lives in sliderUtils.js so ResultsParametersSection's "Go to slider" can
  // ask the same question.
  const params = sliderParameters(model, { includeIds });
  const [overrides, setOverrides] = useState(() => Object.fromEntries(params.map(p => [p.id, p.value])));
  const controlled = typeof expanded === 'boolean';
  const open = controlled ? expanded : true;

  // The latest values, for the reset below to read. Held in refs rather
  // than in the effect's dependencies: `params` is a fresh array every
  // render, and `resetTo` is usually a fresh object too, so depending on
  // either would re-seed the sliders on every render.
  const paramsRef = useRef(params);
  const resetToRef = useRef(resetTo);
  useEffect(() => { paramsRef.current = params; });
  useEffect(() => { resetToRef.current = resetTo; });

  // Re-seed the sliders: the model's own values, plus whatever the caller
  // is setting. The reset-key effect is declared AFTER the ref updates
  // above so it reads the new values, not the old ones.
  //
  // The values the sliders were SEEDED with — on mount, or by a reset —
  // are not a change the visitor made, so they do not trigger a run: the
  // caller already ran the model for them (the first run, or the run that
  // selecting a case starts). Running again here ran every model twice.
  const seededRef = useRef(overrides);
  useEffect(() => {
    if (resetKey == null) return;
    const base = Object.fromEntries(paramsRef.current.map(p => [p.id, p.value]));
    const next = { ...base, ...(resetToRef.current || {}) };
    seededRef.current = next;
    setOverrides(next);
  }, [resetKey]);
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

  // "Go to slider" from the read-only Parameters list: clear this panel's own
  // name filter (otherwise the row could be hidden), then bring it into view
  // and focus its input. The object identity is the trigger, so asking for the
  // same parameter twice still works.
  useEffect(() => {
    if (!reveal?.id) return;
    setFilter('');
    const handle = setTimeout(() => {
      const row = document.getElementById(sliderRowId(reveal.id));
      row?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      row?.querySelector('input')?.focus?.();
    }, 0);
    return () => clearTimeout(handle);
  }, [reveal]);

  useEffect(() => {
    if (params.length === 0 || !onRunWithOverrides) return;
    if (overrides === seededRef.current) return;
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => onRunWithOverrides(overrides), 300);
    return () => clearTimeout(debounceRef.current);
  }, [overrides]);

  if (params.length === 0 || !open) return null;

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
    <div style={{ width: '100%', boxSizing: 'border-box', maxWidth: '100%', margin: `${t.space.xl} auto 0`, borderTop: `1px solid ${d.border}`, paddingTop: t.space.lg }}>
      <p style={{ fontSize: '11px', color: d.textMuted, margin: `0 0 ${t.space.md}`, lineHeight: 1.4 }}>
        {intro ?? 'Adjust parameters to preview — click "Save this preview" to keep a result.'}
      </p>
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
        {(groupOf ? groupOf(filtered) : groupSliderParams(filtered, model)).map((g, _, groups) => (
          <div key={g.id ?? 'none'}>
            {g.name && groups.length > 1 && (
              <p style={{ fontSize: '10px', fontWeight: t.fontWeight.semibold, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', margin: `${t.space.md} 0 ${t.space.sm}` }}>{g.name}</p>
            )}
            {g.items.map(p => {
        const isBool = isBooleanConstant(p, model);
        if (isBool) {
          const boolVal = overrides[p.id] ?? p.value ?? 0;
          return (
            <div key={p.id} id={sliderRowId(p.id)} data-slider-id={p.id} style={{ marginBottom: t.space.md }}>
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
        const displayVal = valueText
          ? valueText(p, val)
          : ((model.constants || []).find(c => c.id === (p.baseId || p.id))?.displayAsPercent ? `${formatDisplayNumber(val * 100)}%` : formatDisplayNumber(Number(val)));
        return (
          <div key={p.id} id={sliderRowId(p.id)} data-slider-id={p.id} style={{ marginBottom: t.space.md }}>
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
            {highlightIds && highlightIds.has(p.id) && (
              // This parameter is one the selected case CHANGES. Marking
              // it is what makes the relationship between a case and the
              // parameters visible: a case is a set of parameter values,
              // and these are the ones it sets.
              <div style={{ fontSize: '10px', color: d.accent, marginTop: '1px' }}>
                set by this case
              </div>
            )}
            {renderDescriptionText(p)}
          </div>
        );
      })}
          </div>
        ))}
    </div>
  );
}
