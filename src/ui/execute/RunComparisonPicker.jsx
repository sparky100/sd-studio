import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { getRuns } from '../../db/models.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { usePopover } from '../shared/usePopover.js';

// 4A (FN-25, widened): compact picker for adding saved runs to a comparison
// set — shared by ExecutePanel (live Run tab, comparing against the model's
// history) and ResultsSummaryPanel/ResultsShell (Run History tab, comparing
// one saved run against others). Selection state (which run ids are active)
// is owned by the caller — since the useRunComparison hoist to ModelDetail,
// both mounts share the SAME set.
//
// `runs`: pass a pre-loaded list (ResultsShell already fetches one for its
// own dropdown — no need to fetch twice) to skip this component's own fetch
// entirely; omit to have it lazily fetch via getRuns(modelId) the first
// time the picker is opened (ExecutePanel has no run list of its own).
//
// `preset` (optional): {label, checked, disabled, title, onToggle} — one
// pinned row above the saved-run list, for a comparison that isn't a saved
// run id. The Run tab uses it for "Previous run" (the in-memory
// previous-non-slider-run baseline that used to be a standalone toolbar
// checkbox — folded in here so every way of comparing lives behind one
// widget). It never counts against MAX_COMPARISON_RUNS (that cap protects
// the 3 comparison line styles, and the baseline has its own dedicated
// baseline_ render path), but the trigger button's "Comparing N" count
// includes it when checked, so the button's state stays honest.
export const MAX_COMPARISON_RUNS = 3;

export default function RunComparisonPicker({ modelId, runs: providedRuns, selectedIds, onToggle, excludeRunId, preset }) {
  const { C: d } = useTheme();
  // Viewport-clamped, portal-rendered popover (see usePopover.js) rather
  // than a hand-rolled position:absolute panel -- this button can sit
  // anywhere in a wrapped toolbar row, so an unclamped `right: 0` panel
  // (the old approach) could grow past the left edge of a narrow phone
  // screen and get clipped by an ancestor's overflow. HeaderAccountMenu.jsx
  // is the other user of this same pattern.
  const { open, setOpen, triggerRef, popoverRef, pos } = usePopover();
  const [fetchedRuns, setFetchedRuns] = useState(null); // null = not yet loaded

  useEffect(() => {
    if (!open || providedRuns || fetchedRuns !== null || !modelId) return;
    getRuns(modelId).then(({ data }) => setFetchedRuns(data || []));
  }, [open, providedRuns, fetchedRuns, modelId]);

  // No modelId and no provided list means there is nothing to fetch — treat
  // as an empty run list rather than loading forever (reachable in a
  // preset-only mount, e.g. an unsaved model that still has an in-session
  // previous-run baseline to offer).
  const runs = providedRuns ?? (modelId ? fetchedRuns : []);
  const loading = runs === null;
  const selectable = (runs || []).filter(r => r.id !== excludeRunId);
  const atCap = selectedIds.size >= MAX_COMPARISON_RUNS;
  const activeCount = selectedIds.size + (preset?.checked ? 1 : 0);

  return (
    <>
      <button
        ref={triggerRef}
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        title={`Overlay up to ${MAX_COMPARISON_RUNS} saved runs from Run History as dashed comparison lines on the charts below.`}
        style={{
          padding: '5px 10px', minHeight: '28px', border: `1px solid ${d.border}`, borderRadius: t.radius.md,
          background: activeCount > 0 ? d.accent + '18' : 'none', color: activeCount > 0 ? d.accent : d.textMuted,
          cursor: 'pointer', fontSize: t.fontSize.xs, fontWeight: activeCount > 0 ? t.fontWeight.semibold : t.fontWeight.normal,
        }}
      >{activeCount > 0 ? `Comparing ${activeCount} run${activeCount === 1 ? '' : 's'} ▾` : 'Compare saved runs ▾'}</button>
      {open && createPortal(
        <div
          ref={popoverRef}
          style={{
            position: 'fixed', top: `${pos.top}px`, left: `${pos.left}px`, zIndex: t.zIndex.dropdown,
            minWidth: '260px', maxWidth: '90vw', maxHeight: '280px', boxSizing: 'border-box',
            overflowY: 'auto', background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
            boxShadow: t.shadow.md, padding: t.space.sm, opacity: pos.visible ? 1 : 0,
          }}
        >
          {preset && (
            <label
              title={preset.title}
              style={{
                display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 2px', fontSize: t.fontSize.xs,
                color: preset.disabled ? d.textMuted : d.text, opacity: preset.disabled ? 0.5 : 1,
                cursor: preset.disabled ? 'default' : 'pointer',
                fontWeight: preset.checked ? t.fontWeight.semibold : t.fontWeight.normal,
                borderBottom: `1px solid ${d.border}`, marginBottom: '4px', paddingBottom: '8px',
              }}
            >
              <input type="checkbox" checked={preset.checked} disabled={preset.disabled} onChange={e => preset.onToggle(e.target.checked)} />
              <span>{preset.label}</span>
            </label>
          )}
          {!loading && selectable.length > 0 && (
            <div style={{ fontSize: '10px', color: d.textMuted, padding: '2px 2px 8px', lineHeight: 1.4 }}>
              Selected runs overlay as dashed lines on the charts below.
            </div>
          )}
          {loading ? (
            <div style={{ fontSize: t.fontSize.xs, color: d.textMuted, padding: '4px' }}>Loading…</div>
          ) : selectable.length === 0 ? (
            <div style={{ fontSize: t.fontSize.xs, color: d.textMuted, padding: '4px' }}>No other saved runs yet.</div>
          ) : (
            selectable.map(r => {
              const checked = selectedIds.has(r.id);
              const disabled = !checked && atCap;
              return (
                <label
                  key={r.id}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 2px', fontSize: t.fontSize.xs,
                    color: disabled ? d.textMuted : d.text, opacity: disabled ? 0.5 : 1, cursor: disabled ? 'default' : 'pointer',
                  }}
                >
                  <input type="checkbox" checked={checked} disabled={disabled} onChange={() => onToggle(r.id)} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.run_label || 'Untitled run'}</span>
                </label>
              );
            })
          )}
          {atCap && <div style={{ fontSize: '10px', color: d.textMuted, marginTop: '4px' }}>{`Up to ${MAX_COMPARISON_RUNS} at a time.`}</div>}
        </div>,
        document.body,
      )}
    </>
  );
}
