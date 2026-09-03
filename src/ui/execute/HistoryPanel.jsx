import { useState, useEffect } from 'react';
import { getRuns, deleteRun, updateRun } from '../../db/models.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import ConfirmDialog from '../shared/ConfirmDialog.jsx';

function relativeTime(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const h = Math.floor(diff / 3600000);
  if (h < 24) return `${h}h ago`;
  return new Date(dateStr).toLocaleDateString();
}

function isSameCalendarDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function dayLabelFor(dateStr) {
  const d = new Date(dateStr);
  const today = new Date();
  if (isSameCalendarDay(d, today)) return 'Today';
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (isSameCalendarDay(d, yesterday)) return 'Yesterday';
  return d.toLocaleDateString();
}

// E: buckets an already date-sorted run list (getRuns orders by run_at
// desc; this does not itself sort) into one group per calendar day, in
// arrival order — lets the list render a single date header per day
// instead of repeating the date in every row's own subtitle, which is what
// made a run history full of same-day runs (e.g. an unrenamed model run
// repeatedly) read as a wall of near-identical rows.
export function groupRunsByDay(runs) {
  const groups = [];
  for (const run of runs) {
    const dayLabel = dayLabelFor(run.run_at);
    const last = groups[groups.length - 1];
    if (last && last.dayLabel === dayLabel) last.runs.push(run);
    else groups.push({ dayLabel, runs: [run] });
  }
  return groups;
}

// 4A (FN-25, widened): `comparisonIds`/`onToggleCompare` — optional, from
// ResultsShell — let a row join the Summary tab's comparison set directly
// from History, without needing to open RunComparisonPicker there too.
//
// `viewingRunId` (optional, from ResultsShell's own selectedRunId): the run
// currently open in Summary — "Compare" only means anything relative to
// it, but nothing on this list previously said which run that was (user
// report: "not too intuitive" — Compare's own tooltip already named it,
// but nowhere on the list itself did).
//
// `onRunPatched` (optional, ResultsShell's useRunComparison().patch) —
// keeps a renamed run's cached comparison-overlay row in sync (see its own
// comment in handleRename below).
//
// All four are undefined when HistoryPanel is used standalone (no
// comparison column rendered), so this stays backward compatible.
export default function HistoryPanel({ modelId, model, onSelectRun, comparisonIds, onToggleCompare, viewingRunId, onRunPatched }) {
  const { C: d } = useTheme();
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    setLoading(true);
    getRuns(modelId).then(({ data }) => { setRuns(data || []); setLoading(false); });
  }, [modelId]);

  const filtered = filter
    ? runs.filter(r => {
        const q = filter.toLowerCase();
        return (r.run_label || '').toLowerCase().includes(q)
          || String(r.base_seed || '').includes(q)
          || (r.experiment_config?.integrationMethod || '').toLowerCase().includes(q);
      })
    : runs;
  const groups = groupRunsByDay(filtered);
  const viewingRun = viewingRunId ? runs.find(r => r.id === viewingRunId) : null;
  const viewingLabel = viewingRun ? (viewingRun.run_label || 'Untitled run') : null;

  function toggleSelect(id) {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (selectedIds.size === filtered.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map(r => r.id)));
    }
  }

  async function deleteSelected() {
    for (const id of selectedIds) await deleteRun(id);
    setRuns(prev => prev.filter(r => !selectedIds.has(r.id)));
    setSelectedIds(new Set());
  }

  // E: inline rename — mirrors VersionHistoryPanel.jsx's own
  // onBlur-commit input + optimistic local-state patch exactly, rather than
  // a separate edit-mode toggle or modal. Root cause this addresses: every
  // run defaults to an auto-generated "<model name> — <date> — <seed>"
  // label, so an unrenamed model's history reads as a wall of near-
  // identical rows differing only by a meaningless seed number, with no way
  // to fix a name after the fact.
  async function handleRename(id, label) {
    await updateRun(id, { run_label: label });
    setRuns(rs => rs.map(r => r.id === id ? { ...r, run_label: label } : r));
    // Keeps useRunComparison's cache in sync -- without this, a run
    // selected for comparison before being renamed here would keep
    // showing its stale auto-generated label in the Results table/
    // export/chart legend for the rest of the session (see
    // useRunComparison.js's patch()).
    onRunPatched?.(id, { run_label: label });
  }

  if (loading) return <div style={{ padding: t.space.lg, color: d.textMuted }}>Loading run history…</div>;

  return (
    <div style={{ padding: `${t.space.lg} clamp(16px, 4vw, 48px)` }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: t.space.md, flexWrap: 'wrap', gap: t.space.sm }}>
        <h3 style={{ margin: 0, fontSize: t.fontSize.lg, color: d.text }}>{`Run History (${runs.length})`}</h3>
        {selectedIds.size > 0 && (
          <button
            onClick={() => setConfirmingDelete(true)}
            style={{ padding: '7px 14px', border: `1px solid ${d.danger}`, borderRadius: t.radius.md, background: d.danger + '14', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.danger, fontWeight: t.fontWeight.semibold }}
          >{`Delete ${selectedIds.size} selected`}</button>
        )}
      </div>
      {/* Same discoverability gap as the row-level "Viewing" indicator below
          — spells out what Compare actually does before the user has to
          guess or hover a tooltip. Only rendered when the Compare affordance
          itself is wired in (onToggleCompare), matching that opt-in prop's
          own convention. */}
      {onToggleCompare && (
        <p style={{ margin: `0 0 ${t.space.md} 0`, fontSize: t.fontSize.xs, color: d.textMuted }}>
          {viewingLabel
            ? <>Compare overlays a run against <strong style={{ color: d.text }}>{viewingLabel}</strong>, the one open in Summary.</>
            : 'Open a run in Summary, then use Compare here to overlay others against it.'}
        </p>
      )}
      {runs.length > 1 && (
        <div style={{ display: 'flex', gap: t.space.sm, marginBottom: t.space.md }}>
          <input
            type="text" value={filter} placeholder="Filter by label, seed, method…"
            onChange={e => setFilter(e.target.value)}
            style={{ flex: 1, padding: '7px 10px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, color: d.text }}
          />
        </div>
      )}
      {runs.length === 0 ? (
        <p style={{ color: d.textMuted, fontSize: t.fontSize.sm }}>No runs yet. Run the model to see results here.</p>
      ) : (
        <div>
          {filtered.length === 0 && <p style={{ color: d.textMuted, fontSize: t.fontSize.sm }}>No runs match the filter.</p>}
          <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, padding: '8px 0', borderBottom: `1px solid ${d.border}`, fontSize: t.fontSize.xs, color: d.textMuted }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
              <input type="checkbox" checked={filtered.length > 0 && selectedIds.size === filtered.length} onChange={toggleSelectAll} />
              Select all
            </label>
          </div>
          {groups.map(group => (
            <div key={group.dayLabel + group.runs[0].id}>
              <div style={{ padding: '10px 0 4px', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                {group.dayLabel}
              </div>
              {group.runs.map(run => {
                const cfg = run.experiment_config || {};
                const displayLabel = run.run_label || 'Untitled run';
                return (
                  <div key={run.id} style={{ display: 'flex', flexWrap: 'wrap', gap: t.space.sm, alignItems: 'center', padding: '10px 0', borderBottom: `1px solid ${d.border}22` }}>
                    <input type="checkbox" checked={selectedIds.has(run.id)} onChange={() => toggleSelect(run.id)} />
                    <div style={{ flex: '1 1 180px', minWidth: 0 }}>
                      <input
                        type="text" defaultValue={displayLabel} aria-label={`Rename ${displayLabel}`}
                        onBlur={e => e.target.value !== displayLabel && e.target.value.trim() && handleRename(run.id, e.target.value)}
                        onFocus={e => { e.target.style.border = `1px solid ${d.border}`; }}
                        style={{
                          width: '100%', boxSizing: 'border-box', padding: '2px 4px', margin: '-2px -4px 0',
                          fontWeight: t.fontWeight.medium, fontSize: t.fontSize.sm, color: d.text,
                          border: '1px solid transparent', borderRadius: t.radius.sm, background: 'none',
                          overflow: 'hidden', textOverflow: 'ellipsis',
                        }}
                      />
                      {/* Duration (result.meta.wallClockMs, formatDuration
                          from D) is deliberately NOT shown here — getRuns()
                          intentionally omits the `results` column from its
                          select (it's the full simulation time-series blob)
                          to keep this list query light for up to 50 rows;
                          adding duration would mean either fetching that
                          blob per row just to read one nested field, or a
                          nested jsonb-path select (`results->meta->>...`)
                          with no precedent anywhere in db/models.js to
                          verify against. Left as a follow-up needing either
                          a dedicated lightweight column or a verified query
                          shape, not folded into this pass. */}
                      <div style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
                        {`${(cfg.integrationMethod || 'rk4').toUpperCase()} · DT=${cfg.dt} · Seed: ${run.base_seed} · ${relativeTime(run.run_at)}`}
                      </div>
                    </div>
                    {/* E follow-up: only rendered for the minority
                        slider-originated case, not a "Run"/"Slider" badge
                        on every row — a badge on every single row would
                        reintroduce exactly the visual noise this whole
                        pass was meant to cut down. Reads
                        experiment_config.sourceType (set by section C's
                        saveSliderRun) rather than sniffing run_label for a
                        literal "Slider" prefix, so it survives an inline
                        rename intact and isn't fooled by a user naming
                        their own run "Slider test". Falls back to 'run'
                        for older rows saved before this marker existed.
                        Plain muted text, not a bordered pill — it used to
                        share the same visual weight as the View/Compare
                        buttons next to it, reading as a third (unclickable)
                        button rather than the passive provenance tag it
                        actually is. */}
                    {(run.experiment_config?.sourceType || 'run') === 'slider' && (
                      <span
                        title="Saved from a Live Parameter Slider preview"
                        style={{ fontSize: '10px', fontStyle: 'italic', color: d.textMuted, flexShrink: 0 }}
                      >Slider</span>
                    )}
                    {/* Same marker convention as the Slider badge above,
                        set by ScenarioPanel's persistComparisonRuns — a run
                        saved as part of a "Run & Save Comparison" (the
                        baseline, or a specific scenario variant). */}
                    {run.experiment_config?.sourceType === 'scenario' && (
                      <span
                        title="Saved from a Scenario comparison"
                        style={{ fontSize: '10px', fontStyle: 'italic', color: d.textMuted, flexShrink: 0 }}
                      >Scenario</span>
                    )}
                    {/* Compare is hidden (not just disabled) on the row
                        already being viewed — comparing a run against
                        itself is meaningless (ResultsShell.toggleComparisonRun
                        already no-ops this server-side; this just stops the
                        dead click from being offered in the first place),
                        and the tooltip now names the target run instead of
                        the vague "the currently viewed one". */}
                    {onToggleCompare && run.id !== viewingRunId && (
                      <button
                        onClick={() => onToggleCompare(run.id)}
                        aria-pressed={comparisonIds?.has(run.id) || false}
                        title={viewingLabel ? `Compare this run against "${viewingLabel}"` : 'Compare this run against the one open in Summary'}
                        style={{
                          padding: '6px 12px', border: `1px solid ${comparisonIds?.has(run.id) ? d.accent : d.border}`, borderRadius: t.radius.md,
                          background: comparisonIds?.has(run.id) ? d.accent + '18' : 'none', cursor: 'pointer', fontSize: t.fontSize.xs,
                          color: comparisonIds?.has(run.id) ? d.accent : d.textMuted, fontWeight: comparisonIds?.has(run.id) ? t.fontWeight.semibold : t.fontWeight.normal,
                        }}
                      >{comparisonIds?.has(run.id) ? 'Comparing ✓' : 'Compare'}</button>
                    )}
                    {/* View is now the filled/primary button (matches the
                        app's own filled-button convention, e.g. Scenarios'
                        "+ New Scenario") — it's the more common first
                        action on this list, and previously looked identical
                        in weight to Compare despite doing something much
                        bigger (navigating away). The run already open in
                        Summary shows a plain "Viewing" indicator instead of
                        a redundant button — solid-filled so it doesn't read
                        as the same "lightly toggled on" state Comparing ✓
                        uses just above. */}
                    {run.id === viewingRunId ? (
                      <span
                        title="This is the run currently open in Summary"
                        style={{ padding: '6px 12px', borderRadius: t.radius.md, background: d.accent, color: d.accentText, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, flexShrink: 0 }}
                      >Viewing</span>
                    ) : (
                      <button
                        onClick={() => onSelectRun?.(run.id)}
                        style={{ padding: '6px 12px', border: 'none', borderRadius: t.radius.md, background: d.accent, color: d.accentText, cursor: 'pointer', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold }}
                      >View</button>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
      {confirmingDelete && (
        <ConfirmDialog
          title="Delete run records?" confirmLabel="Delete" danger
          onClose={() => setConfirmingDelete(false)}
          onConfirm={deleteSelected}
        >{`Delete ${selectedIds.size} run record(s)? This cannot be undone.`}</ConfirmDialog>
      )}
    </div>
  );
}
