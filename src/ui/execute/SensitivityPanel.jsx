import { useState, useEffect, useRef } from 'react';
import { useBatchSimulation } from './useBatchSimulation.js';
import { applyOverrides, listOverridableVariables } from '../../engine/applyOverrides.js';
import { buildMonteCarloRuns, computePercentileBands } from '../../engine/monteCarlo.js';
import { rankParameterSensitivity } from '../../engine/sensitivityRanking.js';
import t, { lerpColor } from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import ResultsChart from '../shared/charts/ResultsChart.jsx';
import { NODE_LABELS } from '../../shared/nodeLabels.js';
import { buildRow } from './chartRow.js';
import { isBooleanConstant } from './resultsSeries.js';
import { xAxisLabel } from '../shared/charts/dateAxis.js';
import { IconTrash } from '../shared/Icon.jsx';
import { tornadoParameters, buildTornadoRuns, tornadoRows, DEFAULT_TORNADO_PCT, MAX_TORNADO_PARAMS } from './tornado.js';
import { baseRunIndex, changeFromBase, behaviourChanges, pctFromBase, canLogSpace, logspace, valueAt, distributionSummary, histogram } from './sweepTable.js';
import { shapeOf } from '../../engine/runShape.js';
import { formatMetricNumber } from '../shared/charts/formatValue.js';
import { useTimeAxisMode } from '../shared/charts/useTimeAxisMode.js';
import TimeAxisToggle from '../shared/charts/TimeAxisToggle.jsx';
import { getSubscripts, elementsOfSubscripts } from '../../engine/subscriptUtils.js';

// listOverridableVariables() returns lowercase semantic kinds ('constant' /
// 'stock-initial') — format them for display here rather than in the engine.
function overrideKindLabel(kind) {
  return kind === 'stock-initial' ? `${NODE_LABELS.stock.singular} (initial)` : NODE_LABELS.constant.singular;
}

// Subscripted variables ARE selectable outputs — the caller must additionally
// pick ONE composite element to chart (see outputElementCandidates below);
// there's no single "the" value to plot for an array variable otherwise.
// `subscripts` is carried through so the render logic can tell a scalar
// output (subscripts.length === 0, no element picker needed) from a
// subscripted one without re-deriving it from the model on every render.
export function outputCandidates(model) {
  return [
    ...(model.stocks || []).map(v => ({ id: v.id, name: v.name, kind: NODE_LABELS.stock.singular, unit: v.units ?? v.outputUnits, subscripts: getSubscripts(v) })),
    ...(model.flows || []).map(v => ({ id: v.id, name: v.name, kind: NODE_LABELS.flow.singular, unit: v.units ?? v.outputUnits, subscripts: getSubscripts(v) })),
    ...(model.auxiliaries || []).map(v => ({ id: v.id, name: v.name, kind: NODE_LABELS.auxiliary.singular, unit: v.units ?? v.outputUnits, subscripts: getSubscripts(v) })),
  ];
}

// Composite element keys (see subscriptUtils.js) available for a subscripted
// output — [] for a scalar output (no picker needed) or an unrecognised id.
export function outputElementCandidates(model, outputs, outputId) {
  const output = outputs.find(o => o.id === outputId);
  if (!output || output.subscripts.length === 0) return [];
  const rangeById = Object.fromEntries((model.subscriptRanges || []).map(r => [r.id, r]));
  return elementsOfSubscripts(output.subscripts, rangeById);
}

// "Population" for a scalar output, "Population[East]" / "Population[East,
// Widget]" for a subscripted one with an element chosen — the single place
// every chart title/label/export-filename/AI-prompt outputName derives from,
// so they can't drift out of sync with each other.
export function outputDisplayName(outputs, outputId, element) {
  const output = outputs.find(o => o.id === outputId);
  const name = output?.name || outputId;
  return element ? `${name}[${element.split('|').join(', ')}]` : name;
}

export function linspace(min, max, steps) {
  if (steps <= 1) return [min];
  const out = [];
  for (let i = 0; i < steps; i++) out.push(min + (i * (max - min)) / (steps - 1));
  return out;
}

// Each axis of a 2-parameter grid is capped tighter than a single-parameter
// sweep's 10 steps — runBatch executes strictly sequentially in the worker,
// so total runs (stepsA * stepsB) must stay bounded (max 36 at 6x6).
export const MAX_STEPS_2D = 6;

// A 1-parameter sweep: each step is one run, so the cap is the run budget.
export const MAX_STEPS_SINGLE = 20;

// Monte Carlo's run count is independent of the grid caps above (it's N
// independent samples, not stepsA*stepsB) and needs to be high enough for
// percentile bands (esp. the 5th/95th tails) to be meaningfully stable —
// unlike the 2D grid, 36 runs would be too few here. 300 is sized from an
// actual timing run against a mid-size reference model (SIR Epidemic: 3
// stocks, RK4, dt=0.25, 52-week horizon) — ~1.8-3ms/run sequentially, so
// 300 runs lands well under a second; runBatch still executes strictly
// sequentially in the worker with no per-run cost guard, same
// characteristic the 2D grid already has, so an unusually large/expensive
// model is still the user's own call, not newly introduced risk here.
export const MAX_RUNS_MC = 300;

// Cartesian product of two linspace axes, A outer / B inner. This fixes the
// flat-array index convention buildHeatmapGrid relies on to reshape results.
export function build2DRuns(paramA, valuesA, paramB, valuesB, model, config) {
  const runs = [];
  for (const a of valuesA) {
    for (const b of valuesB) {
      runs.push({
        label: `${paramA.name}=${Math.round(a * 1000) / 1000}, ${paramB.name}=${Math.round(b * 1000) / 1000}`,
        modelJson: applyOverrides(model, { [paramA.id]: a, [paramB.id]: b }).model,
        config,
      });
    }
  }
  return runs;
}

export const HEATMAP_STATS = {
  final: vals => vals.at(-1),
  // Not Math.min/max(...vals): each vals here is one heatmap cell's full
  // run time series, and spreading it as call arguments blows V8's
  // call-stack limit past roughly 100k elements.
  min: vals => vals.reduce((a, b) => Math.min(a, b), Infinity),
  max: vals => vals.reduce((a, b) => Math.max(a, b), -Infinity),
};

// element: optional composite-element key — see buildOverlayChartData's doc
// comment below for why a subscripted outputId needs this to pick one series
// out of the per-timestep { [compositeKey]: number } map.
function seriesValsFor(result, outputId, element) {
  const raw = result.timeSeries[outputId] || [];
  return element ? raw.map(v => v?.[element]).filter(v => typeof v === 'number') : raw;
}

// Reshapes runBatch's order-preserving flat `results` (built by build2DRuns,
// A outer / B inner) into a stepsB x stepsA grid: grid[ib][ia] = { value, label, error }.
export function buildHeatmapGrid(results, outputId, stepsA, stepsB, statFn, element = null, atTime = '') {
  const grid = [];
  for (let ib = 0; ib < stepsB; ib++) {
    const row = [];
    for (let ia = 0; ia < stepsA; ia++) {
      const r = results[ia * stepsB + ib];
      if (!r || r.error) { row.push({ value: null, label: r?.label, error: r?.error }); continue; }
      const vals = seriesValsFor(r.result, outputId, element);
      const value = statFn === HEATMAP_STATS.final && atTime !== '' ? valueAt(r.result, outputId, element, atTime) : (vals.length ? statFn(vals) : null);
      row.push({ value, label: r.label });
    }
    grid.push(row);
  }
  return grid;
}

// Ignores null cells (failed runs) when computing the shading domain.
export function gridValueRange(grid) {
  // Number.isFinite, not typeof v === 'number': a run that completes
  // without an explicit error can still produce NaN/Infinity in its result
  // (a sweep is specifically designed to probe extreme parameter values,
  // exactly where a model is likely to divide by zero or blow up) — typeof
  // NaN is 'number', so it slipped through here and poisoned Math.min/max
  // (and therefore heatmapCellColor's lerp) for the WHOLE grid, not just
  // that one cell.
  const vals = grid.flat().map(c => c.value).filter(v => Number.isFinite(v));
  if (vals.length === 0) return { min: 0, max: 0 };
  return { min: Math.min(...vals), max: Math.max(...vals) };
}

// theme = the `d` object from useTheme(). Sequential ramp (not diverging) —
// these are absolute output values with no inherent zero/baseline to diverge around.
export function heatmapCellColor(value, gridMin, gridMax, theme) {
  // Number.isFinite, not typeof value !== 'number': gridValueRange already
  // excludes a NaN/Infinity cell from gridMin/gridMax, but that cell's OWN
  // value can still be NaN — without this it would still reach the lerp
  // below and produce an invalid rgb(NaN, NaN, NaN) for just that cell.
  if (!Number.isFinite(value) || gridMin === gridMax) return theme.surfaceAlt;
  return lerpColor(theme.surfaceAlt, theme.accent, (value - gridMin) / (gridMax - gridMin));
}

// element: optional composite-element key (see subscriptUtils.js) — when
// outputId names a subscripted variable, each timestep's raw value is a
// { [compositeKey]: number } map, not a number, so the ONE element the
// caller wants charted must be picked out first. Omit for a scalar output.
export function buildOverlayChartData(runResults, outputId, experimentDefaults, element = null) {
  const ok = runResults.filter(r => r.result);
  if (ok.length === 0) return [];
  const timeAxis = ok[0].result.timeAxis;
  return timeAxis.map((time, i) => {
    const row = buildRow(time, experimentDefaults);
    for (const r of ok) {
      const raw = r.result.timeSeries[outputId]?.[i];
      const v = element ? raw?.[element] : raw;
      row[r.label] = typeof v === 'number' && Number.isFinite(v) ? Number(v.toPrecision(8)) : null;
    }
    return row;
  });
}

// One row of Monte Carlo's per-parameter distribution list. Defaults mirror
// the existing 1D/2D auto-default effect (0.5x-1.5x of the variable's
// current value) so switching into Monte Carlo mode doesn't present an
// empty/meaningless starting range.
export function defaultMcRow(v) {
  const base = v?.value ?? 1;
  const spread = Math.abs(base) * 0.15 || 1;
  return {
    id: v?.id || '',
    kind: 'uniform', // 'uniform' | 'normal' | 'triangular' (3E/FN-13)
    min: String(Math.round(base * 0.5 * 1000) / 1000),
    max: String(Math.round(base * 1.5 * 1000) / 1000),
    mode: String(Math.round(base * 1000) / 1000), // triangular's most-likely value
    mean: String(Math.round(base * 1000) / 1000),
    stddev: String(Math.round(spread * 1000) / 1000),
  };
}

export function mcRowValid(row) {
  if (!row.id) return false;
  if (row.kind === 'uniform') return row.min !== '' && row.max !== '' && Number(row.min) < Number(row.max);
  if (row.kind === 'triangular') {
    return row.min !== '' && row.mode !== '' && row.max !== ''
      && Number(row.min) < Number(row.max)
      && Number(row.mode) >= Number(row.min) && Number(row.mode) <= Number(row.max);
  }
  return row.mean !== '' && row.stddev !== '' && Number(row.stddev) >= 0;
}

const labelStyle = { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs };

// On/off switches (constants with isBoolean) are left out of every sweep:
// a min/max range or a sampling distribution means nothing for a value that
// is only ever 0 or 1, and a sweep would just run fractional settings the
// model was never written for.
export function sweepableVariables(model) {
  return listOverridableVariables(model).filter(v => !isBooleanConstant(v, model));
}

const previewRunCountText = n => String(1 + 2 * n);

export default function SensitivityPanel({ model, onResults, initialExperiment = null, onExperimentApplied }) {
  const { C: d } = useTheme();
  const selectStyle = { width: '100%', padding: '7px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, background: d.inputBg, color: d.text, boxSizing: 'border-box' };
  const sensTh = { textAlign: 'left', padding: '5px 12px', borderBottom: `1px solid ${d.border}`, fontWeight: t.fontWeight.semibold, color: d.text };
  const sensTd = { padding: '4px 12px', borderBottom: `1px solid ${d.border}`, color: d.textMuted };

  const overridables = sweepableVariables(model);
  const outputs = outputCandidates(model);
  const canSweep2D = overridables.length >= 2;
  const [paramId, setParamId] = useState(overridables[0]?.id || '');
  const [outputId, setOutputId] = useState((model.experimentDefaults?.outputVariables || [])[0] || outputs[0]?.id || '');
  // Which composite element of a SUBSCRIPTED output to chart — '' when the
  // current output is scalar (no picker shown) or no element has been
  // picked yet. Kept separate from outputId itself so switching outputs
  // doesn't require re-deriving element state from a combined key.
  const [outputElement, setOutputElement] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [steps, setSteps] = useState(5);
  // 'single' | 'twoParam' | 'monteCarlo' — replaces the old twoParamMode
  // boolean now that there are three mutually-exclusive sweep modes, not two.
  const [mode, setMode] = useState('single');
  const [paramBId, setParamBId] = useState(overridables.find(v => v.id !== overridables[0]?.id)?.id || '');
  const [minB, setMinB] = useState('');
  const [maxB, setMaxB] = useState('');
  const [stepsB, setStepsB] = useState(5);
  const [statKey, setStatKey] = useState('final');
  const [gridDims, setGridDims] = useState(null);
  // The swept values and the parameter's own value when a 1-parameter sweep was
  // run (a snapshot, like gridDims), so the table can mark the base run.
  const [sweepInfo, setSweepInfo] = useState(null);
  // One-at-a-time mode: the % each parameter moves by, and the snapshot of what ran.
  // Measure at: blank = end of run, else the time the table, heatmap, tornado and
  // Monte Carlo distribution read their value at. Spacing: how a sweep's steps are
  // spread. extraOutputIds: more outputs shown beside the main one in the table.
  const [atTime, setAtTime] = useState('');
  const [spacing, setSpacing] = useState('linear');
  const [extraOutputIds, setExtraOutputIds] = useState([]);
  const [tornadoPct, setTornadoPct] = useState(DEFAULT_TORNADO_PCT);
  const [tornadoDims, setTornadoDims] = useState(null);
  const [mcRows, setMcRows] = useState(() => (overridables[0] ? [defaultMcRow(overridables[0])] : []));
  const [mcNRuns, setMcNRuns] = useState(100);
  const [mcSeed, setMcSeed] = useState(model.experimentDefaults?.seed ?? 42);
  // 4F: 'independent' (default, unchanged behaviour) | 'lhs' — Latin
  // Hypercube Sampling, offered as an explicit better-coverage choice.
  const [mcSampling, setMcSampling] = useState('independent');
  // ADR-049: 'per-run' (default) gives each run its own noise seed, derived
  // from the batch seed, so in-equation noise spreads the bands too;
  // 'same' holds the noise fixed so only the sampled parameters vary.
  // Only offered when the model's stochastic terms are on.
  const [mcNoise, setMcNoise] = useState('per-run');
  const stochasticOn = !!model.experimentDefaults?.stochasticTerms;
  // Which output statistic the tornado ranking below correlates against —
  // independent of statKey above, which drives the 2D heatmap's shading.
  const [mcStatKey, setMcStatKey] = useState('final');
  // Snapshot of the paramSpecs/nRuns/seed that actually produced `results` —
  // same "don't reshape from live state" reasoning as gridDims (ADR-020):
  // rendering from live mcRows/mcNRuns would misattribute results if the
  // user edits a row after running but before re-running.
  const [mcDims, setMcDims] = useState(null);
  const [hiddenKeys, setHiddenKeys] = useState(new Set());
  const { run, status, results, progress, error } = useBatchSimulation();

  // 5B: an AI-proposed sensitivity experiment (from the AI Insights
  // "Experiments to run" list, threaded down by ExecuteShell) seeds the
  // panel and runs itself once. Keyed on the proposal's identity so
  // re-applying the SAME proposal doesn't re-fire, and a new one does. The
  // auto-run is deferred to an effect (below) because handleRun reads the
  // state this seeding just set.
  const [pendingAutoRun, setPendingAutoRun] = useState(false);
  const initialExperimentRef = useRef(null);
  // Set while a seeded proposal owns the range, so the paramId effect below
  // (which fills a ±50% default when min/max are empty) doesn't clobber the
  // seeded min/max in the same commit — both effects run together, and the
  // paramId effect would otherwise see min === ''.
  const seededParamRef = useRef(null);
  useEffect(() => {
    if (!initialExperiment || initialExperiment === initialExperimentRef.current) return;
    initialExperimentRef.current = initialExperiment;
    setMode('single');
    if (initialExperiment.parameterId) {
      seededParamRef.current = initialExperiment.parameterId;
      setParamId(initialExperiment.parameterId);
      setMin('');
      setMax('');
    }
    if (initialExperiment.outputId) setOutputId(initialExperiment.outputId);
    if (Number.isFinite(initialExperiment.min)) setMin(String(initialExperiment.min));
    if (Number.isFinite(initialExperiment.max)) setMax(String(initialExperiment.max));
    setSteps(5);
    setPendingAutoRun(true);
    onExperimentApplied?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialExperiment]);

  // Axis toggle for the sweep/Monte Carlo charts — dates only when the
  // model's Start Date + Time unit can actually produce them (rows are built
  // from model.experimentDefaults via buildOverlayChartData, so the same
  // config decides both).
  const { dateMode, canToggle: canToggleTimeAxis, setShowDates: setTimeAxisDates } = useTimeAxisMode(model.experimentDefaults);

  const param = overridables.find(v => v.id === paramId);
  const paramB = overridables.find(v => v.id === paramBId);
  const paramBCandidates = overridables.filter(v => v.id !== paramId);
  const outputElementOptions = outputElementCandidates(model, outputs, outputId);
  const tornadoParams = tornadoParameters(overridables);
  const tornadoPctNum = Number(tornadoPct);
  const tornadoPctValid = Number.isFinite(tornadoPctNum) && tornadoPctNum > 0 && tornadoPctNum < 100;

  function toggleKey(key) {
    setHiddenKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  // The output changed to a subscripted variable — default to its first
  // composite element (never leave the picker on a stale element key that
  // belonged to the PREVIOUS output, and never leave it blank when a real
  // choice is required to produce any data at all).
  useEffect(() => {
    if (outputElementOptions.length > 0 && !outputElementOptions.includes(outputElement)) {
      setOutputElement(outputElementOptions[0]);
    } else if (outputElementOptions.length === 0 && outputElement !== '') {
      setOutputElement('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outputId]);

  useEffect(() => {
    if (seededParamRef.current === paramId) { seededParamRef.current = null; return; }
    if (param && min === '' && max === '') {
      const base = param.value || 1;
      setMin(String(Math.round((base * 0.5) * 1000) / 1000));
      setMax(String(Math.round((base * 1.5) * 1000) / 1000));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramId]);

  useEffect(() => {
    if (mode === 'twoParam' && paramB && minB === '' && maxB === '') {
      const base = paramB.value || 1;
      setMinB(String(Math.round((base * 0.5) * 1000) / 1000));
      setMaxB(String(Math.round((base * 1.5) * 1000) / 1000));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramBId, mode]);

  // Parameter A changed to whatever Parameter B was pointing at — reassign B.
  useEffect(() => {
    if (paramBId === paramId) {
      const alt = overridables.find(v => v.id !== paramId);
      if (alt) { setParamBId(alt.id); setMinB(''); setMaxB(''); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramId]);

  // Model shrank to <2 sweepable variables while two-parameter mode was on.
  useEffect(() => {
    if (!canSweep2D && mode === 'twoParam') setMode('single');
  }, [canSweep2D, mode]);

  function addMcRow() {
    const used = new Set(mcRows.map(r => r.id));
    const next = overridables.find(v => !used.has(v.id));
    if (!next) return; // every overridable variable already has a row
    setMcRows(rows => [...rows, defaultMcRow(next)]);
  }
  function removeMcRow(idx) {
    setMcRows(rows => rows.filter((_, i) => i !== idx));
  }
  function updateMcRow(idx, patch) {
    setMcRows(rows => rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  function handleRun() {
    if (!outputId) return;
    if (mode === 'single' && (!param || min === '' || max === '')) return;
    if (mode === 'tornado' && (!tornadoPctValid || tornadoParams.used.length === 0)) return;
    if (mode === 'twoParam' && (!param || min === '' || max === '' || !paramB || minB === '' || maxB === '')) return;
    const validMcRows = mode === 'monteCarlo' ? mcRows.filter(mcRowValid) : [];
    if (mode === 'monteCarlo' && validMcRows.length === 0) return;

    setHiddenKeys(new Set());
    const ed = model.experimentDefaults || {};
    const config = {
      stopTime: ed.stopTime || 100, dt: ed.dt || 0.25,
      integrationMethod: ed.integrationMethod || 'rk4',
      warmupPeriod: ed.warmupPeriod || 0, seed: ed.seed ?? 42,
      stochasticTerms: !!ed.stochasticTerms,
      outputVariables: Array.from(new Set([...(ed.outputVariables || []), outputId, ...(mode === 'single' ? extraOutputIds : [])])),
      // Every step of a sweep uses the model's own stop rule, so the runs'
      // ends are comparable with a normal run's.
      stopWhen: ed.stopWhen,
    };

    if (mode === 'twoParam') {
      const stepsA = Math.max(2, Math.min(MAX_STEPS_2D, Number(steps) || 5));
      const stepsBClamped = Math.max(2, Math.min(MAX_STEPS_2D, Number(stepsB) || 5));
      const valuesA = linspace(Number(min), Number(max), stepsA);
      const valuesB = linspace(Number(minB), Number(maxB), stepsBClamped);
      setGridDims({ stepsA, stepsB: stepsBClamped, valuesA, valuesB, paramAName: param.name, paramBName: paramB.name });
      setMcDims(null);
      run(build2DRuns(param, valuesA, paramB, valuesB, model, config));
    } else if (mode === 'tornado') {
      setGridDims(null);
      setMcDims(null);
      setTornadoDims({ params: tornadoParams.used, pct: Number(tornadoPct) });
      run(buildTornadoRuns(tornadoParams.used, model, config, Number(tornadoPct)));
    } else if (mode === 'monteCarlo') {
      const paramSpecs = validMcRows.map(r => ({
        id: r.id,
        name: overridables.find(v => v.id === r.id)?.name || r.id,
        distribution: r.kind === 'uniform'
          ? { kind: 'uniform', min: Number(r.min), max: Number(r.max) }
          : r.kind === 'triangular'
            ? { kind: 'triangular', min: Number(r.min), mode: Number(r.mode), max: Number(r.max) }
            : { kind: 'normal', mean: Number(r.mean), stddev: Number(r.stddev) },
      }));
      const nRuns = Math.max(2, Math.min(MAX_RUNS_MC, Number(mcNRuns) || 100));
      const seed = Number.isFinite(Number(mcSeed)) ? Number(mcSeed) : (ed.seed ?? 42);
      setGridDims(null);
      const noise = stochasticOn ? mcNoise : 'same';
      const { runs, draws } = buildMonteCarloRuns(paramSpecs, model, config, nRuns, seed, { sampling: mcSampling, noise });
      setMcDims({ paramSpecs, nRuns, seed, draws, sampling: mcSampling, noise });
      run(runs);
    } else {
      setGridDims(null);
      setMcDims(null);
      setTornadoDims(null);
      const n = Math.max(2, Math.min(MAX_STEPS_SINGLE, Number(steps) || 5));
      const values = spacing === 'log' && canLogSpace(Number(min), Number(max)) ? logspace(Number(min), Number(max), n) : linspace(Number(min), Number(max), n);
      setSweepInfo({ values, base: param.value });
      run(values.map(v => ({
        label: `${param.name} = ${Math.round(v * 1000) / 1000}`,
        modelJson: applyOverrides(model, { [paramId]: v }).model,
        config,
      })));
    }
  }

  // 5B: fire the seeded experiment once the state above it has committed.
  // handleRun() reads paramId/min/max from state, so it can't be called in
  // the same tick the seeding effect set them.
  useEffect(() => {
    if (!pendingAutoRun) return;
    if (mode !== 'single' || !param || min === '' || max === '') return;
    setPendingAutoRun(false);
    handleRun();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAutoRun, mode, paramId, min, max, outputId]);

  useEffect(() => {
    if (status !== 'complete' || !results) return;
    const outputName = outputDisplayName(outputs, outputId, outputElement);
    if (mode === 'monteCarlo' && mcDims) {
      onResults?.({
        isMonteCarlo: true,
        parameterName: mcDims.paramSpecs.map(p => p.name).join(', '),
        paramSpecs: mcDims.paramSpecs,
        nRuns: mcDims.nRuns,
        outputName, results,
        // 4I (FN-29): draws + the raw outputId/outputElement (outputName is
        // a DISPLAY string, not usable for lookup) — AIInsightsPanel.jsx
        // needs all three to compute rankParameterSensitivity itself and
        // ground the Sensitivity AI prompt in 4F's own tornado ranking.
        draws: mcDims.draws, outputId, outputElement: outputElement || null,
      });
      return;
    }
    if (mode === 'tornado' || !param) return;
    const minUsed = gridDims ? gridDims.valuesA[0] : Number(min);
    const maxUsed = gridDims ? gridDims.valuesA[gridDims.valuesA.length - 1] : Number(max);
    onResults?.({
      parameterName: param.name, min: minUsed, max: maxUsed,
      outputName, results,
      // The raw output id/element, so the AI prompt can say what the sweep
      // did to the output (outputName is a display string).
      outputId, outputElement: outputElement || null,
      ...(gridDims ? {
        parameterBName: gridDims.paramBName,
        minB: gridDims.valuesB[0],
        maxB: gridDims.valuesB[gridDims.valuesB.length - 1],
      } : {}),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  if (overridables.length === 0) {
    return (
      <p style={{ color: d.textMuted, fontSize: t.fontSize.sm, padding: t.page.gutter }}>
        {listOverridableVariables(model).length > 0
          ? 'Only on/off switches here, and a switch has no range to sweep. Add a numeric constant to run a sensitivity analysis.'
          : `No ${NODE_LABELS.constant.plural.toLowerCase()} or ${NODE_LABELS.stock.plural.toLowerCase()} to sweep. Add a constant to the model first.`}
      </p>
    );
  }

  const chartData = status === 'complete' && results && mode !== 'monteCarlo' && mode !== 'tornado' ? buildOverlayChartData(results, outputId, model.experimentDefaults, outputElement || null) : [];
  const okResults = results ? results.filter(r => r.result) : [];
  const failedResults = results ? results.filter(r => r.error) : [];
  const outputUnit = outputs.find(o => o.id === outputId)?.unit;
  // One row per successful run, with its figures; the run whose swept value is
  // the model's own is the base the others are compared with.
  const baseIdx = mode === 'single' && sweepInfo && results && results.length === sweepInfo.values.length ? baseRunIndex(sweepInfo.values, sweepInfo.base) : -1;
  const tableRows = (results || []).map((r, i) => {
    if (!r.result) return null;
    const vals = seriesValsFor(r.result, outputId, outputElement || null);
    // Not Math.min/max(...vals) — same "blows V8's call-stack limit past
    // ~100k elements" risk HEATMAP_STATS.min/max above already guards against.
    return {
      r, final: valueAt(r.result, outputId, outputElement || null, atTime), isBase: i === baseIdx,
      extras: extraOutputIds.map(id => valueAt(r.result, id, null, atTime)), shape: shapeOf(vals), label: r.label,
      lo: vals.length ? vals.reduce((a, b) => Math.min(a, b), Infinity) : null,
      hi: vals.length ? vals.reduce((a, b) => Math.max(a, b), -Infinity) : null,
    };
  }).filter(Boolean);
  const baseRow = tableRows.find(row => row.isBase && typeof row.final === 'number') || null;
  // Behaviour: a run whose shape differs from the base (else from the first
  // run) is flagged, and the places the shape changes along the sweep are named.
  const shapeRef = (baseRow || tableRows[0])?.shape;
  const changes = behaviourChanges(tableRows);
  const heatmapGrid = status === 'complete' && results && gridDims
    ? buildHeatmapGrid(results, outputId, gridDims.stepsA, gridDims.stepsB, HEATMAP_STATS[statKey], outputElement || null, atTime)
    : null;
  const heatmapRange = heatmapGrid ? gridValueRange(heatmapGrid) : { min: 0, max: 0 };
  const percentileBands = status === 'complete' && results && mode === 'monteCarlo' && mcDims
    ? computePercentileBands(results, outputId, okResults[0]?.result?.timeAxis, undefined, outputElement || null)
    : null;
  // 4F: tornado ranking — recomputed from mcDims (the SNAPSHOT that
  // actually produced `results`, not live mcRows/paramId) whenever mcStatKey
  // changes, same "reshape from the snapshot, not live state" rule gridDims/
  // mcDims already follow (ADR-020).
  const ranking = status === 'complete' && results && mode === 'monteCarlo' && mcDims
    ? rankParameterSensitivity(mcDims.paramSpecs, mcDims.draws, results, outputId, mcStatKey, outputElement || null)
    : null;

  const validMcRowCount = mcRows.filter(mcRowValid).length;

  // Whether a time-axis chart (Monte Carlo bands or the sweep overlay) will
  // actually render below — gates the axis toggle so it never appears above
  // an empty/no-chart area.
  const hasTimeChart = status === 'complete' && (mode === 'monteCarlo'
    ? (percentileBands?.length ?? 0) > 0
    : chartData.length > 0);
  const previewRunCount = mode === 'twoParam'
    ? Math.max(2, Math.min(MAX_STEPS_2D, Number(steps) || 5)) * Math.max(2, Math.min(MAX_STEPS_2D, Number(stepsB) || 5))
    : mode === 'tornado'
      ? 1 + 2 * tornadoParams.used.length
    : mode === 'monteCarlo'
      ? Math.max(2, Math.min(MAX_RUNS_MC, Number(mcNRuns) || 100))
      : Math.max(2, Math.min(MAX_STEPS_SINGLE, Number(steps) || 5));
  // A subscripted output needs an element chosen (outputElementOptions
  // non-empty) before there's any single series to actually run/chart.
  const runDisabled = status === 'running' || !outputId
    || (outputElementOptions.length > 0 && !outputElement)
    || (mode === 'single' && (min === '' || max === ''))
    || (mode === 'twoParam' && (min === '' || max === '' || minB === '' || maxB === ''))
    || (mode === 'tornado' && (!tornadoPctValid || tornadoParams.used.length === 0))
    || (mode === 'monteCarlo' && validMcRowCount === 0);

  const outputName = outputDisplayName(outputs, outputId, outputElement);

  return (
    <div style={{ padding: t.page.gutter, display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: '100%' }}>
        {/* Mode selector — three mutually-exclusive sweep strategies, so a
            segmented button group rather than a checkbox (which only ever
            worked for a two-way toggle). "Two parameters" only appears once
            there are 2+ sweepable variables, same gate the checkbox used. */}
        <div style={{ display: 'flex', gap: '2px', marginBottom: t.space.md, width: 'fit-content', border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: '2px' }}>
          {[
            { key: 'single', label: '1 Parameter' },
            ...(canSweep2D ? [{ key: 'twoParam', label: '2 Parameters' }] : []),
            { key: 'tornado', label: 'Tornado' },
            { key: 'monteCarlo', label: 'Monte Carlo' },
          ].map(opt => (
            <button
              key={opt.key} type="button" onClick={() => setMode(opt.key)}
              style={{
                padding: '6px 14px', border: 'none', borderRadius: t.radius.sm, cursor: 'pointer',
                fontSize: t.fontSize.xs, fontWeight: t.fontWeight.medium,
                background: mode === opt.key ? d.accent : 'none', color: mode === opt.key ? d.accentText : d.textMuted,
              }}
            >{opt.label}</button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: t.space.md, flexWrap: 'wrap', marginBottom: t.space.lg }}>
          <div style={{ maxWidth: '300px', flex: '1 1 260px' }}>
            <span style={{ ...labelStyle, color: d.textMuted }}>Output to chart</span>
            <select value={outputId} onChange={e => setOutputId(e.target.value)} style={selectStyle}>
              {outputs.map(v => <option key={v.id} value={v.id}>{`${v.name} (${v.kind})${v.subscripts.length > 0 ? ' — subscripted' : ''}`}</option>)}
            </select>
          </div>
          <div style={{ maxWidth: '180px', flex: '1 1 140px' }}>
            <span style={{ ...labelStyle, color: d.textMuted }}>Measure at (time)</span>
            <input type="number" min={0} step="any" value={atTime} placeholder="end of run" onChange={e => setAtTime(e.target.value)} style={selectStyle} aria-label="Measure at time" title="Leave blank for the end of the run. The table, heatmap, tornado and Monte Carlo distribution read their value at this time." />
          </div>
          {outputElementOptions.length > 0 && (
            <div style={{ maxWidth: '260px', flex: '1 1 200px' }}>
              <span style={{ ...labelStyle, color: d.textMuted }}>Element</span>
              <select value={outputElement} onChange={e => setOutputElement(e.target.value)} style={selectStyle}>
                {outputElementOptions.map(key => <option key={key} value={key}>{key.split('|').join(', ')}</option>)}
              </select>
            </div>
          )}
        </div>

        {mode === 'tornado' && (
          <div style={{ marginBottom: t.space.lg, maxWidth: '760px' }}>
            <div style={{ maxWidth: '200px' }}>
              <span style={{ ...labelStyle, color: d.textMuted }}>Change each parameter by ± (%)</span>
              <input type="number" min={1} max={99} step="any" value={tornadoPct} onChange={e => setTornadoPct(e.target.value)} style={selectStyle} aria-label="Change each parameter by percent" />
            </div>
            <p style={{ fontSize: t.fontSize.xs, color: d.textMuted, margin: `${t.space.sm} 0 0` }}>
              {`Moves each parameter down and up on its own, everything else at the model's values, and ranks them by how far the output's final value moves. ${tornadoParams.used.length} parameter(s), ${previewRunCountText(tornadoParams.used.length)} run(s).`}
              {tornadoParams.zero > 0 && ` ${tornadoParams.zero} set to zero left out (a percentage of zero is nothing).`}
              {tornadoParams.skipped > 0 && ` Only the first ${MAX_TORNADO_PARAMS} are tested; ${tornadoParams.skipped} more were left out. Use a 1 Parameter sweep for those.`}
            </p>
          </div>
        )}

        {mode !== 'monteCarlo' && mode !== 'tornado' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: t.space.md, maxWidth: '760px', marginBottom: t.space.lg }}>
            <div>
              <span style={{ ...labelStyle, color: d.textMuted }}>Parameter</span>
              <select value={paramId} onChange={e => { setParamId(e.target.value); setMin(''); setMax(''); }} style={selectStyle}>
                {overridables.map(v => <option key={v.id} value={v.id}>{`${v.name} (${overrideKindLabel(v.kind)})`}</option>)}
              </select>
            </div>
            <div>
              <span style={{ ...labelStyle, color: d.textMuted }}>Min</span>
              <input type="number" step="any" value={min} onChange={e => setMin(e.target.value)} style={selectStyle} />
            </div>
            <div>
              <span style={{ ...labelStyle, color: d.textMuted }}>Max</span>
              <input type="number" step="any" value={max} onChange={e => setMax(e.target.value)} style={selectStyle} />
            </div>
            <div>
              <span style={{ ...labelStyle, color: d.textMuted }}>Steps{mode === 'twoParam' ? ' (A)' : ''}</span>
              <input type="number" min={2} max={mode === 'twoParam' ? MAX_STEPS_2D : MAX_STEPS_SINGLE} value={steps} onChange={e => setSteps(e.target.value)} style={selectStyle} />
            </div>
          </div>
        )}

        {mode === 'single' && (
          <div style={{ display: 'flex', gap: t.space.md, flexWrap: 'wrap', alignItems: 'flex-start', marginBottom: t.space.lg, maxWidth: '760px' }}>
            <div style={{ minWidth: '160px' }}>
              <span style={{ ...labelStyle, color: d.textMuted }}>Spacing</span>
              <select value={spacing} onChange={e => setSpacing(e.target.value)} style={selectStyle} aria-label="Spacing">
                <option value="linear">Even steps</option>
                <option value="log" disabled={!canLogSpace(Number(min), Number(max))}>Log steps (for wide ranges)</option>
              </select>
            </div>
            {outputs.filter(o => o.id !== outputId && o.subscripts.length === 0).length > 0 && (
              <fieldset style={{ border: 'none', padding: 0, margin: 0, minWidth: '200px', flex: '1 1 260px' }}>
                <legend style={{ ...labelStyle, color: d.textMuted, padding: 0 }}>Also show in the table</legend>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: `${t.space.xs} ${t.space.md}`, maxHeight: '96px', overflowY: 'auto' }}>
                  {outputs.filter(o => o.id !== outputId && o.subscripts.length === 0).map(o => (
                    <label key={o.id} style={{ fontSize: t.fontSize.xs, color: d.text, display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <input type="checkbox" checked={extraOutputIds.includes(o.id)} onChange={() => setExtraOutputIds(ids => ids.includes(o.id) ? ids.filter(x => x !== o.id) : [...ids, o.id])} />
                      {o.name}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
          </div>
        )}

        {mode === 'twoParam' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: t.space.md, maxWidth: '760px', marginBottom: t.space.lg }}>
            <div>
              <span style={{ ...labelStyle, color: d.textMuted }}>Parameter B</span>
              <select value={paramBId} onChange={e => { setParamBId(e.target.value); setMinB(''); setMaxB(''); }} style={selectStyle}>
                {paramBCandidates.map(v => <option key={v.id} value={v.id}>{`${v.name} (${overrideKindLabel(v.kind)})`}</option>)}
              </select>
            </div>
            <div>
              <span style={{ ...labelStyle, color: d.textMuted }}>Min (B)</span>
              <input type="number" step="any" value={minB} onChange={e => setMinB(e.target.value)} style={selectStyle} />
            </div>
            <div>
              <span style={{ ...labelStyle, color: d.textMuted }}>Max (B)</span>
              <input type="number" step="any" value={maxB} onChange={e => setMaxB(e.target.value)} style={selectStyle} />
            </div>
            <div>
              <span style={{ ...labelStyle, color: d.textMuted }}>Steps (B)</span>
              <input type="number" min={2} max={MAX_STEPS_2D} value={stepsB} onChange={e => setStepsB(e.target.value)} style={selectStyle} />
            </div>
          </div>
        )}

        {mode === 'monteCarlo' && (
          <div style={{ marginBottom: t.space.lg }}>
            <p style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginTop: 0, marginBottom: t.space.sm, maxWidth: '640px' }}>
              Each run draws every listed parameter independently from its own distribution — this is joint uncertainty analysis, not a single-parameter sweep with randomness.
            </p>
            {mcRows.map((row, idx) => {
              const rowOptions = overridables.filter(v => v.id === row.id || !mcRows.some((r, i) => i !== idx && r.id === v.id));
              return (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: row.kind === 'triangular' ? '1.3fr 0.9fr 1fr 1fr 1fr auto' : '1.3fr 0.9fr 1fr 1fr auto', gap: t.space.sm, alignItems: 'end', marginBottom: t.space.sm }}>
                  <div>
                    {idx === 0 && <span style={{ ...labelStyle, color: d.textMuted }}>Parameter</span>}
                    <select value={row.id} onChange={e => updateMcRow(idx, { id: e.target.value })} style={selectStyle}>
                      {rowOptions.map(v => <option key={v.id} value={v.id}>{`${v.name} (${overrideKindLabel(v.kind)})`}</option>)}
                    </select>
                  </div>
                  <div>
                    {idx === 0 && <span style={{ ...labelStyle, color: d.textMuted }}>Distribution</span>}
                    <select value={row.kind} onChange={e => updateMcRow(idx, { kind: e.target.value })} style={selectStyle}>
                      <option value="uniform">Uniform</option>
                      <option value="normal">Normal</option>
                      <option value="triangular">Triangular</option>
                    </select>
                  </div>
                  {row.kind === 'triangular' ? (
                    <>
                      <div>
                        {idx === 0 && <span style={{ ...labelStyle, color: d.textMuted }}>Min</span>}
                        <input type="number" step="any" value={row.min} onChange={e => updateMcRow(idx, { min: e.target.value })} style={selectStyle} />
                      </div>
                      <div>
                        {idx === 0 && <span style={{ ...labelStyle, color: d.textMuted }}>Most likely</span>}
                        <input type="number" step="any" value={row.mode} onChange={e => updateMcRow(idx, { mode: e.target.value })} style={selectStyle} />
                      </div>
                      <div>
                        {idx === 0 && <span style={{ ...labelStyle, color: d.textMuted }}>Max</span>}
                        <input type="number" step="any" value={row.max} onChange={e => updateMcRow(idx, { max: e.target.value })} style={selectStyle} />
                      </div>
                    </>
                  ) : row.kind === 'uniform' ? (
                    <>
                      <div>
                        {idx === 0 && <span style={{ ...labelStyle, color: d.textMuted }}>Min</span>}
                        <input type="number" step="any" value={row.min} onChange={e => updateMcRow(idx, { min: e.target.value })} style={selectStyle} />
                      </div>
                      <div>
                        {idx === 0 && <span style={{ ...labelStyle, color: d.textMuted }}>Max</span>}
                        <input type="number" step="any" value={row.max} onChange={e => updateMcRow(idx, { max: e.target.value })} style={selectStyle} />
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        {idx === 0 && <span style={{ ...labelStyle, color: d.textMuted }}>Mean</span>}
                        <input type="number" step="any" value={row.mean} onChange={e => updateMcRow(idx, { mean: e.target.value })} style={selectStyle} />
                      </div>
                      <div>
                        {idx === 0 && <span style={{ ...labelStyle, color: d.textMuted }}>Std dev</span>}
                        <input type="number" step="any" min={0} value={row.stddev} onChange={e => updateMcRow(idx, { stddev: e.target.value })} style={selectStyle} />
                      </div>
                    </>
                  )}
                  <button
                    type="button" onClick={() => removeMcRow(idx)} disabled={mcRows.length <= 1}
                    title="Remove parameter" aria-label={`Remove ${overridables.find(v => v.id === row.id)?.name || 'parameter'} row`}
                    style={{ padding: '7px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', display: 'flex', alignItems: 'center', color: mcRows.length <= 1 ? d.textMuted + '80' : d.danger, cursor: mcRows.length <= 1 ? 'default' : 'pointer' }}
                  ><IconTrash size={13} /></button>
                </div>
              );
            })}
            {mcRows.length < overridables.length && (
              <button
                type="button" onClick={addMcRow}
                style={{ padding: '6px 12px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', color: d.accent, cursor: 'pointer', fontSize: t.fontSize.xs, marginBottom: t.space.md }}
              >+ Add parameter</button>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: t.space.md, maxWidth: '560px' }}>
              <div>
                <span style={{ ...labelStyle, color: d.textMuted }}>Number of runs</span>
                <input type="number" min={2} max={MAX_RUNS_MC} value={mcNRuns} onChange={e => setMcNRuns(e.target.value)} style={selectStyle} />
              </div>
              <div>
                <span style={{ ...labelStyle, color: d.textMuted }}>Seed</span>
                <input type="number" value={mcSeed} onChange={e => setMcSeed(e.target.value)} style={selectStyle} />
              </div>
              <div>
                <span style={{ ...labelStyle, color: d.textMuted }}>Sampling</span>
                <select value={mcSampling} onChange={e => setMcSampling(e.target.value)} style={selectStyle} title="Latin Hypercube Sampling stratifies each parameter's range for better coverage at the same run count.">
                  <option value="independent">Independent</option>
                  <option value="lhs">Latin Hypercube (better coverage)</option>
                </select>
              </div>
              {stochasticOn && (
                <div>
                  <span style={{ ...labelStyle, color: d.textMuted }}>Random noise</span>
                  <select value={mcNoise} onChange={e => setMcNoise(e.target.value)} style={selectStyle} aria-label="Random noise" title="Varies between runs: each run gets its own noise seed, derived from the seed above, so noise in equations (NORMAL, PINK_NOISE, …) widens the bands. Same in every run: only the sampled parameters vary.">
                    <option value="per-run">Varies between runs</option>
                    <option value="same">Same in every run</option>
                  </select>
                </div>
              )}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: t.space.md, marginBottom: t.space.lg, flexWrap: 'wrap' }}>
          <button
            onClick={handleRun}
            disabled={runDisabled}
            style={{
              padding: '9px 20px', background: d.accent, color: d.accentText, border: 'none', borderRadius: t.radius.md,
              cursor: 'pointer', fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.base,
              opacity: status === 'running' ? 0.6 : 1,
            }}
          >{status === 'running' ? `Running ${progress.done}/${progress.total}…` : '▶ Run Sensitivity Sweep'}</button>
          <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>{`${previewRunCount} run(s)`}</span>
        </div>

        {status === 'error' && (
          <div
            role="alert"
            style={{ background: d.danger + '18', border: `1px solid ${d.danger}`, borderRadius: t.radius.md, padding: t.space.md, marginBottom: t.space.lg, fontSize: t.fontSize.sm, color: d.danger }}
          >{`Sensitivity run failed: ${error}`}</div>
        )}

        {status === 'complete' && heatmapGrid && (
          <div style={{ marginBottom: t.space.lg }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, marginBottom: t.space.sm, flexWrap: 'wrap' }}>
              <span style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, color: d.textMuted }}>Heatmap value</span>
              <select value={statKey} onChange={e => setStatKey(e.target.value)} style={{ ...selectStyle, width: 'auto' }}>
                <option value="final">{atTime !== '' ? `Value at ${atTime}` : 'Final value'}</option>
                <option value="min">Min</option>
                <option value="max">Max</option>
              </select>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', fontSize: t.fontSize.xs }}>
                <thead>
                  <tr>
                    <th style={{ ...sensTh, minWidth: '90px' }}>{`${gridDims.paramBName} \\ ${gridDims.paramAName}`}</th>
                    {gridDims.valuesA.map((a, ia) => (
                      <th key={ia} style={{ ...sensTh, minWidth: '64px', textAlign: 'center' }}>{Math.round(a * 1000) / 1000}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {heatmapGrid.map((row, ib) => (
                    <tr key={ib}>
                      <td style={{ ...sensTd, fontWeight: t.fontWeight.semibold, whiteSpace: 'nowrap' }}>{Math.round(gridDims.valuesB[ib] * 1000) / 1000}</td>
                      {row.map((cell, ia) => (
                        <td
                          key={ia}
                          title={cell.error ? `${cell.label}: ${cell.error}` : `${cell.label}${typeof cell.value === 'number' ? ` → ${cell.value}` : ''}`}
                          style={{ ...sensTd, minWidth: '64px', textAlign: 'center', background: heatmapCellColor(cell.value, heatmapRange.min, heatmapRange.max, d) }}
                        >{formatMetricNumber(cell.value)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {hasTimeChart && canToggleTimeAxis && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: t.space.sm }}>
            <TimeAxisToggle dateMode={dateMode} onChange={setTimeAxisDates} />
          </div>
        )}

        {status === 'complete' && mode === 'monteCarlo' && percentileBands && percentileBands.length > 0 && (
          <div>
            <ResultsChart
              mode="overlay"
              data={percentileBands}
              series={[]}
              bands={[{
                key: 'mc', label: outputName, color: d.accent,
                outer: ['p5', 'p95'], inner: ['p25', 'p75'], median: 'p50',
              }]}
              xLabel={xAxisLabel(model?.experimentDefaults, dateMode)}
              dateMode={dateMode}
              timeUnit={model?.experimentDefaults?.timeUnit}
              exportFilename={`monte_carlo_${outputName}.png`}
            />
            <p style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginTop: t.space.sm }}>
              {`${okResults.length}/${mcDims?.nRuns ?? okResults.length} run(s) succeeded. Shaded band: 5th–95th percentile; darker band: 25th–75th; line: median.`}
              {failedResults.length > 0 && ` ${failedResults.length} run(s) failed (e.g. an unlucky parameter draw hit a divide-by-zero) and were excluded from the bands.`}
            </p>
          </div>
        )}

        {status === 'complete' && mode === 'monteCarlo' && mcDims && (() => {
          const values = okResults.map(r => valueAt(r.result, outputId, outputElement || null, atTime));
          const summary = distributionSummary(values);
          if (!summary) return null;
          const bins = histogram(values, 10);
          const tallest = Math.max(...bins.map(b => b.count), 1);
          const cells = [['Lowest', summary.min], ['5th', summary.p5], ['25th', summary.p25], ['Median', summary.p50], ['Mean', summary.mean], ['75th', summary.p75], ['95th', summary.p95], ['Highest', summary.max]];
          return (
            <div style={{ marginTop: t.space.lg }}>
              <div style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, color: d.text, marginBottom: t.space.xs }}>
                {`${atTime !== '' ? `Value at ${atTime}` : 'Final value'} across ${summary.n} run(s)${outputUnit ? ` (${outputUnit})` : ''}`}
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ borderCollapse: 'collapse', fontSize: t.fontSize.xs }}>
                  <thead><tr>{cells.map(([h]) => <th key={h} style={sensTh}>{h}</th>)}</tr></thead>
                  <tbody><tr>{cells.map(([h, v]) => <td key={h} style={sensTd} title={String(v)}>{formatMetricNumber(v)}</td>)}</tr></tbody>
                </table>
              </div>
              <div role="img" aria-label="Histogram of the values" style={{ display: 'flex', alignItems: 'flex-end', gap: '2px', height: '72px', marginTop: t.space.sm, maxWidth: '520px' }}>
                {bins.map((b, i) => (
                  <div key={i} title={`${formatMetricNumber(b.from)} to ${formatMetricNumber(b.to)}: ${b.count} run(s)`} style={{ flex: 1, height: `${Math.max(2, (b.count / tallest) * 100)}%`, background: d.accent, opacity: b.count ? 0.85 : 0.2, borderRadius: '2px 2px 0 0' }} />
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', maxWidth: '520px', fontSize: t.fontSize.xs, color: d.textMuted }}>
                <span>{formatMetricNumber(bins[0].from)}</span><span>{formatMetricNumber(bins.at(-1).to)}</span>
              </div>
              <p style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginTop: t.space.sm }}>
                {`${mcDims.nRuns} run(s), seed ${mcDims.seed}, ${mcDims.sampling === 'lhs' ? 'Latin Hypercube' : 'independent'} sampling${mcDims.noise === 'per-run' ? ', noise varying between runs' : ''}. The same seed gives the same runs.`}
              </p>
            </div>
          );
        })()}

        {/* 4F (FN-13, remaining half): tornado ranking — which swept
            parameter(s) actually moved the output, by Spearman rank
            correlation against the chosen statistic. Renders after any MC
            run (both sampling modes — ranking doesn't require LHS). */}
        {status === 'complete' && mode === 'monteCarlo' && ranking && ranking.length > 0 && (
          <div style={{ marginTop: t.space.lg }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, marginBottom: t.space.sm, flexWrap: 'wrap' }}>
              <span style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, color: d.text }}>Sensitivity ranking</span>
              <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>vs.</span>
              <select value={mcStatKey} onChange={e => setMcStatKey(e.target.value)} style={{ ...selectStyle, width: 'auto' }}>
                <option value="final">final value</option>
                <option value="peak">peak</option>
                <option value="mean">mean</option>
              </select>
            </div>
            {ranking.map(row => {
              const pct = Math.round(Math.abs(row.rho ?? 0) * 100);
              const positive = (row.rho ?? 0) >= 0;
              return (
                <div key={row.id} style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, marginBottom: '6px' }}>
                  <span style={{ width: '140px', flexShrink: 0, fontSize: t.fontSize.xs, color: d.text, textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={row.name}>{row.name}</span>
                  <div style={{ flex: 1, background: d.surfaceAlt, borderRadius: t.radius.sm, height: '16px', overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: positive ? d.accent : d.danger, borderRadius: t.radius.sm }} />
                  </div>
                  <span style={{ width: '56px', flexShrink: 0, fontSize: t.fontSize.xs, color: d.textMuted }}>{row.rho == null ? '—' : `${positive ? '+' : ''}${row.rho.toFixed(2)}`}</span>
                </div>
              );
            })}
            <p style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginTop: t.space.sm }}>
              {`Spearman rank correlation (ρ) between each parameter's draw and the output's ${mcStatKey === 'final' ? 'final value' : mcStatKey}, sorted by strength. n=${ranking[0]?.n ?? 0} surviving run(s). Positive: the output tends to rise with the parameter; negative: it tends to fall.`}
            </p>
          </div>
        )}

        {status === 'complete' && mode === 'tornado' && results && tornadoDims && (() => {
          const { base, rows } = tornadoRows(results, tornadoDims.params, outputId, outputElement || null, atTime);
          if (base === null) return <p style={{ color: d.danger, fontSize: t.fontSize.xs }}>The base run failed, so there is nothing to compare the others with.</p>;
          const maxAbs = Math.max(...rows.filter(r => r.ok).flatMap(r => [Math.abs(r.lowDelta), Math.abs(r.highDelta)]), 0);
          const seg = (delta, color, label) => (typeof delta === 'number' && maxAbs > 0 && delta !== 0) ? (
            <div title={`${label}: ${changeFromBase(base + delta, base)}`} style={{ position: 'absolute', top: 2, height: '12px', background: color, borderRadius: t.radius.sm, width: `${(Math.abs(delta) / maxAbs) * 50}%`, [delta > 0 ? 'left' : 'right']: '50%', opacity: 0.9 }} />
          ) : null;
          return (
            <div>
              <div style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, color: d.text, marginBottom: t.space.xs }}>
                {`What moves ${outputName}${outputUnit ? ` (${outputUnit})` : ''}`}
              </div>
              <p style={{ fontSize: t.fontSize.xs, color: d.textMuted, margin: `0 0 ${t.space.sm}` }}>
                {`Final value at the model's own settings: ${formatMetricNumber(base)}. Each parameter moved ±${tornadoDims.pct}% on its own. `}
                <span style={{ color: d.accent }}>■</span>{` +${tornadoDims.pct}%   `}<span style={{ color: d.danger }}>■</span>{` −${tornadoDims.pct}%`}
              </p>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ borderCollapse: 'collapse', fontSize: t.fontSize.xs, width: '100%' }}>
                  <thead>
                    <tr>
                      <th style={sensTh}>Parameter</th>
                      <th style={sensTh}>{`−${tornadoDims.pct}%`}</th>
                      <th style={{ ...sensTh, minWidth: '160px' }}>Effect</th>
                      <th style={sensTh}>{`+${tornadoDims.pct}%`}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(r => (
                      <tr key={r.id}>
                        <td style={{ ...sensTd, whiteSpace: 'nowrap', color: d.text }}>{r.name}</td>
                        <td style={sensTd} title={r.ok ? String(r.low) : undefined}>{r.ok ? changeFromBase(r.low, base) : 'failed'}</td>
                        <td style={{ ...sensTd, position: 'relative', height: '16px' }}>
                          {r.ok && (
                            <div style={{ position: 'relative', height: '16px' }}>
                              <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: '1px', background: d.border }} />
                              {seg(r.lowDelta, d.danger, `−${tornadoDims.pct}%`)}
                              {seg(r.highDelta, d.accent, `+${tornadoDims.pct}%`)}
                            </div>
                          )}
                        </td>
                        <td style={sensTd} title={r.ok ? String(r.high) : undefined}>{r.ok ? changeFromBase(r.high, base) : 'failed'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {status === 'complete' && mode !== 'monteCarlo' && mode !== 'tornado' && chartData.length > 0 && (
          <div>
            <ResultsChart
              mode="overlay"
              data={chartData}
              series={okResults.map(r => {
                const isBaseRun = baseIdx >= 0 && results[baseIdx] === r;
                return { key: r.label, label: isBaseRun ? `${r.label} · base` : r.label, unit: outputs.find(o => o.id === outputId)?.unit, ...(isBaseRun ? { strokeWidth: 4 } : {}) };
              })}
              hiddenKeys={hiddenKeys}
              onToggleKey={toggleKey}
              xLabel={xAxisLabel(model?.experimentDefaults, dateMode)}
              dateMode={dateMode}
              timeUnit={model?.experimentDefaults?.timeUnit}
              exportFilename={`sensitivity_${param?.name || 'sweep'}.png`}
            />
            {changes.length > 0 && (
              <p role="status" style={{ fontSize: t.fontSize.sm, color: d.text, margin: `${t.space.lg} 0 0` }}>
                {`Behaviour changes ${changes.length === 1 ? 'once' : `${changes.length} times`} across this sweep: ${changes.slice(0, 3).map(c => `between ${c.from.label} (${c.from.shape}) and ${c.to.label} (${c.to.shape})`).join('; ')}${changes.length > 3 ? '; …' : ''}.`}
              </p>
            )}
            <div style={{ overflowX: 'auto', marginTop: t.space.lg }}>
              <table style={{ borderCollapse: 'collapse', fontSize: t.fontSize.xs, width: '100%' }}>
                <thead>
                  <tr>
                    <th style={sensTh}>Run</th>
                    <th style={sensTh}>{`${atTime !== '' ? `Value at ${atTime}` : 'Final value'}${outputUnit ? ` (${outputUnit})` : ''}`}</th>
                    {baseRow && <th style={sensTh} title="Difference in the final value from the base run">vs base</th>}
                    <th style={sensTh}>Min</th>
                    <th style={sensTh}>Max</th>
                    <th style={sensTh} title="What the output does over the run">Behaviour</th>
                    {extraOutputIds.map(id => <th key={id} style={sensTh}>{`${outputs.find(o => o.id === id)?.name || id}${outputs.find(o => o.id === id)?.unit ? ` (${outputs.find(o => o.id === id).unit})` : ''}`}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {tableRows.map(({ r, final, lo, hi, isBase, shape, extras }) => (
                    <tr key={r.label} style={isBase ? { background: d.surfaceAlt } : undefined}>
                      <td style={{ ...sensTd, whiteSpace: 'nowrap', fontWeight: isBase ? t.fontWeight.semibold : undefined }}>{r.label}{isBase ? ' · base' : ''}</td>
                      <td style={sensTd} title={typeof final === 'number' ? String(final) : undefined}>{formatMetricNumber(final)}</td>
                      {baseRow && <td style={sensTd}>{isBase ? '—' : changeFromBase(final, baseRow.final)}</td>}
                      <td style={sensTd} title={typeof lo === 'number' ? String(lo) : undefined}>{formatMetricNumber(lo)}</td>
                      <td style={sensTd} title={typeof hi === 'number' ? String(hi) : undefined}>{formatMetricNumber(hi)}</td>
                      <td style={{ ...sensTd, whiteSpace: 'nowrap', ...(shape !== shapeRef ? { color: d.text, fontWeight: t.fontWeight.semibold } : {}) }} title={shape !== shapeRef ? `Different from ${baseRow ? 'the base run' : 'the first run'}: ${shapeRef}` : undefined}>{shape}{shape !== shapeRef ? ' ⚑' : ''}</td>
                      {extras.map((v, k) => <td key={k} style={sensTd} title={typeof v === 'number' ? String(v) : undefined}>{formatMetricNumber(v)}{!isBase && baseRow && pctFromBase(v, baseRow.extras[k]) ? ` (${pctFromBase(v, baseRow.extras[k])})` : ''}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {failedResults.length > 0 && (
              <p style={{ color: d.danger, fontSize: t.fontSize.xs, marginTop: t.space.sm }}>
                {`${failedResults.length} run(s) failed validation: ${failedResults.map(r => r.label).join(', ')}`}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
