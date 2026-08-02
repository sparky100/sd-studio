import { Fragment, useState } from 'react';
import ValidationPanel from '../shared/ValidationPanel.jsx';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// The top control row: run/cancel, validation summary, settings/goals
// toggles (collapsed into a hamburger menu on mobile), the slider-run save
// prompt, seed display, baseline overlay toggle, and — once a result exists —
// the results-view switcher (Overlay / Per variable / Table / Flow).
export default function RunControls({
  status, onRun, onCancel, validationErrors,
  isMobile,
  showSettings, onToggleSettings,
  showGoals, onToggleGoals,
  showSeriesPanel, onToggleSeriesPanel,
  canSaveRun, onSaveRun, runSaved,
  resolvedSeed,
  hasBaseline, showBaseline, onShowBaselineChange,
  showViewToggle, view, onViewChange, viewOptions,
}) {
  const { C: d } = useTheme();
  const [showMenu, setShowMenu] = useState(false);

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.lg, marginBottom: t.space.lg }}>
      <button
        onClick={status === 'running' ? onCancel : onRun}
        disabled={validationErrors.length > 0 && status !== 'running'}
        title={
          validationErrors.length > 0 ? 'Fix validation errors before running.'
          : status === 'running' ? undefined
          : 'Runs the model with its saved settings and automatically saves the result to Run History.'
        }
        style={{
          padding: '9px 20px', background: status === 'running' ? d.danger : d.accent,
          color: status === 'running' ? '#fff' : d.accentText, border: 'none', borderRadius: t.radius.md, cursor: 'pointer',
          fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.base,
          opacity: validationErrors.length > 0 && status !== 'running' ? 0.5 : 1,
        }}
      >{status === 'running' ? '⏹ Running…' : '▶ Run & Save'}</button>
      <ValidationPanel errors={validationErrors} warnings={[]} compact />
      {isMobile ? (
        <Fragment>
          <div style={{ position: 'relative', flexShrink: 0 }}>
            <button
              onClick={() => setShowMenu(m => !m)}
              style={{ padding: '7px 12px', minHeight: '32px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', color: d.textMuted, cursor: 'pointer', fontSize: t.fontSize.xs }}
            >☰</button>
            {showMenu && (
              <div style={{ position: 'absolute', top: '100%', left: 0, zIndex: 20, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, boxShadow: t.shadow.lg, padding: t.space.xs, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <button
                  onClick={() => { onToggleSettings(); setShowMenu(false); }}
                  style={{ padding: '6px 12px', border: 'none', borderRadius: t.radius.sm, background: showSettings ? d.accent + '18' : 'none', color: showSettings ? d.accent : d.text, cursor: 'pointer', fontSize: t.fontSize.xs, textAlign: 'left' }}
                >⚙ Settings</button>
                <button
                  onClick={() => { onToggleGoals(); setShowMenu(false); }}
                  style={{ padding: '6px 12px', border: 'none', borderRadius: t.radius.sm, background: showGoals ? d.accent + '18' : 'none', color: showGoals ? d.accent : d.text, cursor: 'pointer', fontSize: t.fontSize.xs, textAlign: 'left' }}
                >🎯 Goals</button>
              </div>
            )}
          </div>
          {/* Unlike Settings/Goals (occasional, setup-oriented), Series
              controls what's actually plotted — a high-frequency action
              while reading a chart, so it gets its own always-visible
              button here too, same as desktop, rather than being buried
              two taps deep in the "☰" menu alongside the setup toggles. */}
          {onToggleSeriesPanel && (
            <button
              onClick={onToggleSeriesPanel}
              style={{ padding: '7px 12px', minHeight: '32px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: showSeriesPanel ? d.accent : 'none', color: showSeriesPanel ? d.accentText : d.textMuted, cursor: 'pointer', fontSize: t.fontSize.xs }}
            >📊 Series</button>
          )}
        </Fragment>
      ) : (
        <Fragment>
          <button
            onClick={onToggleSettings}
            style={{ padding: '7px 12px', minHeight: '32px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: showSettings ? d.accent : 'none', color: showSettings ? d.accentText : d.textMuted, cursor: 'pointer', fontSize: t.fontSize.xs }}
          >⚙ Settings</button>
          <button
            onClick={onToggleGoals}
            style={{ padding: '7px 12px', minHeight: '32px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: showGoals ? d.accent : 'none', color: showGoals ? d.accentText : d.textMuted, cursor: 'pointer', fontSize: t.fontSize.xs }}
          >🎯 Goals</button>
          {onToggleSeriesPanel && (
            <button
              onClick={onToggleSeriesPanel}
              style={{ padding: '7px 12px', minHeight: '32px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: showSeriesPanel ? d.accent : 'none', color: showSeriesPanel ? d.accentText : d.textMuted, cursor: 'pointer', fontSize: t.fontSize.xs }}
            >📊 Series</button>
          )}
        </Fragment>
      )}
      {/* Save prompt for slider runs — distinct from "Run & Save" above:
          dragging a Live Parameter Slider triggers a debounced preview run
          that is deliberately NOT auto-saved (so idle slider-dragging
          doesn't flood Run History), so this button only appears after one,
          as the opt-in way to keep that specific result. */}
      {canSaveRun && (
        <button
          onClick={onSaveRun}
          title="Slider previews aren't saved automatically — click to keep this result in Run History."
          style={{ padding: '7px 12px', minHeight: '32px', border: `1px solid ${d.accent}44`, borderRadius: t.radius.md, background: d.accent + '14', color: d.accent, cursor: 'pointer', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold }}
        >💾 Save this preview</button>
      )}
      {runSaved === 'saved' && <span style={{ fontSize: t.fontSize.xs, color: d.success, fontWeight: t.fontWeight.medium }}>✓ Run saved</span>}
      {resolvedSeed !== null && <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>{`Seed: ${resolvedSeed}`}</span>}
      {hasBaseline && (
        <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', fontSize: '10px', color: d.textMuted }}>
          <input type="checkbox" checked={showBaseline} onChange={e => onShowBaselineChange(e.target.checked)} />
          Baseline
        </label>
      )}
      {showViewToggle && (
        <div style={{ display: 'flex', gap: '2px', marginLeft: 'auto' }}>
          {viewOptions.map(v => (
            <button
              key={v} onClick={() => onViewChange(v)}
              style={{
                padding: '7px 12px', minHeight: '32px', border: `1px solid ${d.border}`, borderRadius: t.radius.md,
                background: view === v ? d.accent : 'none', color: view === v ? d.accentText : d.textMuted,
                cursor: 'pointer', fontSize: t.fontSize.xs, textTransform: 'capitalize',
              }}
            >{v}</button>
          ))}
        </div>
      )}
    </div>
  );
}
