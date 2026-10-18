import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { NODE_LABELS } from '../../shared/nodeLabels.js';
import { listOverridableVariables } from '../../engine/applyOverrides.js';
import { IconAlertTriangle } from '../shared/Icon.jsx';
import { groupBySubModel, groupSliderParams } from './sliderUtils.js';

// Inline stop-time/dt/integration-method/warmup/seed/stochastic-terms/output-
// variables settings block, shown/hidden by ExecutePanel's "Settings"
// toggle. Edits go straight back to the model via onChange (experimentDefaults).
export default function RunSettingsPanel({ model, isMobile, onChange }) {
  const { C: d } = useTheme();
  const ed = model.experimentDefaults || {};
  function update(patch) { onChange({ ...model, experimentDefaults: { ...ed, ...patch } }); }
  const allOutputVars = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || [])];
  const outputVars = ed.outputVariables || [];
  const outputGroups = groupBySubModel(allOutputVars, model, v => v.subModelId);
  function setOutputGroupShown(group, shown) {
    const ids = new Set(group.items.map(v => v.id));
    const rest = outputVars.filter(id => !ids.has(id));
    update({ outputVariables: shown ? [...rest, ...ids] : rest });
  }
  // Same constant list LiveParameterSliders.jsx shows — kept in sync so this
  // checklist always matches what the sliders panel can possibly display.
  const sliderParams = listOverridableVariables(model).filter(p => p.kind === 'constant');
  const hiddenSliderParams = ed.hiddenSliderParams || [];
  const sliderGroups = groupSliderParams(sliderParams, model);
  function setGroupShown(group, shown) {
    const ids = new Set(group.items.map(p => p.id));
    const rest = hiddenSliderParams.filter(id => !ids.has(id));
    update({ hiddenSliderParams: shown ? rest : [...rest, ...ids] });
  }
  const linkButton = { background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: '10px', color: d.accent };

  return (
    <div style={{ maxWidth: '900px', margin: '0 auto 16px', padding: t.space.md, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md }}>
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: t.space.md }}>
        <label style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
          Start time
          <input type="number" value={ed.startTime ?? 0} onChange={e => update({ startTime: Number(e.target.value) })} style={{ display: 'block', width: '100%', marginTop: '2px', padding: '5px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm }} />
        </label>
        <label style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
          Stop time
          <input type="number" min={1} value={ed.stopTime ?? ''} onChange={e => update({ stopTime: Number(e.target.value) })} style={{ display: 'block', width: '100%', marginTop: '2px', padding: '5px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm }} />
        </label>
        <label style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
          DT
          <input type="number" step="0.001" min="0.001" value={ed.dt ?? ''} onChange={e => update({ dt: Number(e.target.value) })} style={{ display: 'block', width: '100%', marginTop: '2px', padding: '5px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm }} />
        </label>
        <label style={{ fontSize: t.fontSize.xs, color: d.textMuted }} title="How often results are recorded — a whole multiple of DT. Blank records every DT step.">
          Save interval (blank = every DT)
          <input type="number" step="0.001" min="0" value={ed.savePer ?? ''} onChange={e => update({ savePer: e.target.value === '' ? undefined : Number(e.target.value) })} style={{ display: 'block', width: '100%', marginTop: '2px', padding: '5px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm }} />
        </label>
        <label style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
          Method
          <select value={ed.integrationMethod || 'rk4'} onChange={e => update({ integrationMethod: e.target.value })} style={{ display: 'block', width: '100%', marginTop: '2px', padding: '5px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm }}>
            <option value="rk4">RK4</option>
            <option value="euler">Euler</option>
          </select>
        </label>
        <label style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
          Time unit
          <select value={ed.timeUnit || 'unitless'} onChange={e => update({ timeUnit: e.target.value })} style={{ display: 'block', width: '100%', marginTop: '2px', padding: '5px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm }}>
            <option value="unitless">Unitless</option>
            <option value="seconds">Seconds</option>
            <option value="days">Days</option>
            <option value="weeks">Weeks</option>
            <option value="months">Months</option>
            <option value="quarters">Quarters</option>
            <option value="years">Years</option>
          </select>
        </label>
        <label style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
          Start date <span style={{ opacity: 0.7 }}>(optional)</span>
          <input
            type="date" value={ed.startDate || ''}
            onChange={e => {
              const startDate = e.target.value || null;
              const patch = { startDate };
              // Calendar mode (dates on charts/tables/CSV) needs a real Time
              // unit too, not just a start date -- see calendarTime.js's
              // isCalendarModeEnabled. Nudge Time unit off "Unitless" the
              // moment a date is picked, so the feature doesn't silently do
              // nothing (regression report: "if I set a start date it
              // doesn't appear in any output — what's the point"). The
              // warning below covers the case this nudge can't (Time unit
              // reverted afterward, or an imported model with this mismatch
              // already baked in).
              if (startDate && (!ed.timeUnit || ed.timeUnit === 'unitless')) patch.timeUnit = 'days';
              update(patch);
            }}
            style={{ display: 'block', width: '100%', marginTop: '2px', padding: '5px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm }}
          />
        </label>
        {ed.startDate && (!ed.timeUnit || ed.timeUnit === 'unitless') && (
          <div style={{ gridColumn: isMobile ? undefined : '1 / -1', display: 'flex', alignItems: 'center', gap: t.space.xs, fontSize: t.fontSize.xs, color: d.warning }}>
            <IconAlertTriangle size={12} />
            Calendar dates won't appear in charts, tables, or CSV until Time unit is set to something other than Unitless.
          </div>
        )}
        <label style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
          Warmup
          <input type="number" min={0} value={ed.warmupPeriod ?? ''} onChange={e => update({ warmupPeriod: Number(e.target.value) })} style={{ display: 'block', width: '100%', marginTop: '2px', padding: '5px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm }} />
        </label>
        <label style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
          Seed
          <input type="number" step="1" value={ed.seed ?? ''} placeholder="Random" onChange={e => update({ seed: e.target.value === '' ? null : Number(e.target.value) })} style={{ display: 'block', width: '100%', marginTop: '2px', padding: '5px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm }} />
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: t.space.xs, fontSize: t.fontSize.xs, color: d.textMuted, cursor: 'pointer' }}>
          <input type="checkbox" checked={!!ed.stochasticTerms} onChange={e => update({ stochasticTerms: e.target.checked })} />
          Stochastic terms
        </label>
      </div>
      <div style={{ marginTop: t.space.md, borderTop: `1px solid ${d.border}22`, paddingTop: t.space.md }}>
        <span style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, display: 'block', marginBottom: t.space.xs }}>Output Variables</span>
        <p style={{ fontSize: '10px', color: d.textMuted, marginBottom: t.space.sm }}>Only selected variables appear in charts and tables.</p>
        {outputGroups.map(g => (
          <div key={g.id ?? 'none'} style={{ marginBottom: t.space.sm }}>
            {g.name && (
              <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, marginBottom: '4px' }}>
                <span style={{ fontSize: '10px', fontWeight: t.fontWeight.semibold, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{g.name}</span>
                <button type="button" style={linkButton} aria-label={`Select all outputs in ${g.name}`} onClick={() => setOutputGroupShown(g, true)}>All</button>
                <button type="button" style={linkButton} aria-label={`Clear outputs in ${g.name}`} onClick={() => setOutputGroupShown(g, false)}>None</button>
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: t.space.xs }}>
              {g.items.map(v => (
                <label
                  key={v.id}
                  style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: t.fontSize.xs, color: d.text, cursor: 'pointer', padding: '2px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: outputVars.includes(v.id) ? d.accent + '14' : 'transparent' }}
                >
                  <input
                    type="checkbox"
                    checked={outputVars.includes(v.id)}
                    onChange={e => {
                      const next = e.target.checked ? [...outputVars, v.id] : outputVars.filter(id => id !== v.id);
                      update({ outputVariables: next });
                    }}
                  />
                  {`${v.name} (${(model.stocks || []).includes(v) ? NODE_LABELS.stock.singular : (model.flows || []).includes(v) ? NODE_LABELS.flow.singular : NODE_LABELS.auxiliary.singular})`}
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
      {sliderParams.length > 0 && (
        <div style={{ marginTop: t.space.md, borderTop: `1px solid ${d.border}22`, paddingTop: t.space.md }}>
          <span style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, display: 'block', marginBottom: t.space.xs }}>Slider Parameters</span>
          <p style={{ fontSize: '10px', color: d.textMuted, marginBottom: t.space.sm }}>Only checked parameters appear in Live Parameter Sliders. All are shown by default.</p>
          {sliderGroups.map(g => (
            <div key={g.id ?? 'none'} style={{ marginBottom: t.space.sm }}>
              {g.name && (
                <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, marginBottom: '4px' }}>
                  <span style={{ fontSize: '10px', fontWeight: t.fontWeight.semibold, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{g.name}</span>
                  <button type="button" style={linkButton} aria-label={`Show all in ${g.name}`} onClick={() => setGroupShown(g, true)}>All</button>
                  <button type="button" style={linkButton} aria-label={`Hide all in ${g.name}`} onClick={() => setGroupShown(g, false)}>None</button>
                </div>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: t.space.xs }}>
                {g.items.map(p => (
                  <label
                    key={p.id}
                    style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: t.fontSize.xs, color: d.text, cursor: 'pointer', padding: '2px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: !hiddenSliderParams.includes(p.id) ? d.accent + '14' : 'transparent' }}
                  >
                    <input
                      type="checkbox"
                      checked={!hiddenSliderParams.includes(p.id)}
                      onChange={e => {
                        const next = e.target.checked ? hiddenSliderParams.filter(id => id !== p.id) : [...hiddenSliderParams, p.id];
                        update({ hiddenSliderParams: next });
                      }}
                    />
                    {p.name}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
