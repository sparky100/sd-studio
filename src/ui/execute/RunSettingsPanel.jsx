import { useState } from 'react';
import DtAssessment from './DtAssessment.jsx';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { listOverridableVariables } from '../../engine/applyOverrides.js';
import {
  materialiseSections, withTickedOutputs, tickedOutputIds, hasAuthoredSections,
} from '../../engine/outputGroups.js';
import { IconAlertTriangle } from '../shared/Icon.jsx';
import { groupBySubModel, groupSliderParams } from './sliderUtils.js';
import { runSettingsSummary, outputsSummary, sectionsSummary, slidersSummary } from './runSettingsSummary.js';

// Which panels are open is a per-browser convenience, not part of the model:
// the run settings start open (they are what most visits are for), the output
// list, the report layout and the slider list start closed.
const OPEN_PANELS_KEY = 'sd.runSettings.open';
const DEFAULT_OPEN_PANELS = { run: true, outputs: false, sections: false, sliders: false };

function readOpenPanels() {
  try {
    const stored = JSON.parse(localStorage.getItem(OPEN_PANELS_KEY) || 'null');
    return { ...DEFAULT_OPEN_PANELS, ...(stored && typeof stored === 'object' ? stored : {}) };
  } catch { return DEFAULT_OPEN_PANELS; }
}

// A collapsible panel whose header carries a one-line summary, so a closed
// panel still says what is in it.
function SettingsGroup({ id, title, summary, open, onToggle, first, children }) {
  const { C: d } = useTheme();
  return (
    <div style={first ? undefined : { marginTop: t.space.sm, borderTop: `1px solid ${d.border}22`, paddingTop: t.space.sm }}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={`run-settings-${id}`}
        aria-label={`${open ? 'Collapse' : 'Expand'} ${title}`}
        style={{ width: '100%', display: 'flex', alignItems: 'baseline', gap: t.space.xs, background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', font: 'inherit' }}
      >
        <span style={{ fontSize: '10px', color: d.textMuted, width: 10, flexShrink: 0 }}>{open ? '▾' : '▸'}</span>
        <span style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.text, flexShrink: 0 }}>{title}</span>
        <span style={{ flex: 1, minWidth: 0, fontSize: t.fontSize.xs, color: d.textMuted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{summary}</span>
      </button>
      {open && <div id={`run-settings-${id}`} style={{ marginTop: t.space.sm }}>{children}</div>}
    </div>
  );
}

// Inline stop-time/dt/integration-method/warmup/seed/stochastic-terms/output-
// sections settings block, shown/hidden by ExecutePanel's "Settings"
// toggle. Edits go straight back to the model via onChange (experimentDefaults,
// plus the model-level output groups).
export default function RunSettingsPanel({ model, isMobile, onChange }) {
  const { C: d } = useTheme();
  const [openPanels, setOpenPanels] = useState(readOpenPanels);
  function togglePanel(key) {
    setOpenPanels(prev => {
      const next = { ...prev, [key]: !prev[key] };
      try { localStorage.setItem(OPEN_PANELS_KEY, JSON.stringify(next)); } catch { /* ignore — private browsing etc. */ }
      return next;
    });
  }
  const ed = model.experimentDefaults || {};
  function update(patch) { onChange({ ...model, experimentDefaults: { ...ed, ...patch } }); }
  const allOutputVars = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || [])];
  // The modeller's output sections (engine/outputGroups.js). A model that has
  // never been arranged reads as one "Outputs" section, so this is also the
  // migration's landing place — no separate "which shape is this model" branch.
  const sections = materialiseSections(model);
  const authored = hasAuthoredSections(model);
  // The Outputs list: what is ticked, grouped by sub-model like the rest of the app.
  const tickedSet = new Set(tickedOutputIds(model));
  const tickedCount = tickedSet.size;
  const outputGroups = groupBySubModel(allOutputVars, model, v => v.subModelId) || [{ id: null, name: null, items: allOutputVars }];
  function setOutputsShown(vars, shown) {
    const ids = new Set(vars.map(v => v.id));
    const kept = tickedOutputIds(model).filter(id => !ids.has(id));
    onChange(withTickedOutputs(model, shown ? [...kept, ...vars.map(v => v.id)] : kept));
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

  const hiddenSliderCount = sliderParams.filter(p => hiddenSliderParams.includes(p.id)).length;

  return (
    <div style={{ maxWidth: '100%', margin: '0 auto 16px', padding: t.space.md, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md }}>
      <SettingsGroup
        id="run" first title="Run settings" summary={runSettingsSummary(ed)}
        open={openPanels.run} onToggle={() => togglePanel('run')}
      >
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
          <input type="number" step="any" min="0" value={ed.dt ?? ''}
            ref={input => input?.setCustomValidity(input.value !== '' && Number(input.value) <= 0 ? 'DT must be greater than zero.' : '')}
            onChange={e => update({ dt: Number(e.target.value) })} style={{ display: 'block', width: '100%', marginTop: '2px', padding: '5px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm }} />
        </label>
        <label style={{ fontSize: t.fontSize.xs, color: d.textMuted }} title="How often results are recorded — a whole multiple of DT. Blank records every DT step.">
          Save interval (blank = every DT)
          <input type="number" step="any" min="0" value={ed.savePer ?? ''} onChange={e => update({ savePer: e.target.value === '' ? undefined : Number(e.target.value) })} style={{ display: 'block', width: '100%', marginTop: '2px', padding: '5px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm }} />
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
      <DtAssessment model={model} onApply={dt => update({ dt })} />
      </SettingsGroup>
      <SettingsGroup
        id="outputs" title="Outputs" summary={outputsSummary(tickedCount, allOutputVars.length)}
        open={openPanels.outputs} onToggle={() => togglePanel('outputs')}
      >
      <div>
        <p style={{ fontSize: '10px', color: d.textMuted, marginBottom: t.space.sm }}>Only ticked variables appear in charts, tables and reports. Ticking one never changes how the others are arranged.</p>
        {outputGroups.map(g => (
          <div key={g.id ?? 'none'} style={{ marginBottom: t.space.sm }}>
            {g.name && (
              <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, marginBottom: '4px' }}>
                <span style={{ fontSize: '10px', fontWeight: t.fontWeight.semibold, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{g.name}</span>
                <button type="button" style={linkButton} aria-label={`Select all outputs in ${g.name}`} onClick={() => setOutputsShown(g.items, true)}>All</button>
                <button type="button" style={linkButton} aria-label={`Clear outputs in ${g.name}`} onClick={() => setOutputsShown(g.items, false)}>None</button>
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: t.space.xs }}>
              {g.items.map(v => (
                <label
                  key={v.id}
                  style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: t.fontSize.xs, color: d.text, cursor: 'pointer', padding: '2px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: tickedSet.has(v.id) ? d.accent + '14' : 'transparent' }}
                >
                  <input type="checkbox" checked={tickedSet.has(v.id)} onChange={e => setOutputsShown([v], e.target.checked)} />
                  {v.units ? `${v.name} (${v.units})` : v.name}
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
      </SettingsGroup>
      <SettingsGroup
        id="sections" title="Report layout" summary={sectionsSummary(sections, authored)}
        open={openPanels.sections} onToggle={() => togglePanel('sections')}
      >
      <div>
        <p style={{ fontSize: '10px', color: d.textMuted }}>
          Sections set the order and headings of the financial table, CSV, report and published page. Arrange them in the Financial table, where you can see the effect.
        </p>
      </div>
      </SettingsGroup>
      {sliderParams.length > 0 && (
      <SettingsGroup
        id="sliders" title="Slider parameters"
        summary={slidersSummary(sliderParams.length, hiddenSliderCount)}
        open={openPanels.sliders} onToggle={() => togglePanel('sliders')}
      >
        <div>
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
      </SettingsGroup>
      )}
    </div>
  );
}
