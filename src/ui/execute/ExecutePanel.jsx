import React, { useState, useRef, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { useSimulation } from './useSimulation.js';
import ValidationPanel from '../shared/ValidationPanel.jsx';
import ResultsTable from './ResultsTable.jsx';
import { createRun } from '../../db/models.js';
import { applyOverrides, listOverridableVariables } from '../../engine/applyOverrides.js';
import { computeSliderRange } from './sliderUtils.js';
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

// Live-parameter-slider panel — an additional, isolated simulation workflow
// for "what if" exploration during Run without committing changes to the model
// or polluting run history. See the project roadmap for the design discussion.
function LiveParameterSliders({ model }) {
  const { C: d } = useTheme();
  const params = listOverridableVariables(model).filter(p => p.kind === 'Constant');
  const [overrides, setOverrides] = useState(() => Object.fromEntries(params.map(p => [p.id, p.value])));
  const { run, cancel, status, result, error } = useSimulation();
  const debounceRef = useRef(null);
  const snapshotRef = useRef(null);

  useEffect(() => {
    if (params.length === 0) return;
    const snapshot = applyOverrides(model, overrides).model;
    snapshotRef.current = snapshot;
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const ed = model.experimentDefaults || {};
      const config = {
        stopTime: ed.stopTime || 100, dt: ed.dt || 0.25,
        integrationMethod: ed.integrationMethod || 'rk4',
        warmupPeriod: ed.warmupPeriod || 0,
        seed: ed.seed !== null && ed.seed !== undefined ? ed.seed : Math.floor(Math.random() * 2147483647),
        stochasticTerms: !!ed.stochasticTerms,
        outputVariables: ed.outputVariables || [],
      };
      run(snapshot, config);
    }, 300);
    return () => clearTimeout(debounceRef.current);
  }, [overrides]);

  if (params.length === 0) return null;

  const seriesList = result ? expandSeries(result, model) : [];
  const chartData = result ? buildChartData(result, seriesList) : [];

  return React.createElement('div', { style: { maxWidth: '900px', margin: `${t.space.xl} auto 0`, borderTop: `1px solid ${d.border}`, paddingTop: t.space.lg } },
    React.createElement('div', { style: { fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: t.space.md, textTransform: 'uppercase', letterSpacing: '0.06em' } }, 'Live Parameter Sliders'),
    params.map(p => {
      const range = computeSliderRange(p);
      const val = overrides[p.id] ?? p.value;
      return React.createElement('div', { key: p.id, style: { marginBottom: t.space.md } },
        React.createElement('label', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm, fontSize: t.fontSize.sm, color: d.text } },
          React.createElement('span', { style: { minWidth: '120px', fontWeight: t.fontWeight.medium } }, p.name),
          React.createElement('input', {
            type: 'range', min: range.min, max: range.max, step: (range.max - range.min) / 100,
            value: val,
            onChange: e => setOverrides(o => ({ ...o, [p.id]: Number(e.target.value) })),
            style: { flex: 1 },
          }),
          React.createElement('span', { style: { minWidth: '60px', textAlign: 'right', fontFamily: t.fontMono, fontSize: t.fontSize.xs } }, Number(val).toFixed(3)),
        ),
      );
    }),
    status === 'error' && React.createElement('p', { style: { color: d.danger, fontSize: t.fontSize.xs } }, `Error: ${error}`),
    status === 'complete' && chartData.length > 0 && React.createElement('div', { style: { marginTop: t.space.sm } },
      React.createElement(ResponsiveContainer, { width: '100%', height: 180 },
        React.createElement(LineChart, { data: chartData, margin: { top: 5, right: 20, bottom: 5, left: 0 } },
          React.createElement(CartesianGrid, { strokeDasharray: '3 3', stroke: d.chartGrid }),
          React.createElement(XAxis, { dataKey: 'time', stroke: d.textMuted, tick: { fontSize: 10, fill: d.textMuted }, label: { value: (model.experimentDefaults?.timeUnit && model.experimentDefaults.timeUnit !== 'unitless') ? `Time (${model.experimentDefaults.timeUnit})` : 'Time', position: 'insideBottomRight', offset: -3, fontSize: 10, fill: d.textMuted } }),
          React.createElement(YAxis, { stroke: d.textMuted, tick: { fontSize: 10, fill: d.textMuted }, width: 40 }),
          ...seriesList.map((s, i) => React.createElement(Line, {
            key: s.key, type: 'monotone', dataKey: s.key, name: s.label,
            stroke: t.chartColors[i % t.chartColors.length], dot: false,
          })),
        ),
      ),
    ),
  );
}

export default function ExecutePanel({ model, validationErrors = [], userId, onResult, simulationResult }) {
  const { C: d } = useTheme();
  const { run, cancel, status, result, error } = useSimulation();
  const [resolvedSeed, setResolvedSeed] = useState(null);
  const [snapshotRef, setSnapshotRef] = useState(null);
  const [view, setView] = useState('Overlay'); // 'Overlay' | 'Per variable' | 'Table'
  const [showSettings, setShowSettings] = useState(false);
  const [showGoals, setShowGoals] = useState(false);

  // Show existing result immediately (from Draw replay or a previous run)
  // without requiring the user to click Run again. A new Run replaces it.
  const displayResult = result || simulationResult;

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

  const seriesList = expandSeries(displayResult, model);
  const chartData = buildChartData(displayResult, seriesList);
  const hasData = chartData.length > 0 && seriesList.length > 0;
  const showResults = status === 'complete' || (simulationResult && !result);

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
      React.createElement('button', {
        onClick: () => setShowSettings(s => !s),
        style: { padding: '7px 12px', minHeight: '32px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: showSettings ? d.accent : 'none', color: showSettings ? d.accentText : d.textMuted, cursor: 'pointer', fontSize: t.fontSize.xs },
      }, '⚙ Settings'),
      React.createElement('button', {
        onClick: () => setShowGoals(s => !s),
        style: { padding: '7px 12px', minHeight: '32px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: showGoals ? d.accent : 'none', color: showGoals ? d.accentText : d.textMuted, cursor: 'pointer', fontSize: t.fontSize.xs },
      }, '🎯 Goals'),
      resolvedSeed !== null && React.createElement('span', { style: { fontSize: t.fontSize.xs, color: d.textMuted } }, `Seed: ${resolvedSeed}`),
      showResults && hasData && React.createElement('div', { style: { display: 'flex', gap: '2px', marginLeft: 'auto' } },
        ...['Overlay', 'Per variable', 'Table'].map(v => React.createElement('button', {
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

    // Settings inline section
    showSettings && React.createElement('div', { style: { maxWidth: '900px', margin: '0 auto 16px', padding: t.space.md, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md } },
      (() => {
        const ed = model.experimentDefaults || {};
        function update(patch) { onChange({ ...model, experimentDefaults: { ...ed, ...patch } }); }
        return React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: t.space.md } },
          React.createElement('label', { style: { fontSize: t.fontSize.xs, color: d.textMuted } }, 'Stop time',
            React.createElement('input', { type: 'number', min: 1, value: ed.stopTime ?? '', onChange: e => update({ stopTime: Number(e.target.value) }), style: { display: 'block', width: '100%', marginTop: '2px', padding: '5px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm } }),
          ),
          React.createElement('label', { style: { fontSize: t.fontSize.xs, color: d.textMuted } }, 'DT',
            React.createElement('input', { type: 'number', step: '0.001', min: '0.001', value: ed.dt ?? '', onChange: e => update({ dt: Number(e.target.value) }), style: { display: 'block', width: '100%', marginTop: '2px', padding: '5px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm } }),
          ),
          React.createElement('label', { style: { fontSize: t.fontSize.xs, color: d.textMuted } }, 'Method',
            React.createElement('select', { value: ed.integrationMethod || 'rk4', onChange: e => update({ integrationMethod: e.target.value }), style: { display: 'block', width: '100%', marginTop: '2px', padding: '5px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm } },
              React.createElement('option', { value: 'rk4' }, 'RK4'),
              React.createElement('option', { value: 'euler' }, 'Euler'),
            ),
          ),
          React.createElement('label', { style: { fontSize: t.fontSize.xs, color: d.textMuted } }, 'Time unit',
            React.createElement('select', { value: ed.timeUnit || 'unitless', onChange: e => update({ timeUnit: e.target.value }), style: { display: 'block', width: '100%', marginTop: '2px', padding: '5px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm } },
              React.createElement('option', { value: 'unitless' }, 'Unitless'),
              React.createElement('option', { value: 'seconds' }, 'Seconds'),
              React.createElement('option', { value: 'days' }, 'Days'),
              React.createElement('option', { value: 'weeks' }, 'Weeks'),
              React.createElement('option', { value: 'months' }, 'Months'),
              React.createElement('option', { value: 'years' }, 'Years'),
            ),
          ),
          React.createElement('label', { style: { fontSize: t.fontSize.xs, color: d.textMuted } }, 'Warmup',
            React.createElement('input', { type: 'number', min: 0, value: ed.warmupPeriod ?? '', onChange: e => update({ warmupPeriod: Number(e.target.value) }), style: { display: 'block', width: '100%', marginTop: '2px', padding: '5px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm } }),
          ),
          React.createElement('label', { style: { fontSize: t.fontSize.xs, color: d.textMuted } }, 'Seed',
            React.createElement('input', { type: 'number', step: '1', value: ed.seed ?? '', placeholder: 'Random', onChange: e => update({ seed: e.target.value === '' ? null : Number(e.target.value) }), style: { display: 'block', width: '100%', marginTop: '2px', padding: '5px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm } }),
          ),
          React.createElement('label', { style: { display: 'flex', alignItems: 'center', gap: t.space.xs, fontSize: t.fontSize.xs, color: d.textMuted, cursor: 'pointer' } },
            React.createElement('input', { type: 'checkbox', checked: !!ed.stochasticTerms, onChange: e => update({ stochasticTerms: e.target.checked }) }),
            'Stochastic terms',
          ),
        );
      })(),
    ),

    // Goals inline section
    showGoals && React.createElement('div', { style: { maxWidth: '900px', margin: '0 auto 16px', padding: t.space.md, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md } },
      (() => {
        const goals = model.goals || [];
        const stockVars = model.stocks || [];
        const allVars = [...stockVars, ...(model.flows || []), ...(model.auxiliaries || [])];
        function updateGoal(id, patch) { onChange({ ...model, goals: goals.map(g => g.id === id ? { ...g, ...patch } : g) }); }
        function addGoal() {
          const id = `g_${Date.now()}`;
          onChange({ ...model, goals: [...goals, { id, label: 'New Goal', metric: 'stock final value', variableId: null, operator: '<', target: 0 }] });
        }
        function deleteGoal(id) { onChange({ ...model, goals: goals.filter(g => g.id !== id) }); }
        return React.createElement('div', null,
          React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: t.space.sm } },
            React.createElement('span', { style: { fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted } }, `Goals (${goals.length})`),
            React.createElement('button', { onClick: addGoal, style: { padding: '3px 8px', fontSize: t.fontSize.xs, color: d.accent, background: 'none', border: `1px solid ${d.accent}44`, borderRadius: t.radius.sm, cursor: 'pointer' } }, '+ Add goal'),
          ),
          goals.length === 0 && React.createElement('p', { style: { fontSize: t.fontSize.xs, color: d.textMuted } }, 'No goals defined. Goals let you check whether a variable stays within a target range.'),
          goals.length > 0 && React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: t.space.sm } },
            ...goals.map(g => {
              const varsForMetric = g.metric?.startsWith('stock') ? stockVars : allVars;
              return React.createElement('div', { key: g.id, style: { display: 'flex', alignItems: 'center', gap: t.space.sm, background: d.bg, padding: '6px 10px', borderRadius: t.radius.sm, border: `1px solid ${d.border}` } },
                React.createElement('input', { type: 'text', value: g.label || '', placeholder: 'Label', onChange: e => updateGoal(g.id, { label: e.target.value }), style: { width: '100px', padding: '4px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs } }),
                React.createElement('select', { value: g.metric || 'stock final value', onChange: e => updateGoal(g.id, { metric: e.target.value, variableId: null }), style: { padding: '4px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs } },
                  React.createElement('option', { value: 'stock final value' }, 'Stock final'),
                  React.createElement('option', { value: 'stock mean' }, 'Stock mean'),
                  React.createElement('option', { value: 'stock peak' }, 'Stock peak'),
                  React.createElement('option', { value: 'flow mean' }, 'Flow mean'),
                  React.createElement('option', { value: 'auxiliary final' }, 'Aux final'),
                ),
                React.createElement('select', { value: g.variableId || '', onChange: e => updateGoal(g.id, { variableId: e.target.value || null }), style: { padding: '4px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs } },
                  React.createElement('option', { value: '' }, 'Select…'),
                  ...varsForMetric.map(v => React.createElement('option', { key: v.id, value: v.id }, v.name)),
                ),
                React.createElement('select', { value: g.operator || '<', onChange: e => updateGoal(g.id, { operator: e.target.value }), style: { padding: '4px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs } },
                  React.createElement('option', { value: '<' }, '<'),
                  React.createElement('option', { value: '<=' }, '<='),
                  React.createElement('option', { value: '>' }, '>'),
                  React.createElement('option', { value: '>=' }, '>='),
                  React.createElement('option', { value: '=' }, '='),
                ),
                React.createElement('input', { type: 'number', step: 'any', value: g.target ?? 0, onChange: e => updateGoal(g.id, { target: Number(e.target.value) }), style: { width: '70px', padding: '4px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs } }),
                React.createElement('button', { onClick: () => deleteGoal(g.id), style: { background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '12px', padding: 0, lineHeight: 1 } }, '×'),
              );
            }),
          ),
        );
      })(),
    ),

    // Chart / Table
    showResults && React.createElement('div', { style: { maxWidth: '900px', margin: '0 auto' } },
      !hasData
        ? React.createElement('p', { style: { color: d.textMuted, fontSize: t.fontSize.sm } },
          'No output variables declared. Go to Experiment tab and declare at least one output.')
        : view === 'Overlay'
          ? React.createElement(ResponsiveContainer, { width: '100%', height: 320 },
            React.createElement(LineChart, { data: chartData, margin: { top: 5, right: 20, bottom: 5, left: 0 } },
              React.createElement(CartesianGrid, { strokeDasharray: '3 3', stroke: d.chartGrid }),
              React.createElement(XAxis, { dataKey: 'time', stroke: d.textMuted, tick: { fontSize: 11, fill: d.textMuted }, label: { value: (model.experimentDefaults?.timeUnit && model.experimentDefaults.timeUnit !== 'unitless') ? `Time (${model.experimentDefaults.timeUnit})` : 'Time', position: 'insideBottomRight', offset: -5, fontSize: 11, fill: d.textMuted } }),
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
          : view === 'Per variable'
            ? React.createElement('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: t.space.md } },
              ...seriesList.map((s, i) => {
                const style = lineStyle(s.id, model);
                const seriesData = chartData.map(row => ({ time: row.time, [s.key]: row[s.key] }));
                return React.createElement('div', { key: s.key, style: { background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: t.space.sm } },
                  React.createElement('div', { style: { fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: '4px' } }, s.label),
                  React.createElement(ResponsiveContainer, { width: '100%', height: 120 },
                    React.createElement(LineChart, { data: seriesData, margin: { top: 5, right: 5, bottom: 5, left: 0 } },
                      React.createElement(CartesianGrid, { strokeDasharray: '3 3', stroke: d.chartGrid }),
                      React.createElement(XAxis, { dataKey: 'time', stroke: d.textMuted, tick: { fontSize: 10, fill: d.textMuted }, label: { value: (model.experimentDefaults?.timeUnit && model.experimentDefaults.timeUnit !== 'unitless') ? `Time (${model.experimentDefaults.timeUnit})` : 'Time', position: 'insideBottomRight', offset: -3, fontSize: 10, fill: d.textMuted } }),
                      React.createElement(YAxis, { stroke: d.textMuted, tick: { fontSize: 10, fill: d.textMuted }, width: 40 }),
                      React.createElement(Line, { type: 'monotone', dataKey: s.key, stroke: t.chartColors[i % t.chartColors.length], strokeWidth: style.strokeWidth, strokeDasharray: style.strokeDasharray, dot: false }),
                    ),
                  ),
                );
              }),
            )
            : React.createElement(ResultsTable, { result: displayResult, model }),
      displayResult && React.createElement('p', { style: { fontSize: t.fontSize.xs, color: d.textMuted, marginTop: t.space.sm } },
        `${displayResult.meta?.integrationMethod?.toUpperCase()} · DT=${displayResult.meta?.dt} · ${displayResult.meta?.stepsRecorded} steps · Seed: ${displayResult.meta?.seed} · ${displayResult.meta?.wallClockMs}ms`),
    ),
    React.createElement(LiveParameterSliders, { model }),
  );
}
