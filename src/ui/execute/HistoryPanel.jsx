import React, { useState, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { getRuns, getRun } from '../../db/models.js';
import { buildModel } from '../../engine/index.js';
import t from '../shared/tokens.js';

function relativeTime(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const h = Math.floor(diff / 3600000);
  if (h < 24) return `${h}h ago`;
  return new Date(dateStr).toLocaleDateString();
}

function compareTimeSeries(a, b) {
  for (const id of Object.keys(a.timeSeries || {})) {
    const va = a.timeSeries[id] || [];
    const vb = (b.timeSeries || {})[id] || [];
    if (va.length !== vb.length) return false;
    for (let i = 0; i < va.length; i++) { if (va[i] !== vb[i]) return false; }
  }
  return true;
}

function buildChartData(result) {
  if (!result?.timeAxis) return [];
  return result.timeAxis.map((t, i) => {
    const row = { time: Math.round(t * 1000) / 1000 };
    for (const [id, vals] of Object.entries(result.timeSeries)) row[id] = vals[i] ?? null;
    return row;
  });
}

export default function HistoryPanel({ modelId, model }) {
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedRun, setSelectedRun] = useState(null);
  const [reproduceResult, setReproduceResult] = useState(null);
  const [reproducing, setReproducing] = useState(false);

  useEffect(() => {
    setLoading(true);
    getRuns(modelId).then(({ data }) => { setRuns(data || []); setLoading(false); });
  }, [modelId]);

  async function viewRun(runId) {
    const { data } = await getRun(runId);
    setSelectedRun(data);
    setReproduceResult(null);
  }

  async function reproduceRun(run) {
    setReproducing(true);
    setReproduceResult(null);
    try {
      const engine = buildModel(run.model_snapshot, {
        ...run.experiment_config,
        seed: run.base_seed,
      });
      const newResult = engine.run();
      const identical = compareTimeSeries(newResult, run.results);
      setReproduceResult({
        ok: identical,
        storedVersion: run.engine_version,
        currentVersion: import.meta.env?.VITE_ENGINE_VERSION || '0.1.0',
      });
    } catch (e) {
      setReproduceResult({ ok: false, error: e.message });
    } finally {
      setReproducing(false);
    }
  }

  if (loading) return React.createElement('div', { style: { padding: t.space.lg, color: '#777' } }, 'Loading run history…');

  if (selectedRun) {
    const chartData = buildChartData(selectedRun.results);
    const outputIds = selectedRun.results ? Object.keys(selectedRun.results.timeSeries || {}) : [];
    const allVars = [
      ...((selectedRun.model_snapshot?.stocks) || []),
      ...((selectedRun.model_snapshot?.flows) || []),
      ...((selectedRun.model_snapshot?.auxiliaries) || []),
    ];
    const getName = id => allVars.find(v => v.id === id)?.name || id;

    return React.createElement('div', { style: { padding: t.space.lg } },
      React.createElement('button', { onClick: () => { setSelectedRun(null); setReproduceResult(null); }, style: { background: 'none', border: 'none', cursor: 'pointer', color: t.navy, fontSize: t.fontSize.sm, marginBottom: t.space.lg } }, '← Back to history'),
      React.createElement('h3', { style: { margin: '0 0 8px', color: t.navy } }, selectedRun.run_label),
      React.createElement('p', { style: { fontSize: t.fontSize.xs, color: '#888', marginBottom: t.space.md } },
        `${selectedRun.experiment_config?.integrationMethod?.toUpperCase()} · DT=${selectedRun.experiment_config?.dt} · Seed: ${selectedRun.base_seed} · Engine: ${selectedRun.engine_version}`),

      // Chart
      chartData.length > 0 && React.createElement(ResponsiveContainer, { width: '100%', height: 280 },
        React.createElement(LineChart, { data: chartData, margin: { top: 5, right: 20, bottom: 5, left: 0 } },
          React.createElement(CartesianGrid, { strokeDasharray: '3 3', stroke: '#eee' }),
          React.createElement(XAxis, { dataKey: 'time', tick: { fontSize: 11 } }),
          React.createElement(YAxis, { tick: { fontSize: 11 } }),
          React.createElement(Tooltip, { contentStyle: { fontSize: '12px' } }),
          React.createElement(Legend, { wrapperStyle: { fontSize: '12px' } }),
          ...outputIds.map((id, i) => React.createElement(Line, {
            key: id, type: 'monotone', dataKey: id, name: getName(id),
            stroke: t.chartColors[i % t.chartColors.length], strokeWidth: 2, dot: false,
          })),
        ),
      ),

      // Reproduce
      React.createElement('button', {
        onClick: () => reproduceRun(selectedRun), disabled: reproducing,
        style: { marginTop: t.space.lg, padding: '7px 16px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.sm },
      }, reproducing ? 'Reproducing…' : 'Reproduce Run'),

      reproduceResult && React.createElement('div', {
        style: {
          marginTop: t.space.md, padding: t.space.md, borderRadius: t.radius.md,
          background: reproduceResult.ok ? '#EAFAF1' : '#FDEDEC',
          border: `1px solid ${reproduceResult.ok ? t.success : t.danger}`,
          fontSize: t.fontSize.sm, color: reproduceResult.ok ? t.success : t.danger,
        },
      },
        reproduceResult.ok
          ? '✓ Reproduce confirmed — results are bit-identical.'
          : reproduceResult.error
            ? `✗ Error during reproduction: ${reproduceResult.error}`
            : `✗ Reproduce failed — results differ. Stored: v${reproduceResult.storedVersion}, Current: v${reproduceResult.currentVersion}`,
      ),
    );
  }

  return React.createElement('div', { style: { padding: t.space.lg } },
    runs.length === 0
      ? React.createElement('p', { style: { color: '#777', fontSize: t.fontSize.sm } }, 'No runs yet. Run the model to see results here.')
      : React.createElement('div', null,
        ...runs.map(run => React.createElement('div', {
          key: run.id,
          style: { display: 'flex', flexWrap: 'wrap', gap: t.space.sm, justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: `1px solid ${t.surface.border}` },
        },
          React.createElement('div', { style: { flex: '1 1 200px', minWidth: 0 } },
            React.createElement('div', { style: { fontWeight: t.fontWeight.medium, fontSize: t.fontSize.sm, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, run.run_label || 'Untitled run'),
            React.createElement('div', { style: { fontSize: t.fontSize.xs, color: '#888' } },
              `${relativeTime(run.run_at)} · ${run.experiment_config?.integrationMethod?.toUpperCase()} · Seed: ${run.base_seed}`),
          ),
          React.createElement('button', {
            onClick: () => viewRun(run.id),
            style: { padding: '7px 12px', minHeight: '34px', flexShrink: 0, border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.sm, color: t.navy },
          }, 'View Results'),
        )),
      ),
  );
}
