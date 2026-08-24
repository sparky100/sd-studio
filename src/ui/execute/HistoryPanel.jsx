import { useState, useEffect } from 'react';
import { getRuns, deleteRun } from '../../db/models.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import ConfirmDialog from '../shared/ConfirmDialog.jsx';

function relativeTime(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const h = Math.floor(diff / 3600000);
  if (h < 24) return `${h}h ago`;
  return new Date(dateStr).toLocaleDateString();
}

// 4A (FN-25, widened): `comparisonIds`/`onToggleCompare` — optional, from
// ResultsShell — let a row join the Summary tab's comparison set directly
// from History, without needing to open RunComparisonPicker there too. Both
// props are undefined when HistoryPanel is used standalone (no comparison
// column rendered), so this stays backward compatible.
export default function HistoryPanel({ modelId, model, onSelectRun, comparisonIds, onToggleCompare }) {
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
          {filtered.map(run => {
            const cfg = run.experiment_config || {};
            return (
              <div key={run.id} style={{ display: 'flex', flexWrap: 'wrap', gap: t.space.sm, alignItems: 'center', padding: '10px 0', borderBottom: `1px solid ${d.border}22` }}>
                <input type="checkbox" checked={selectedIds.has(run.id)} onChange={() => toggleSelect(run.id)} />
                <div style={{ flex: '1 1 180px', minWidth: 0 }}>
                  <div style={{ fontWeight: t.fontWeight.medium, fontSize: t.fontSize.sm, color: d.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{run.run_label || 'Untitled run'}</div>
                  <div style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
                    {`${(cfg.integrationMethod || 'rk4').toUpperCase()} · DT=${cfg.dt} · Seed: ${run.base_seed} · ${relativeTime(run.run_at)}`}
                  </div>
                </div>
                {onToggleCompare && (
                  <button
                    onClick={() => onToggleCompare(run.id)}
                    aria-pressed={comparisonIds?.has(run.id) || false}
                    title="Compare this run against the currently viewed one"
                    style={{
                      padding: '6px 12px', border: `1px solid ${comparisonIds?.has(run.id) ? d.accent : d.border}`, borderRadius: t.radius.md,
                      background: comparisonIds?.has(run.id) ? d.accent + '18' : 'none', cursor: 'pointer', fontSize: t.fontSize.xs,
                      color: comparisonIds?.has(run.id) ? d.accent : d.textMuted, fontWeight: comparisonIds?.has(run.id) ? t.fontWeight.semibold : t.fontWeight.normal,
                    }}
                  >{comparisonIds?.has(run.id) ? 'Comparing ✓' : 'Compare'}</button>
                )}
                <button
                  onClick={() => onSelectRun?.(run.id)}
                  style={{ padding: '6px 12px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.accent }}
                >View</button>
              </div>
            );
          })}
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
