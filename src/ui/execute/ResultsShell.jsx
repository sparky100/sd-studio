import { useState, useEffect, useCallback } from 'react';
import { getRuns, getRun } from '../../db/models.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import ResultsSummaryPanel from './ResultsSummaryPanel.jsx';
import HistoryPanel from './HistoryPanel.jsx';

const SUB_TABS = [
  { key: 'summary', label: 'Summary' },
  { key: 'history', label: 'History' },
];

function SubTab({ label, active, onClick, d }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '10px 16px', minHeight: '40px', boxSizing: 'border-box', border: 'none', background: 'none', cursor: 'pointer',
        fontSize: t.fontSize.sm, fontWeight: active ? t.fontWeight.semibold : t.fontWeight.normal,
        color: active ? d.accent : d.textMuted,
        borderBottom: active ? `2px solid ${d.accent}` : '2px solid transparent',
        marginBottom: '-1px', whiteSpace: 'nowrap', flexShrink: 0,
      }}
    >{label}</button>
  );
}

export default function ResultsShell({ modelId, model, userId, zenMode, onZenModeChange }) {
  const { C: d } = useTheme();
  const [tab, setTab] = useState('summary');
  const [runs, setRuns] = useState([]);
  const [selectedRunId, setSelectedRunId] = useState(null);
  const [selectedRun, setSelectedRun] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadRuns = useCallback(async () => {
    setLoading(true);
    const { data } = await getRuns(modelId);
    const rows = data || [];
    setRuns(rows);
    setLoading(false);
    return rows;
  }, [modelId]);

  useEffect(() => {
    loadRuns().then(rows => {
      if (rows.length > 0 && !selectedRunId) {
        setSelectedRunId(rows[0].id);
      }
    });
  }, [loadRuns, selectedRunId]);

  useEffect(() => {
    if (!selectedRunId) {
      setSelectedRun(null);
      return;
    }
    let cancelled = false;
    getRun(selectedRunId).then(({ data }) => {
      if (!cancelled) setSelectedRun(data);
    });
    return () => { cancelled = true; };
  }, [selectedRunId]);

  function handleSelectRun(runId) {
    setSelectedRunId(runId);
    setTab('summary');
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {!zenMode && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: t.space.md, background: d.surfaceAlt, borderBottom: `1px solid ${d.border}`, paddingLeft: t.space.lg, flexShrink: 0, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex' }}>
            {SUB_TABS.map(tb => (
              <SubTab key={tb.key} label={tb.label} active={tab === tb.key} onClick={() => setTab(tb.key)} d={d} />
            ))}
          </div>
          {tab === 'summary' && runs.length > 0 && (
            <div style={{ paddingRight: t.space.lg, paddingTop: t.space.sm, paddingBottom: t.space.sm }}>
              <select
                value={selectedRunId || ''}
                onChange={e => handleSelectRun(e.target.value)}
                style={{ padding: '6px 10px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, color: d.text, fontSize: t.fontSize.base, minWidth: '220px' }}
              >
                {runs.map(r => (
                  <option key={r.id} value={r.id}>{r.run_label || 'Untitled run'} · {new Date(r.run_at).toLocaleString()}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}
      {/* overflowY: 'summary' clips instead of scrolling here so
          ResultsSummaryPanel's own root can be the scroll owner instead
          (mirrors ExecuteShell.jsx's identical fix for the Run tab's Flow
          view) -- its Flow view needs a real bounded, non-scrolling
          ancestor for its canvas to fill via flex. 'history' (a run list)
          keeps scrolling unconditionally, exactly as before. */}
      <div style={{ flex: 1, overflowY: tab === 'summary' ? 'hidden' : 'auto', overflowX: 'hidden', WebkitOverflowScrolling: 'touch', minHeight: 0, background: d.bg }}>
        {tab === 'summary' && (
          <ResultsSummaryPanel model={model} run={selectedRun} zenMode={zenMode} onZenModeChange={onZenModeChange} />
        )}
        {tab === 'history' && (
          <HistoryPanel modelId={modelId} model={model} onSelectRun={handleSelectRun} />
        )}
      </div>
    </div>
  );
}
