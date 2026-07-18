import React, { useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { useSimulation } from './useSimulation.js';
import ValidationPanel from '../shared/ValidationPanel.jsx';
import ResultsTable from './ResultsTable.jsx';
import { createRun } from '../../db/models.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

const ENGINE_VERSION = typeof import.meta !== 'undefined' && import.meta.env
  ? (import.meta.env.VITE_ENGINE_VERSION || '0.1.0')
  : '0.1.0';

function findVar(id, model) {
  const all = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || [])];
  return all.find(v => v.id === id);
}

function lineStyle(id, model) {
  if ((model.stocks || []).find(s => s.id === id)) return { strokeWidth: 2, strokeDasharray: undefined };
  if ((model.flows || []).find(f => f.id === id)) return { strokeWidth: 1.5, strokeDasharray: '5 3' };
  return { strokeWidth: 1.5, strokeDasharray: '2 2' };
}

// Subscripted (array) outputs record one value-per-element per time step
// (see docs/decisions/ADR-004-subscripts.md) — expand each into its own
// chart series "Var[Element]" rather than the single "Var" series a scalar
// output gets.
function expandSeries(result, model) {
  if (!result) return [];
  const ranges = Object.fromEntries((model.subscriptRanges || []).map(r => [r.id, r]));
  const series = [];
  for (const id of Object.keys(result.timeSeries)) {
    const v = findVar(id, model);
    if (v?.subscript && ranges[v.subscript]) {
      for (const element of ranges[v.subscript].elements) {
        series.push({ key: `${id}::${element}`, id, element, label: `${v.name}[${element}]` });
      }
    } else {
      series.push({ key: id, id, element: null, label: v?.name || id });
    }
  }
  return series;
}

function buildChartData(result, seriesList) {
  if (!result || !result.timeAxis) return [];
  return result.timeAxis.map((t, i) => {
    const row = { time: Math.round(t * 1000) / 1000 };
    for (const s of seriesList) {
      const raw = result.timeSeries[s.id][i];
      const v = s.element !== null ? raw?.[s.element] : raw;
      row[s.key] = typeof v === 'number' ? Math.round(v * 10000) / 10000 : null;
    }
    return row;
  });
}

export default function ExecutePanel({ model, validationErrors = [], userId, onResult }) {
  const { C: d } = useTheme();
  const { run, cancel, status, result, error } = useSimulation();
  const [resolvedSeed, setResolvedSeed] = useState(null);
  const [snapshotRef, setSnapshotRef] = useState(null);
  const [view, setView] = useState('chart'); // 'chart' | 'table'

  async function handleRun() {
    const ed = model.experimentDefaults || {};
    const seed = ed.seed !== null && ed.seed !== undefined
      ? ed.seed
      : Math.floor(Math.random() * 2147483647);
    setResolvedSeed(seed);

    const snapshot = JSON.parse(JSON.stringify(model));
    setSnapshotRef(snapshot);

    const config = {
      stopTime: ed.stopTime || 100,
      dt: ed.dt || 0.25,
      integrationMethod: ed.integrationMethod || 'rk4',
      warmupPeriod: ed.warmupPeriod || 0,
      seed,
      stochasticTerms: !!ed.stochasticTerms,
      outputVariables: ed.outputVariables || [],
    };

    run(snapshot, config);
  }

  // Surface the latest completed result to the parent (e.g. for AI Insights).
  React.useEffect(() => {
    if (status === 'complete' && result) onResult?.(result);
  }, [status]);

  // Write run record when complete
  React.useEffect(() => {
    if (status === 'complete' && result && snapshotRef && userId) {
      const ed = snapshotRef.experimentDefaults || {};
      const runLabel = `${snapshotRef.name || 'Model'} — ${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} — ${resolvedSeed}`;
      const runRecord = {
        model_id: snapshotRef.id,
        user_id: userId,
        model_snapshot: snapshotRef,
        engine_version: ENGINE_VERSION,
        prng_algorithm: 'mulberry32',
        base_seed: resolvedSeed,
        experiment_config: {
          stopTime: ed.stopTime,
          dt: ed.dt,
          integrationMethod: ed.integrationMethod,
          warmupPeriod: ed.warmupPeriod,
          stochasticTerms: ed.stochasticTerms,
          outputVariables: ed.outputVariables || [],
        },
        results: result,
        run_label: runLabel,
        notes: '',
      };
      createRun(runRecord).then(({ error: err }) => {
        if (err) console.error('Failed to write run record:', err);
      });
    }
  }, [status]);

  const seriesList = expandSeries(result, model);
  const chartData = buildChartData(result, seriesList);
  const hasData = chartData.length > 0 && seriesList.length > 0;

  return React.createElement('div', { style: { padding: t.space.lg, fontFamily: t.fontFamily } },
    // Controls
    React.createElement('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.lg, marginBottom: t.space.lg } },
      React.createElement('button', {
        onClick: status === 'running' ? cancel : handleRun,
        disabled: validationErrors.length > 0 && status !== 'running',
        title: validationErrors.length > 0 ? 'Fix validation errors before running.' : undefined,
        style: {
          padding: '9px 20px', background: status === 'running' ? d.danger : d.accent,
          color: status === 'running' ? '#fff' : d.accentText, border: 'none', borderRadius: t.radius.md, cursor: 'pointer',
          fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.base,
          opacity: validationErrors.length > 0 && status !== 'running' ? 0.5 : 1,
        },
      }, status === 'running' ? '⏹ Running…' : '▶ Run'),
      React.createElement(ValidationPanel, { errors: validationErrors, warnings: [], compact: true }),
      resolvedSeed !== null && React.createElement('span', { style: { fontSize: t.fontSize.xs, color: d.textMuted } }, `Seed: ${resolvedSeed}`),
      status === 'complete' && hasData && React.createElement('div', { style: { display: 'flex', gap: '2px', marginLeft: 'auto' } },
        ...['chart', 'table'].map(v => React.createElement('button', {
          key: v, onClick: () => setView(v),
          style: {
            padding: '7px 12px', minHeight: '32px', border: `1px solid ${d.border}`, borderRadius: t.radius.md,
            background: view === v ? d.accent : 'none', color: view === v ? d.accentText : d.textMuted,
            cursor: 'pointer', fontSize: t.fontSize.xs, textTransform: 'capitalize',
          },
        }, v)),
      ),
    ),

    // Error banner
    status === 'error' && React.createElement('div', {
      role: 'alert', style: { background: d.danger + '18', border: `1px solid ${d.danger}`, borderRadius: t.radius.md, padding: t.space.md, marginBottom: t.space.lg, fontSize: t.fontSize.sm, color: d.danger },
    }, `Simulation error: ${error}`),

    // Chart / Table
    status === 'complete' && React.createElement('div', null,
      !hasData
        ? React.createElement('p', { style: { color: d.textMuted, fontSize: t.fontSize.sm } },
          'No output variables declared. Go to Experiment tab and declare at least one output.')
        : view === 'chart'
          ? React.createElement(ResponsiveContainer, { width: '100%', height: 320 },
            React.createElement(LineChart, { data: chartData, margin: { top: 5, right: 20, bottom: 5, left: 0 } },
              React.createElement(CartesianGrid, { strokeDasharray: '3 3', stroke: d.chartGrid }),
              React.createElement(XAxis, { dataKey: 'time', stroke: d.textMuted, tick: { fontSize: 11, fill: d.textMuted }, label: { value: 'Time', position: 'insideBottomRight', offset: -5, fontSize: 11, fill: d.textMuted } }),
              React.createElement(YAxis, { stroke: d.textMuted, tick: { fontSize: 11, fill: d.textMuted } }),
              React.createElement(Tooltip, { contentStyle: { fontSize: '12px', background: d.surfaceAlt, border: `1px solid ${d.border}`, color: d.text } }),
              React.createElement(Legend, { wrapperStyle: { fontSize: '12px', color: d.textMuted } }),
              ...seriesList.map((s, i) => {
                const style = lineStyle(s.id, model);
                return React.createElement(Line, {
                  key: s.key, type: 'monotone', dataKey: s.key,
                  name: s.label,
                  stroke: t.chartColors[i % t.chartColors.length],
                  strokeWidth: style.strokeWidth,
                  strokeDasharray: style.strokeDasharray,
                  dot: false,
                });
              }),
            ),
          )
          : React.createElement(ResultsTable, { result, model }),
      result && React.createElement('p', { style: { fontSize: t.fontSize.xs, color: d.textMuted, marginTop: t.space.sm } },
        `${result.meta?.integrationMethod?.toUpperCase()} · DT=${result.meta?.dt} · ${result.meta?.stepsRecorded} steps · Seed: ${result.meta?.seed} · ${result.meta?.wallClockMs}ms`),
    ),
  );
}
