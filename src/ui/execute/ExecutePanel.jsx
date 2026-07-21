import React, { useState, useRef, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { useSimulation } from './useSimulation.js';
import ValidationPanel from '../shared/ValidationPanel.jsx';
import ResultsTable from './ResultsTable.jsx';
import TimeScrubber from './TimeScrubber.jsx';
import VisualDesigner from '../visual-designer/VisualDesigner.jsx';
import { createRun, createScenario } from '../../db/models.js';
import { applyOverrides, listOverridableVariables } from '../../engine/applyOverrides.js';
import { computeSliderRange } from './sliderUtils.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { useMediaQuery } from '../shared/useMediaQuery.js';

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

// Pure function: evaluate goal conditions against simulation results
function evaluateGoals(goals, result, model) {
  if (!goals || !result) return [];
  return goals.map(g => {
    const series = result.timeSeries[g.variableId];
    if (!series || series.length === 0) return { ...g, actual: null, pass: false, evaluated: false };
    let actual;
    if (g.metric === 'stock final value' || g.metric === 'auxiliary final') actual = series.at(-1);
    else if (g.metric === 'stock mean' || g.metric === 'flow mean') actual = series.reduce((a, b) => a + b, 0) / series.length;
    else if (g.metric === 'stock peak') actual = Math.max(...series);
    else actual = series.at(-1);
    try { const pass = Function('a', `return a ${g.operator} ${g.target}`)(actual); return { ...g, actual, pass, evaluated: true }; }
    catch { return { ...g, actual, pass: false, evaluated: true }; }
  });
}

// ── Live parameter sliders (now feeds into the main simulation pipeline) ─
function LiveParameterSliders({ model, onRunWithOverrides }) {
  const { C: d } = useTheme();
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);
  const params = listOverridableVariables(model).filter(p => p.kind === 'Constant');
  const [overrides, setOverrides] = useState(() => Object.fromEntries(params.map(p => [p.id, p.value])));
  const debounceRef = useRef(null);

  useEffect(() => {
    if (params.length === 0 || !onRunWithOverrides) return;
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => onRunWithOverrides(overrides), 300);
    return () => clearTimeout(debounceRef.current);
  }, [overrides]);

  if (params.length === 0) return null;

  return React.createElement('div', { style: { maxWidth: '900px', margin: `${t.space.xl} auto 0`, borderTop: `1px solid ${d.border}`, paddingTop: t.space.lg } },
    React.createElement('div', { style: { fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: t.space.sm, textTransform: 'uppercase', letterSpacing: '0.06em' } }, 'Live Parameter Sliders'),
    React.createElement('p', { style: { fontSize: '11px', color: d.textMuted, marginBottom: t.space.md, lineHeight: 1.4 } }, 'Adjust parameters to preview — click "💾 Save this run" to keep a result.'),
    params.map(p => {
      const isBool = (model.constants || []).find(c => c.id === p.id)?.isBoolean;
      if (isBool) {
        const boolVal = overrides[p.id] ?? p.value ?? 0;
        return React.createElement('div', { key: p.id, style: { marginBottom: t.space.md } },
          React.createElement('label', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm, fontSize: t.fontSize.sm, color: d.text } },
            React.createElement('span', { style: { minWidth: isMobile ? '60px' : '120px', fontWeight: t.fontWeight.medium } }, p.name),
            React.createElement('label', { style: { display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' } },
              React.createElement('input', {
                type: 'checkbox', checked: !!boolVal,
                onChange: e => setOverrides(o => ({ ...o, [p.id]: e.target.checked ? 1 : 0 })),
              }),
              React.createElement('span', { style: { fontSize: t.fontSize.xs, color: boolVal ? d.success : d.textMuted, fontWeight: t.fontWeight.semibold } }, boolVal ? 'ON' : 'OFF'),
            ),
          ),
        );
      }
      const range = computeSliderRange(p);
      const val = overrides[p.id] ?? p.value;
      const displayVal = (model.constants || []).find(c => c.id === p.id)?.displayAsPercent ? `${(val * 100).toFixed(1)}%` : Number(val).toFixed(3);
      return React.createElement('div', { key: p.id, style: { marginBottom: t.space.md } },
        React.createElement('label', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm, fontSize: t.fontSize.sm, color: d.text } },
          React.createElement('span', { style: { minWidth: isMobile ? '60px' : '120px', fontWeight: t.fontWeight.medium } }, p.name),
          React.createElement('input', {
            type: 'range', min: range.min, max: range.max, step: (range.max - range.min) / 100,
            value: val,
            onChange: e => setOverrides(o => ({ ...o, [p.id]: Number(e.target.value) })),
            style: { flex: 1 },
          }),
          React.createElement('span', { style: { minWidth: '60px', textAlign: 'right', fontFamily: t.fontMono, fontSize: t.fontSize.xs } }, displayVal),
        ),
      );
    }),
  );
}

export default function ExecutePanel({ model, validationErrors = [], userId, onResult, simulationResult, onChange }) {
  const { C: d } = useTheme();
  const { run, cancel, status, result, error } = useSimulation();
  const [resolvedSeed, setResolvedSeed] = useState(null);
  const [snapshotRef, setSnapshotRef] = useState(null);
  const [view, setView] = useState('Overlay'); // 'Overlay' | 'Per variable' | 'Table' | 'Flow'
  const [showSettings, setShowSettings] = useState(false);
  const [showGoals, setShowGoals] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);
  const isSliderRun = useRef(false);
  const sliderOverridesRef = useRef(null); // stores current slider overrides for scenario save
  const baselineRef = useRef(null); // stores the last non-slider run for comparison
  const [showBaseline, setShowBaseline] = useState(false);
  const [runSaved, setRunSaved] = useState(null); // null | 'saved' | 'prompt'
  const [scrubIndex, setScrubIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showSparklines, setShowSparklines] = useState(false);

  const displayResult = result || simulationResult;

  // Reset scrub when a new result arrives
  useEffect(() => { if (displayResult) setScrubIndex(0); }, [displayResult]);

  async function handleRun(overrides) {
    const ed = model.experimentDefaults || {};
    const seed = ed.seed !== null && ed.seed !== undefined
      ? ed.seed
      : Math.floor(Math.random() * 2147483647);
    setResolvedSeed(seed);

    let snapshot = JSON.parse(JSON.stringify(model));
    if (overrides) {
      snapshot = applyOverrides(snapshot, overrides).model;
    }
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

    isSliderRun.current = !!overrides;
    if (overrides) sliderOverridesRef.current = overrides;
    run(snapshot, config);
  }

  // Surface the latest completed result to the parent
  useEffect(() => {
    if (status === 'complete' && result) onResult?.(result);
  }, [status]);

  // Save a slider-run result as a permanent run record and scenario (user-initiated)
  function saveSliderRun() {
    if (!displayResult || !snapshotRef || !userId) return;
    const ed = snapshotRef.experimentDefaults || {};
    const runLabel = `Slider — ${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} — ${resolvedSeed}`;
    // Save as scenario for comparison
    if (snapshotRef.id && sliderOverridesRef.current) {
      createScenario(snapshotRef.id, userId, `Slider ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`, sliderOverridesRef.current);
    }
    createRun({
      model_id: snapshotRef.id, user_id: userId,
      model_snapshot: snapshotRef, engine_version: ENGINE_VERSION,
      prng_algorithm: 'mulberry32', base_seed: resolvedSeed,
      experiment_config: {
        stopTime: ed.stopTime, dt: ed.dt,
        integrationMethod: ed.integrationMethod,
        warmupPeriod: ed.warmupPeriod,
        stochasticTerms: ed.stochasticTerms,
        outputVariables: ed.outputVariables || [],
      },
      results: displayResult, run_label: runLabel, notes: '',
    }).then(({ error: err }) => {
      if (err) console.error('Failed to save slider run:', err);
      else { setRunSaved('saved'); setTimeout(() => setRunSaved(null), 4000); }
    });
    setRunSaved('saved');
    setTimeout(() => setRunSaved(null), 4000);
  }

  // Write run record when complete (skip slider-triggered runs)
  useEffect(() => {
    if (status === 'complete' && result && snapshotRef && userId && !isSliderRun.current) {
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
          stopTime: ed.stopTime, dt: ed.dt,
          integrationMethod: ed.integrationMethod,
          warmupPeriod: ed.warmupPeriod,
          stochasticTerms: ed.stochasticTerms,
          outputVariables: ed.outputVariables || [],
        },
        results: result,
        run_label: runLabel,
        notes: '',
      };
      // Store baseline for comparison overlay
      baselineRef.current = result;
      createRun(runRecord).then(({ error: err }) => {
        if (err) console.error('Failed to write run record:', err);
        else { setRunSaved('saved'); setTimeout(() => setRunSaved(null), 4000); }
      });
    }
  }, [status]);

  const seriesList = expandSeries(displayResult, model);
  const chartData = buildChartData(displayResult, seriesList);
  const baselineSeries = baselineRef.current ? expandSeries(baselineRef.current, model) : [];
  const baselineChartData = baselineRef.current ? buildChartData(baselineRef.current, baselineSeries) : [];
  const hasData = chartData.length > 0 && seriesList.length > 0;
  // Merge baseline values into chart data for overlay comparison
  const combinedChartData = showBaseline && baselineChartData.length > 0
    ? chartData.map((row, i) => {
        const baseRow = baselineChartData[i] || {};
        const merged = { ...row };
        for (const k of Object.keys(baseRow)) {
          if (k !== 'time') merged[`baseline_${k}`] = baseRow[k];
        }
        return merged;
      })
    : chartData;
  const showResults = status === 'complete' || (simulationResult && !result);

  // Evaluate goals against the latest result
  const goalsEval = useRef([]);
  if (displayResult && model.goals) goalsEval.current = evaluateGoals(model.goals, displayResult, model);

  // View options — include Flow when a result exists
  const viewOptions = ['Overlay', 'Per variable', 'Table', 'Flow'];

  return React.createElement('div', { style: { padding: t.space.lg, fontFamily: t.fontFamily } },
    // Controls
    React.createElement('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.lg, marginBottom: t.space.lg } },
      React.createElement('button', {
        onClick: status === 'running' ? cancel : () => handleRun(),
        disabled: validationErrors.length > 0 && status !== 'running',
        title: validationErrors.length > 0 ? 'Fix validation errors before running.' : undefined,
        style: {
          padding: '9px 20px', background: status === 'running' ? d.danger : d.accent,
          color: status === 'running' ? '#fff' : d.accentText, border: 'none', borderRadius: t.radius.md, cursor: 'pointer',
          fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.base,
          opacity: validationErrors.length > 0 && status !== 'running' ? 0.5 : 1,
        },
      }, status === 'running' ? '⏹ Running…' : '▶ Run & Save'),
      React.createElement(ValidationPanel, { errors: validationErrors, warnings: [], compact: true }),
      isMobile
        ? React.createElement('div', { style: { position: 'relative', flexShrink: 0 } },
            React.createElement('button', {
              onClick: () => setShowMenu(m => !m),
              style: { padding: '7px 12px', minHeight: '32px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', color: d.textMuted, cursor: 'pointer', fontSize: t.fontSize.xs },
            }, '☰'),
            showMenu && React.createElement('div', { style: { position: 'absolute', top: '100%', left: 0, zIndex: 20, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, boxShadow: t.shadow.lg, padding: t.space.xs, display: 'flex', flexDirection: 'column', gap: '2px' } },
              React.createElement('button', {
                onClick: () => { setShowSettings(s => !s); setShowMenu(false); },
                style: { padding: '6px 12px', border: 'none', borderRadius: t.radius.sm, background: showSettings ? d.accent + '18' : 'none', color: showSettings ? d.accent : d.text, cursor: 'pointer', fontSize: t.fontSize.xs, textAlign: 'left' },
              }, '⚙ Settings'),
              React.createElement('button', {
                onClick: () => { setShowGoals(s => !s); setShowMenu(false); },
                style: { padding: '6px 12px', border: 'none', borderRadius: t.radius.sm, background: showGoals ? d.accent + '18' : 'none', color: showGoals ? d.accent : d.text, cursor: 'pointer', fontSize: t.fontSize.xs, textAlign: 'left' },
              }, '🎯 Goals'),
            ),
          )
        : React.createElement(React.Fragment, null,
            React.createElement('button', {
              onClick: () => setShowSettings(s => !s),
              style: { padding: '7px 12px', minHeight: '32px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: showSettings ? d.accent : 'none', color: showSettings ? d.accentText : d.textMuted, cursor: 'pointer', fontSize: t.fontSize.xs },
            }, '⚙ Settings'),
            React.createElement('button', {
              onClick: () => setShowGoals(s => !s),
              style: { padding: '7px 12px', minHeight: '32px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: showGoals ? d.accent : 'none', color: showGoals ? d.accentText : d.textMuted, cursor: 'pointer', fontSize: t.fontSize.xs },
            }, '🎯 Goals'),
          ),
      // Save prompt for slider runs
      isSliderRun.current && status === 'complete' && displayResult && React.createElement('button', {
        onClick: saveSliderRun,
        style: { padding: '7px 12px', minHeight: '32px', border: `1px solid ${d.accent}44`, borderRadius: t.radius.md, background: d.accent + '14', color: d.accent, cursor: 'pointer', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold },
      }, '💾 Save this run'),
      runSaved === 'saved' && React.createElement('span', { style: { fontSize: t.fontSize.xs, color: d.success, fontWeight: t.fontWeight.medium } }, '✓ Run saved'),
      resolvedSeed !== null && React.createElement('span', { style: { fontSize: t.fontSize.xs, color: d.textMuted } }, `Seed: ${resolvedSeed}`),
      baselineRef.current && React.createElement('label', {
        style: { display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', fontSize: '10px', color: d.textMuted },
      },
        React.createElement('input', {
          type: 'checkbox', checked: showBaseline, onChange: e => setShowBaseline(e.target.checked),
        }),
        'Baseline',
      ),
      showResults && hasData && React.createElement('div', { style: { display: 'flex', gap: '2px', marginLeft: 'auto' } },
        ...viewOptions.map(v => React.createElement('button', {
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
        const allOutputVars = [...(model.stocks||[]), ...(model.flows||[]), ...(model.auxiliaries||[])];
        const outputVars = ed.outputVariables || [];
        return React.createElement('div', null,
          React.createElement('div', { style: { display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: t.space.md } },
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
          ),
          React.createElement('div', { style: { marginTop: t.space.md, borderTop: `1px solid ${d.border}22`, paddingTop: t.space.md } },
            React.createElement('span', { style: { fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, display: 'block', marginBottom: t.space.xs } }, 'Output Variables'),
            React.createElement('p', { style: { fontSize: '10px', color: d.textMuted, marginBottom: t.space.sm } }, 'Only selected variables appear in charts and tables.'),
            React.createElement('div', { style: { display: 'flex', flexWrap: 'wrap', gap: t.space.xs } },
              ...allOutputVars.map(v => React.createElement('label', {
                key: v.id, style: { display: 'flex', alignItems: 'center', gap: '4px', fontSize: t.fontSize.xs, color: d.text, cursor: 'pointer', padding: '2px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: outputVars.includes(v.id) ? d.accent + '14' : 'transparent' },
              },
                React.createElement('input', {
                  type: 'checkbox',
                  checked: outputVars.includes(v.id),
                  onChange: e => {
                    const next = e.target.checked ? [...outputVars, v.id] : outputVars.filter(id => id !== v.id);
                    update({ outputVariables: next });
                  },
                }),
                `${v.name} (${(model.stocks||[]).includes(v) ? 'Stock' : (model.flows||[]).includes(v) ? 'Flow' : 'Aux'})`,
              )),
            ),
          ),
        );
      })(),
    ),

    // Goals inline section with evaluation results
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
          goals.length === 0 && React.createElement('p', { style: { fontSize: t.fontSize.xs, color: d.textMuted } }, 'No goals defined. Goals check whether a variable stays within a target range.'),
          goals.length > 0 && React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: t.space.sm } },
            ...goals.map(g => {
              const varsForMetric = g.metric?.startsWith('stock') ? stockVars : allVars;
              const ev = goalsEval.current.find(e => e.id === g.id);
              return React.createElement('div', { key: g.id, style: { display: 'flex', alignItems: 'center', gap: t.space.sm, background: d.bg, padding: '6px 10px', borderRadius: t.radius.sm, border: `1px solid ${d.border}` } },
                ev?.evaluated && React.createElement('span', { style: { fontSize: '12px', color: ev.pass ? d.success : d.danger, flexShrink: 0 } }, ev.pass ? '✓' : '✗'),
                React.createElement('input', { type: 'text', value: g.label || '', placeholder: 'Label', onChange: e => updateGoal(g.id, { label: e.target.value }), style: { width: '80px', padding: '4px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs } }),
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
                React.createElement('input', { type: 'number', step: 'any', value: g.target ?? 0, onChange: e => updateGoal(g.id, { target: Number(e.target.value) }), style: { width: '60px', padding: '4px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs } }),
                ev?.evaluated && React.createElement('span', { style: { fontSize: t.fontSize.xs, color: d.textMuted, minWidth: '60px', textAlign: 'right' } }, ev.actual != null ? ev.actual.toFixed(2) : ''),
                React.createElement('button', { onClick: () => deleteGoal(g.id), style: { background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '12px', padding: 0, lineHeight: 1 } }, '×'),
              );
            }),
          ),
        );
      })(),
    ),

    // Results: chart / per-variable / table / diagram
    showResults && React.createElement('div', { style: { maxWidth: view === 'Flow' ? '100%' : '900px', margin: '0 auto' } },
      view === 'Flow'
        ? React.createElement('div', { style: { display: 'flex', flexDirection: 'column', minHeight: '500px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, position: 'relative' } },
          React.createElement('div', { style: { flex: 1, minHeight: 0 } },
            React.createElement(VisualDesigner, {
              model, readOnly: true,
              simulationResult: displayResult,
              scrubIndex, showSparklines,
            }),
          ),
          // Floating time badge
          displayResult && React.createElement('div', {
            style: {
              position: 'absolute', top: '12px', right: '12px', zIndex: 20,
              background: d.surfaceAlt, border: `1px solid ${d.accent}44`,
              borderRadius: t.radius.md, padding: '6px 14px',
              fontSize: '15px', fontWeight: 'bold', color: d.accent,
              fontFamily: t.fontMono, boxShadow: t.shadow.sm, pointerEvents: 'none',
            },
          }, `t = ${Math.round((displayResult.timeAxis?.[scrubIndex] ?? 0) * 1000) / 1000}`),
          React.createElement(TimeScrubber, {
            result: displayResult, index: scrubIndex, onIndexChange: setScrubIndex,
            playing, onPlayingChange: setPlaying,
            showSparklines, onShowSparklinesChange: setShowSparklines,
          }),
        )
        : !hasData
          ? React.createElement('p', { style: { color: d.textMuted, fontSize: t.fontSize.sm } },
            'No output variables declared.')
          : view === 'Overlay'
            ? React.createElement(ResponsiveContainer, { width: '100%', height: 320 },
              React.createElement(LineChart, { data: combinedChartData, margin: { top: 5, right: 20, bottom: 5, left: 0 } },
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
                // Baseline overlay series (faded, dashed)
                showBaseline && baselineSeries.map((s, i) => {
                  const baseColor = t.chartColors[i % t.chartColors.length];
                  return React.createElement(Line, {
                    key: `baseline_${s.key}`, type: 'monotone', dataKey: `baseline_${s.key}`,
                    name: `${s.label} (baseline)`,
                    stroke: baseColor, strokeWidth: 2, strokeDasharray: '6 3', dot: false,
                    opacity: 0.7,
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
      displayResult && view !== 'Flow' && React.createElement('p', { style: { fontSize: t.fontSize.xs, color: d.textMuted, marginTop: t.space.sm } },
        `${displayResult.meta?.integrationMethod?.toUpperCase()} · DT=${displayResult.meta?.dt} · ${displayResult.meta?.stepsRecorded} steps · Seed: ${displayResult.meta?.seed} · ${displayResult.meta?.wallClockMs}ms`),
    ),
    React.createElement(LiveParameterSliders, { model, onRunWithOverrides: overrides => handleRun(overrides) }),
  );
}
