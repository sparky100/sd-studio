import { useState, useEffect } from 'react';
import { getRuns } from '../../db/models.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// 4A (FN-25, widened): compact picker for adding saved runs to a comparison
// set — shared by ExecutePanel (live Run tab, comparing against the model's
// history) and ResultsSummaryPanel/ResultsShell (Run History tab, comparing
// one saved run against others). Selection state (which run ids are active)
// is owned by the caller so each mount can track its own independent set.
//
// `runs`: pass a pre-loaded list (ResultsShell already fetches one for its
// own dropdown — no need to fetch twice) to skip this component's own fetch
// entirely; omit to have it lazily fetch via getRuns(modelId) the first
// time the picker is opened (ExecutePanel has no run list of its own).
export const MAX_COMPARISON_RUNS = 3;

export default function RunComparisonPicker({ modelId, runs: providedRuns, selectedIds, onToggle, excludeRunId }) {
  const { C: d } = useTheme();
  const [open, setOpen] = useState(false);
  const [fetchedRuns, setFetchedRuns] = useState(null); // null = not yet loaded

  useEffect(() => {
    if (!open || providedRuns || fetchedRuns !== null || !modelId) return;
    getRuns(modelId).then(({ data }) => setFetchedRuns(data || []));
  }, [open, providedRuns, fetchedRuns, modelId]);

  const runs = providedRuns ?? fetchedRuns;
  const loading = runs === null;
  const selectable = (runs || []).filter(r => r.id !== excludeRunId);
  const atCap = selectedIds.size >= MAX_COMPARISON_RUNS;

  return (
    <div style={{ position: 'relative' }}>
      <button
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        title={`Overlay up to ${MAX_COMPARISON_RUNS} saved runs from Run History as dashed comparison lines on the charts below.`}
        style={{
          padding: '5px 10px', minHeight: '28px', border: `1px solid ${d.border}`, borderRadius: t.radius.md,
          background: selectedIds.size > 0 ? d.accent + '18' : 'none', color: selectedIds.size > 0 ? d.accent : d.textMuted,
          cursor: 'pointer', fontSize: t.fontSize.xs, fontWeight: selectedIds.size > 0 ? t.fontWeight.semibold : t.fontWeight.normal,
        }}
      >{selectedIds.size > 0 ? `Comparing ${selectedIds.size} run${selectedIds.size === 1 ? '' : 's'} ▾` : 'Compare saved runs ▾'}</button>
      {open && (
        <div
          style={{
            position: 'absolute', top: '100%', right: 0, marginTop: '4px', zIndex: 5, minWidth: '260px', maxHeight: '280px',
            overflowY: 'auto', background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
            boxShadow: t.shadow.md, padding: t.space.sm,
          }}
        >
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
        </div>
      )}
    </div>
  );
}
