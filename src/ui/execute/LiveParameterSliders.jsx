import { useState, useRef, useEffect } from 'react';
import { listOverridableVariables } from '../../engine/applyOverrides.js';
import { computeSliderRange } from './sliderUtils.js';
import { formatDisplayNumber } from '../shared/charts/formatValue.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { useMediaQuery } from '../shared/useMediaQuery.js';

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
  const [collapsed, setCollapsed] = useState(false);
  const debounceRef = useRef(null);

  useEffect(() => {
    if (params.length === 0 || !onRunWithOverrides) return;
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => onRunWithOverrides(overrides), 300);
    return () => clearTimeout(debounceRef.current);
  }, [overrides]);

  if (params.length === 0) return null;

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
          <div style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.text, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Live Parameter Sliders</div>
          <p style={{ fontSize: '11px', color: d.textMuted, margin: `${t.space.xs} 0 0`, lineHeight: 1.4 }}>Adjust parameters to preview — click "Save this run" to keep a result.</p>
        </div>
        <span style={{
          fontSize: '12px', fontWeight: t.fontWeight.bold, color: d.text, flexShrink: 0,
          width: '24px', height: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center',
          borderRadius: t.radius.full, background: d.accent + '14', border: `1px solid ${d.accent}33`,
        }}>{collapsed ? '▸' : '▾'}</span>
      </button>
      {!collapsed && <div style={{ marginTop: t.space.md }}>{params.map(p => {
        const isBool = (model.constants || []).find(c => c.id === p.id)?.isBoolean;
        if (isBool) {
          const boolVal = overrides[p.id] ?? p.value ?? 0;
          return (
            <div key={p.id} style={{ marginBottom: t.space.md }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, fontSize: t.fontSize.sm, color: d.text }}>
                <span style={{ minWidth: isMobile ? '60px' : '120px', fontWeight: t.fontWeight.medium }}>{p.name}</span>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                  <input
                    type="checkbox" checked={!!boolVal}
                    aria-label={p.name}
                    onChange={e => setOverrides(o => ({ ...o, [p.id]: e.target.checked ? 1 : 0 }))}
                  />
                  <span style={{ fontSize: t.fontSize.xs, color: boolVal ? d.success : d.textMuted, fontWeight: t.fontWeight.semibold }}>{boolVal ? 'ON' : 'OFF'}</span>
                </label>
              </label>
            </div>
          );
        }
        const range = computeSliderRange(p);
        const val = overrides[p.id] ?? p.value;
        const displayVal = (model.constants || []).find(c => c.id === p.id)?.displayAsPercent ? `${formatDisplayNumber(val * 100)}%` : formatDisplayNumber(Number(val));
        return (
          <div key={p.id} style={{ marginBottom: t.space.md }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, fontSize: t.fontSize.sm, color: d.text }}>
              <span style={{ minWidth: isMobile ? '60px' : '120px', fontWeight: t.fontWeight.medium }}>{p.name}</span>
              <input
                type="range" min={range.min} max={range.max} step={(range.max - range.min) / 100}
                value={val}
                aria-label={p.name}
                onChange={e => setOverrides(o => ({ ...o, [p.id]: Number(e.target.value) }))}
                style={{ flex: 1 }}
              />
              <span style={{ minWidth: '60px', textAlign: 'right', fontFamily: t.fontMono, fontSize: t.fontSize.xs }}>{displayVal}</span>
            </label>
          </div>
        );
      })}</div>}
    </div>
  );
}
