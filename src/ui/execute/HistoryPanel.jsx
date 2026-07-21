import React, { useState, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { getRuns, getRun, deleteRun } from '../../db/models.js';
import { buildModel } from '../../engine/index.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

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
    for (let i = 0; i < va.length; i++) { if (Math.round(va[i] * 10) !== Math.round(vb[i] * 10)) return false; }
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
  const { C: d } = useTheme();
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedRun, setSelectedRun] = useState(null);
  const [reproduceResult, setReproduceResult] = useState(null);
  const [reproducing, setReproducing] = useState(false);
  const [showModelDiff, setShowModelDiff] = useState(false);
  const [filter, setFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState(new Set());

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
    if (selectedIds.size === 0) return;
    if (!window.confirm(`Delete ${selectedIds.size} run record(s)? This cannot be undone.`)) return;
    for (const id of selectedIds) await deleteRun(id);
    setRuns(prev => prev.filter(r => !selectedIds.has(r.id)));
    setSelectedIds(new Set());
  }

  if (loading) return React.createElement('div', { style: { padding: t.space.lg, color: d.textMuted } }, 'Loading run history…');

  if (selectedRun) {
    const chartData = buildChartData(selectedRun.results);
    const outputIds = selectedRun.results ? Object.keys(selectedRun.results.timeSeries || {}) : [];
    const allVars = [
      ...((selectedRun.model_snapshot?.stocks) || []),
      ...((selectedRun.model_snapshot?.flows) || []),
      ...((selectedRun.model_snapshot?.auxiliaries) || []),
    ];
    const getName = id => allVars.find(v => v.id === id)?.name || id;
    const cfg = selectedRun.experiment_config || {};

  return React.createElement('div', { style: { padding: t.space.lg, maxWidth: '900px', margin: '0 auto' } },
      React.createElement('button', { onClick: () => { setSelectedRun(null); setReproduceResult(null); }, style: { background: 'none', border: 'none', cursor: 'pointer', color: d.accent, fontSize: t.fontSize.sm, marginBottom: t.space.lg } }, '← Back to history'),
      React.createElement('h3', { style: { margin: '0 0 8px', color: d.text } }, selectedRun.run_label || 'Run'),
      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: t.space.sm, marginBottom: t.space.md, fontSize: t.fontSize.xs } },
        React.createElement('span', null, React.createElement('strong', { style: { color: d.textMuted } }, 'Method: '), `${(cfg.integrationMethod || 'rk4').toUpperCase()}`),
        React.createElement('span', null, React.createElement('strong', { style: { color: d.textMuted } }, 'DT: '), String(cfg.dt ?? '—')),
        React.createElement('span', null, React.createElement('strong', { style: { color: d.textMuted } }, 'Stop time: '), String(cfg.stopTime ?? '—')),
        React.createElement('span', null, React.createElement('strong', { style: { color: d.textMuted } }, 'Seed: '), String(selectedRun.base_seed ?? '—')),
        React.createElement('span', null, React.createElement('strong', { style: { color: d.textMuted } }, 'Warmup: '), String(cfg.warmupPeriod ?? '0')),
        React.createElement('span', null, React.createElement('strong', { style: { color: d.textMuted } }, 'Stochastic: '), cfg.stochasticTerms ? 'Yes' : 'No'),
        React.createElement('span', null, React.createElement('strong', { style: { color: d.textMuted } }, 'Engine: '), `v${selectedRun.engine_version}`),
        selectedRun.model_version_label && React.createElement('span', null, React.createElement('strong', { style: { color: d.textMuted } }, 'Model version: '), selectedRun.model_version_label),
      ),
      React.createElement('p', { style: { fontSize: t.fontSize.xs, color: d.textMuted, marginBottom: t.space.md } }, `Run at: ${new Date(selectedRun.run_at).toLocaleString()}`),

      // Chart
      chartData.length > 0 && React.createElement(ResponsiveContainer, { width: '100%', height: 280 },
        React.createElement(LineChart, { data: chartData, margin: { top: 5, right: 20, bottom: 5, left: 0 } },
          React.createElement(CartesianGrid, { strokeDasharray: '3 3', stroke: d.chartGrid }),
          React.createElement(XAxis, { dataKey: 'time', stroke: d.textMuted, tick: { fontSize: 11, fill: d.textMuted }, label: model?.experimentDefaults?.timeUnit && model.experimentDefaults.timeUnit !== 'unitless' ? { value: `Time (${model.experimentDefaults.timeUnit})`, position: 'insideBottomRight', offset: -5, fontSize: 11, fill: d.textMuted } : undefined }),
          React.createElement(YAxis, { stroke: d.textMuted, tick: { fontSize: 11, fill: d.textMuted } }),
          React.createElement(Tooltip, { contentStyle: { fontSize: '12px', background: d.surfaceAlt, border: `1px solid ${d.border}`, color: d.text } }),
          React.createElement(Legend, { wrapperStyle: { fontSize: '12px', color: d.textMuted } }),
          ...outputIds.map((id, i) => React.createElement(Line, {
            key: id, type: 'monotone', dataKey: id, name: getName(id),
            stroke: t.chartColors[i % t.chartColors.length], strokeWidth: 2, dot: false,
          })),
        ),
      ),

      // Output variables
      React.createElement('div', { style: { marginTop: t.space.md, fontSize: t.fontSize.xs, color: d.textMuted } },
        'Output: ', outputIds.map(id => getName(id)).join(', ')),
      React.createElement('div', { style: { marginTop: t.space.xs, fontSize: t.fontSize.xs, color: d.textMuted } },
        `${selectedRun.results?.timeAxis?.length || 0} steps recorded`),

      // Model snapshot diff
      React.createElement('button', {
        onClick: () => setShowModelDiff(s => !s),
        style: { marginTop: t.space.md, padding: '7px 14px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.accent },
      }, showModelDiff ? 'Hide model changes' : 'Show model changes'),
      showModelDiff && (() => {
        const snap = selectedRun.model_snapshot;
        if (!snap) return React.createElement('p', { style: { fontSize: t.fontSize.xs, color: d.textMuted } }, 'No snapshot data available.');
        const cur = {
          stocks: (model.stocks || []).reduce((a, v) => { a[v.id] = v; return a; }, {}),
          flows: (model.flows || []).reduce((a, v) => { a[v.id] = v; return a; }, {}),
          auxiliaries: (model.auxiliaries || []).reduce((a, v) => { a[v.id] = v; return a; }, {}),
          constants: (model.constants || []).reduce((a, v) => { a[v.id] = v; return a; }, {}),
          tableFunctions: (model.tableFunctions || []).reduce((a, v) => { a[v.id] = v; return a; }, {}),
        };
        const sLists = { stocks: snap.stocks || [], flows: snap.flows || [], auxiliaries: snap.auxiliaries || [], constants: snap.constants || [], tableFunctions: snap.tableFunctions || [] };
        const added = [], removed = [], changed = [];
        for (const [type, list] of Object.entries(sLists)) {
          for (const v of list) {
            const curV = cur[type][v.id];
            if (!curV) removed.push({ type, name: v.name, id: v.id });
            else {
              const snapStr = JSON.stringify({ initialEquation: v.initialEquation, equation: v.equation, value: v.value });
              const curStr = JSON.stringify({ initialEquation: curV.initialEquation, equation: curV.equation, value: curV.value });
              if (snapStr !== curStr) changed.push({ type, name: v.name, id: v.id, was: v, now: curV });
            }
          }
        }
        for (const [type, list] of Object.entries(sLists)) {
          for (const v of Object.values(cur[type] || {})) {
            if (!list.find(x => x.id === v.id)) added.push({ type, name: v.name, id: v.id, value: v });
          }
        }
        const badge = (label, color) => React.createElement('span', { style: { fontSize: '10px', fontWeight: 600, color, border: `1px solid ${color}44`, borderRadius: 3, padding: '1px 6px', marginRight: '4px' } }, label);
        return React.createElement('div', { style: { marginTop: t.space.sm, padding: t.space.md, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.xs, display: 'flex', flexDirection: 'column', gap: t.space.sm } },
          added.length > 0 && React.createElement('div', null,
            React.createElement('div', { style: { fontWeight: t.fontWeight.semibold, color: d.success, marginBottom: '4px' } }, `Added (${added.length})`),
            ...added.map(v => React.createElement('div', { key: v.id }, badge('NEW', d.success), `${v.type.slice(0, -1)}: ${v.name}`)),
          ),
          removed.length > 0 && React.createElement('div', null,
            React.createElement('div', { style: { fontWeight: t.fontWeight.semibold, color: d.danger, marginBottom: '4px' } }, `Removed (${removed.length})`),
            ...removed.map(v => React.createElement('div', { key: v.id }, badge('DEL', d.danger), `${v.type.slice(0, -1)}: ${v.name}`)),
          ),
          changed.length > 0 && React.createElement('div', null,
            React.createElement('div', { style: { fontWeight: t.fontWeight.semibold, color: d.warning, marginBottom: '4px' } }, `Changed (${changed.length})`),
            ...changed.map(v => React.createElement('div', { key: v.id },
              badge('CHG', d.warning), `${v.type.slice(0, -1)}: ${v.name}`,
              React.createElement('span', { style: { color: d.danger, marginLeft: '4px' } }, `${v.was.initialEquation ?? v.was.equation ?? v.was.value ?? '?'}`),
              ' → ',
              React.createElement('span', { style: { color: d.success } }, `${v.now.initialEquation ?? v.now.equation ?? v.now.value ?? '?'}`),
            )),
          ),
          added.length === 0 && removed.length === 0 && changed.length === 0 && React.createElement('div', { style: { color: d.textMuted } }, 'No changes — current model matches the snapshot used for this run.'),
        );
      })(),

      // Reproduce
      React.createElement('button', {
        onClick: () => reproduceRun(selectedRun), disabled: reproducing,
        style: { marginTop: t.space.lg, padding: '7px 16px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.sm, color: d.text },
      }, reproducing ? 'Reproducing…' : 'Reproduce Run'),

      reproduceResult && React.createElement('div', {
        style: {
          marginTop: t.space.md, padding: t.space.md, borderRadius: t.radius.md,
          background: reproduceResult.ok ? d.success + '18' : d.danger + '18',
          border: `1px solid ${reproduceResult.ok ? d.success : d.danger}`,
          fontSize: t.fontSize.sm, color: reproduceResult.ok ? d.success : d.danger,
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

  return React.createElement('div', { style: { flex: 1, padding: `${t.space.lg} 48px`, maxWidth: '1400px', margin: '0 auto', overflowY: 'auto' } },
    React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: t.space.md } },
      React.createElement('h3', { style: { margin: 0, fontSize: t.fontSize.lg, color: d.text } }, `Run History (${runs.length})`),
      selectedIds.size > 0 && React.createElement('button', {
        onClick: deleteSelected,
        style: { padding: '7px 14px', border: `1px solid ${d.danger}`, borderRadius: t.radius.md, background: d.danger + '14', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.danger, fontWeight: t.fontWeight.semibold },
      }, `Delete ${selectedIds.size} selected`),
    ),
    runs.length > 1 && React.createElement('div', { style: { display: 'flex', gap: t.space.sm, marginBottom: t.space.md } },
      React.createElement('input', {
        type: 'text', value: filter, placeholder: 'Filter by label, seed, method…',
        onChange: e => setFilter(e.target.value),
        style: { flex: 1, padding: '7px 10px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, color: d.text, outline: 'none' },
      }),
    ),
    runs.length === 0
      ? React.createElement('p', { style: { color: d.textMuted, fontSize: t.fontSize.sm } }, 'No runs yet. Run the model to see results here.')
      : React.createElement('div', null,
        filtered.length === 0 && React.createElement('p', { style: { color: d.textMuted, fontSize: t.fontSize.sm } }, 'No runs match the filter.'),
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm, padding: '8px 0', borderBottom: `1px solid ${d.border}`, fontSize: t.fontSize.xs, color: d.textMuted } },
          React.createElement('label', { style: { display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' } },
            React.createElement('input', {
              type: 'checkbox',
              checked: filtered.length > 0 && selectedIds.size === filtered.length,
              onChange: toggleSelectAll,
            }),
            'Select all',
          ),
        ),
        ...filtered.map(run => {
          const cfg = run.experiment_config || {};
          return React.createElement('div', {
            key: run.id,
            style: { display: 'flex', flexWrap: 'wrap', gap: t.space.sm, alignItems: 'center', padding: '10px 0', borderBottom: `1px solid ${d.border}22` },
          },
            React.createElement('input', {
              type: 'checkbox', checked: selectedIds.has(run.id),
              onChange: () => toggleSelect(run.id),
            }),
            React.createElement('div', { style: { flex: '1 1 180px', minWidth: 0 } },
              React.createElement('div', { style: { fontWeight: t.fontWeight.medium, fontSize: t.fontSize.sm, color: d.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, run.run_label || 'Untitled run'),
              React.createElement('div', { style: { fontSize: t.fontSize.xs, color: d.textMuted } },
                `${(cfg.integrationMethod || 'rk4').toUpperCase()} · DT=${cfg.dt} · Seed: ${run.base_seed} · ${relativeTime(run.run_at)}`),
            ),
            React.createElement('button', {
              onClick: () => viewRun(run.id),
              style: { padding: '6px 12px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.accent },
            }, 'View'),
          );
        }),
      ),
  );
}
