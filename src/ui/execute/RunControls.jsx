import { Fragment, useState } from 'react';
import ValidationPanel from '../shared/ValidationPanel.jsx';
import RunComparisonPicker from './RunComparisonPicker.jsx';
import InlineRenameInput from '../shared/InlineRenameInput.jsx';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { IconTarget, IconSave, IconMenu, IconGear, IconAlertTriangle, IconCheck } from '../shared/Icon.jsx';

// 4E: Reality Checks reuses the alert-triangle glyph (no dedicated icon in
// Icon.jsx) — fitting for "stress-test the model at its edges", and
// distinguished from the validation-error use of the same glyph by label.
const IconRealityChecks = IconAlertTriangle;

// The top control row: run/cancel, validation summary, settings/goals
// toggles (collapsed into a hamburger menu on mobile), the slider-run save
// prompt, seed display, baseline overlay toggle, and — once a result exists —
// the results-view switcher (Overlay / Per variable / Data / Diagram).

// UX-11: "Table" and "Flow" collided with the Design tab's Table sub-tab
// (since renamed "Edit") and the Flow variable kind respectively. Display labels only — `view`
// state, onViewChange, and every `view === 'Table'|'Flow'` comparison
// elsewhere (ExecutePanel.jsx, ResultsSummaryPanel.jsx) keep the original
// values as their stable id, unaffected by this rename.
const VIEW_LABELS = { Table: 'Data', Flow: 'Diagram' };
export default function RunControls({
  status, onRun, onCancel, validationErrors,
  isMobile,
  showSettings, onToggleSettings,
  showGoals, onToggleGoals,
  showRealityChecks, onToggleRealityChecks,
  canSaveRun, onSaveRun, runSaved,
  // {id, label} | null — the most recently saved run, independent of
  // `runSaved`'s own transient flash (see ExecutePanel's `lastSavedRun`
  // comment). Renders as an editable "Saved as …" chip so a run auto-saved
  // under its generated name still gets a real chance to be named.
  lastSavedRun, onRenameLastRun,
  resolvedSeed,
  hasBaseline, showBaseline, onShowBaselineChange,
  // 4A: additional saved-run comparisons, alongside the existing baseline
  // toggle — modelId gates rendering (RunComparisonPicker needs it to fetch
  // the run list; undefined/no modelId means an unsaved model, nothing to
  // compare against yet).
  modelId, comparisonIds, onToggleComparison,
  showViewToggle, view, onViewChange, viewOptions,
}) {
  const { C: d } = useTheme();
  const [showMenu, setShowMenu] = useState(false);

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.lg, marginBottom: t.space.md }}>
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
              aria-label="Menu"
              style={{ padding: '7px 12px', minHeight: '32px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', color: d.textMuted, cursor: 'pointer', display: 'flex', alignItems: 'center' }}
            ><IconMenu size={13} /></button>
            {showMenu && (
              <div style={{ position: 'absolute', top: '100%', left: 0, zIndex: 20, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, boxShadow: t.shadow.lg, padding: t.space.xs, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <button
                  onClick={() => { onToggleSettings(); setShowMenu(false); }}
                  style={{ padding: '6px 12px', border: 'none', borderRadius: t.radius.sm, background: showSettings ? d.accent + '18' : 'none', color: showSettings ? d.accent : d.text, cursor: 'pointer', fontSize: t.fontSize.xs, textAlign: 'left', display: 'flex', alignItems: 'center', gap: '4px' }}
                ><IconGear size={12} />Settings</button>
                <button
                  onClick={() => { onToggleGoals(); setShowMenu(false); }}
                  style={{ padding: '6px 12px', border: 'none', borderRadius: t.radius.sm, background: showGoals ? d.accent + '18' : 'none', color: showGoals ? d.accent : d.text, cursor: 'pointer', fontSize: t.fontSize.xs, textAlign: 'left' }}
                ><IconTarget size={12} style={{ marginRight: 4 }} />Goals</button>
                <button
                  onClick={() => { onToggleRealityChecks(); setShowMenu(false); }}
                  style={{ padding: '6px 12px', border: 'none', borderRadius: t.radius.sm, background: showRealityChecks ? d.accent + '18' : 'none', color: showRealityChecks ? d.accent : d.text, cursor: 'pointer', fontSize: t.fontSize.xs, textAlign: 'left' }}
                ><IconRealityChecks size={12} style={{ marginRight: 4 }} />Reality Checks</button>
              </div>
            )}
          </div>
        </Fragment>
      ) : (
        <Fragment>
          <button
            onClick={onToggleSettings}
            style={{ padding: '7px 12px', minHeight: '32px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: showSettings ? d.accent : 'none', color: showSettings ? d.accentText : d.textMuted, cursor: 'pointer', fontSize: t.fontSize.xs, display: 'flex', alignItems: 'center', gap: '4px' }}
          ><IconGear size={12} />Settings</button>
          <button
            onClick={onToggleGoals}
            style={{ padding: '7px 12px', minHeight: '32px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: showGoals ? d.accent : 'none', color: showGoals ? d.accentText : d.textMuted, cursor: 'pointer', fontSize: t.fontSize.xs }}
          ><IconTarget size={12} style={{ marginRight: 4 }} />Goals</button>
          <button
            onClick={onToggleRealityChecks}
            style={{ padding: '7px 12px', minHeight: '32px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: showRealityChecks ? d.accent : 'none', color: showRealityChecks ? d.accentText : d.textMuted, cursor: 'pointer', fontSize: t.fontSize.xs }}
          ><IconRealityChecks size={12} style={{ marginRight: 4 }} />Reality Checks</button>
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
        ><IconSave size={12} style={{ marginRight: 4 }} />Save this preview</button>
      )}
      {/* The checkmark itself stays a brief flash (runSaved's own 4s
          auto-clear, unchanged) — it's just "the write succeeded"
          feedback. The editable name next to it is a SEPARATE, longer-
          lived affordance (lastSavedRun has no timer of its own; it's
          only replaced the next time a run saves) — 4 seconds isn't
          enough time to notice an auto-generated name, click into it, and
          retype something better. */}
      {runSaved === 'saved' && (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: t.fontSize.xs, color: d.success, fontWeight: t.fontWeight.medium, flexShrink: 0 }}>
          <IconCheck size={12} />Run saved
        </span>
      )}
      {runSaved === 'error' && <span title="The run finished but couldn't be written to Run History — check your connection and try again." style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: t.fontSize.xs, color: d.danger, fontWeight: t.fontWeight.medium }}><IconAlertTriangle size={12} />Couldn't save run</span>}
      {lastSavedRun && onRenameLastRun && (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: t.fontSize.xs, color: d.textMuted, minWidth: 0, maxWidth: '260px' }}>
          Saved as
          <InlineRenameInput
            value={lastSavedRun.label} ariaLabel={`Rename ${lastSavedRun.label}`}
            onRename={label => onRenameLastRun(lastSavedRun.id, label)}
          />
        </span>
      )}
      {resolvedSeed !== null && <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>{`Seed: ${resolvedSeed}`}</span>}
      {/* Every way of comparing now lives behind the one picker: the
          in-memory "Previous run" baseline (which used to be a standalone
          "Compare vs. previous run" checkbox here) rides along as the
          picker's pinned preset row, above the saved-run list. Rendered
          whenever EITHER half's props are supplied, so the previous-run
          affordance stays discoverable-but-disabled before a second run
          exists — the same "disabled, not hidden" rule the old standalone
          checkbox followed, one level down. */}
      {((modelId && comparisonIds) || onShowBaselineChange) && (
        <RunComparisonPicker
          modelId={modelId} selectedIds={comparisonIds ?? new Set()} onToggle={onToggleComparison}
          preset={onShowBaselineChange ? {
            label: 'Previous run',
            checked: !!showBaseline,
            disabled: !hasBaseline,
            title: hasBaseline ? "Overlay the previous run's result on the chart for comparison." : 'Run the model again to compare this result against the one before it.',
            onToggle: onShowBaselineChange,
          } : undefined}
        />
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
            >{VIEW_LABELS[v] || v}</button>
          ))}
        </div>
      )}
    </div>
  );
}
