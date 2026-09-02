import { useState, useRef, useEffect, useMemo } from 'react';
import { useSimulation } from './useSimulation.js';
import ResultsTable from './ResultsTable.jsx';
import RunControls from './RunControls.jsx';
import RunSettingsPanel from './RunSettingsPanel.jsx';
import GoalsPanel, { evaluateGoals } from './GoalsPanel.jsx';
import RealityChecksPanel from './RealityChecksPanel.jsx';
import LiveParameterSliders from './LiveParameterSliders.jsx';
import ResultsOverlayChart from './ResultsOverlayChart.jsx';
import ResultsPerVariableGrid from './ResultsPerVariableGrid.jsx';
import ResultsFlowReplay from './ResultsFlowReplay.jsx';
import CausesStripPanel from './CausesStripPanel.jsx';
import ErrorBoundary from '../shared/ErrorBoundary.jsx';
import ResultsMetricCards from './ResultsMetricCards.jsx';
import ResultsParametersSection from './ResultsParametersSection.jsx';
import ResultsSection from './ResultsSection.jsx';
import ResultsSubGroup from './ResultsSubGroup.jsx';
import SaveSliderRunDialog from './SaveSliderRunDialog.jsx';
import { expandSeries, buildChartData, computeDefaultHiddenKeys, mergeComparisonData, mergeBaselineData, describeOverrides, groupBySubModel, maskToGroup } from './resultsSeries.js';
import { createRun, createScenario } from '../../db/models.js';
import { useRunComparison } from './useRunComparison.js';
import { applyOverrides } from '../../engine/applyOverrides.js';
import { findErrorVariable } from './errorVariableLink.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { useMediaQuery } from '../shared/useMediaQuery.js';
import { labelFor } from '../../shared/nodeLabels.js';
import { useTimeAxisMode } from '../shared/charts/useTimeAxisMode.js';
import TimeAxisToggle from '../shared/charts/TimeAxisToggle.jsx';

const ENGINE_VERSION = typeof import.meta !== 'undefined' && import.meta.env
  ? (import.meta.env.VITE_ENGINE_VERSION || '0.1.0')
  : '0.1.0';

// View options — include Flow when a result exists. Per variable first:
// small-multiple, one-scale-per-variable charts are the more generally
// useful first read of a run than one shared-axis Overlay ("the per
// variable outputs are the most useful" — user report).
const VIEW_OPTIONS = ['Per variable', 'Overlay', 'Table', 'Flow'];

// Composes the run/results view out of RunControls (toolbar), RunSettingsPanel
// and GoalsPanel (inline collapsible sections), the three results-view
// renderers (ResultsOverlayChart / ResultsPerVariableGrid / ResultsTable /
// ResultsFlowReplay), and LiveParameterSliders. Owns the state and derived
// data (displayResult, seriesList, chartData, goalsEval, …) that these pieces
// need, since most of it depends on `result` from useSimulation() plus
// `simulationResult` from the parent.
export default function ExecutePanel({ model, validationErrors = [], userId, onResult, simulationResult, onChange, onFocusVariable, zenMode, onZenModeChange, onBeforeRun, runComparison }) {
  const { C: d } = useTheme();
  const { run, cancel, status, result, error } = useSimulation();
  const [resolvedSeed, setResolvedSeed] = useState(null);
  const [snapshotRef, setSnapshotRef] = useState(null);
  const [view, setView] = useState('Per variable'); // 'Overlay' | 'Per variable' | 'Table' | 'Flow' -- Per variable is the default landing view (see VIEW_OPTIONS above)
  const [showSettings, setShowSettings] = useState(false);
  const [showGoals, setShowGoals] = useState(false);
  const [showRealityChecks, setShowRealityChecks] = useState(false);
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);
  // Matches ResultsFlowReplay.jsx's own breakpoint for switching from the
  // side-by-side canvas/chart layout to its stacked fallback -- the
  // hidden-overflow trick below only pays for itself in side-by-side mode
  // (see the comment above the root style).
  const isTablet = useMediaQuery(`(max-width: ${t.breakpoints.tablet}px)`);
  const isSliderRun = useRef(false);
  const sliderOverridesRef = useRef(null); // stores current slider overrides for scenario save
  // C: "Save this preview" now opens SaveSliderRunDialog to ask for a name
  // instead of calling saveSliderRun directly — see the dialog's own render
  // below and its onConfirm/onClose wiring.
  const [savingSliderRun, setSavingSliderRun] = useState(false);
  // Stores the last non-slider run for comparison — real state, not a plain
  // ref: baselineSeries/baselineChartData below (useMemo) depend on this
  // value, and a useMemo's dependency check only runs at render time.
  // Mutating a ref's .current doesn't itself schedule a re-render, so those
  // memos used to only pick up a just-saved baseline the NEXT time some
  // unrelated state change happened to re-render this component (e.g.
  // setRunSaved('saved') after the createRun() promise resolved) — if that
  // save failed (network drop; the .catch only logs), no re-render was ever
  // scheduled, leaving the baseline-comparison overlay stale indefinitely.
  const [baselineRef, setBaselineRef] = useState(null);
  const [showBaseline, setShowBaseline] = useState(false);
  // Tracks the most recent non-slider run's own result, independent of
  // baselineRef — see the bug note by setBaselineRef below for why this
  // can't just be "whatever baselineRef currently holds".
  const lastRealResultRef = useRef(null);
  // 4A (FN-25, widened): additional saved-run comparisons beyond the single
  // in-memory baseline above — picked via RunComparisonPicker (RunControls).
  // The selection + cache now live in the shared useRunComparison hook,
  // normally instantiated by ModelDetail and threaded in as `runComparison`
  // so the Run tab and Run History share ONE selection (and it survives
  // top-level tab switches, which unmount this whole subtree). The local
  // instance is only a standalone fallback for direct mounts (tests) — the
  // hook must be called unconditionally either way, so this costs nothing.
  const localRunComparison = useRunComparison();
  const { ids: comparisonRunIds, cache: comparisonRunCache, toggle: toggleComparisonRun } = runComparison ?? localRunComparison;
  const [runSaved, setRunSaved] = useState(null); // null | 'saved' | 'error'
  // 4C (FN-14): causes-strip trace root — null when closed. Keyed on this
  // value in the render below so opening a NEW trace (a different root id)
  // remounts CausesStripPanel with a fresh drill path, instead of carrying
  // over a stale breadcrumb from whatever was traced before.
  const [traceRootId, setTraceRootId] = useState(null);
  const [scrubIndex, setScrubIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showSparklines, setShowSparklines] = useState(false);
  const [hiddenKeys, setHiddenKeys] = useState(new Set());

  const displayResult = result || simulationResult;

  // Axis toggle for the results views below — shared by every surface
  // (Overlay / Per variable / Table / Flow replay) so switching it on the
  // Run tab changes the whole run view together. Only offers "Actual dates"
  // when the model's Start Date + Time unit can actually produce them.
  const { dateMode, canToggle: canToggleTimeAxis, setShowDates: setTimeAxisDates } = useTimeAxisMode(model.experimentDefaults);

  function toggleSeriesKey(key) {
    setHiddenKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  async function handleRun(overrides) {
    // PR 2E2 (D4): flush any pending autosave so the persisted model_json
    // matches what this run actually simulates against — the run itself
    // already snapshots the live in-memory `model` below regardless, so
    // this doesn't affect correctness of THIS run, only whether Run
    // History later shows the model as it existed at run time. Fire-and-
    // forget: nothing here waits on it, a slow/failed save shouldn't
    // delay or block running the simulation.
    onBeforeRun?.();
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
      timeUnit: ed.timeUnit,
      startDate: ed.startDate,
    };

    isSliderRun.current = !!overrides;
    if (overrides) sliderOverridesRef.current = overrides;
    run(snapshot, config);
  }

  // Surface the latest completed result to the parent
  useEffect(() => {
    if (status === 'complete' && result) onResult?.(result);
  }, [status]);

  // Save a slider-run result as a permanent run record and scenario
  // (user-initiated). `name` (C): user-supplied via SaveSliderRunDialog —
  // applied to BOTH writes below, replacing the old unconditional literal
  // "Slider <time>"/"Slider <date>" auto-names, which told a user nothing
  // about what a saved preview actually contained ("saving as Slide[r]
  // isn't helpful" — user report). The date/seed provenance suffix on the
  // run label is kept, matching the non-slider auto-save's own
  // "<name> — date — seed" convention below.
  function saveSliderRun(name) {
    if (!displayResult || !snapshotRef || !userId) return;
    const ed = snapshotRef.experimentDefaults || {};
    const runLabel = `${name} — ${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} — ${resolvedSeed}`;
    // Save as scenario for comparison
    if (snapshotRef.id && sliderOverridesRef.current) {
      createScenario(snapshotRef.id, userId, name, sliderOverridesRef.current);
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
        timeUnit: ed.timeUnit,
        startDate: ed.startDate,
        // E follow-up: lets HistoryPanel show a "Slider" source badge
        // without sniffing the run_label string for a literal "Slider"
        // prefix — a real marker survives an inline rename intact.
        sourceType: 'slider',
      },
      results: displayResult, run_label: runLabel, notes: '',
    }).then(({ error: err }) => {
      // Only ever report success once the write actually succeeds — this
      // used to also fire unconditionally right after the call was
      // scheduled (see below), so a failed save (offline, RLS denial)
      // still showed "✓ Run saved" with no indication anything went wrong.
      if (err) { console.error('Failed to save slider run:', err); setRunSaved('error'); setTimeout(() => setRunSaved(null), 6000); }
      else { setRunSaved('saved'); setTimeout(() => setRunSaved(null), 4000); }
    });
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
          timeUnit: ed.timeUnit,
          startDate: ed.startDate,
        },
        results: result,
        run_label: runLabel,
        notes: '',
      };
      // Store the PREVIOUS non-slider run as the comparison baseline, not
      // this one — a since-fixed bug here set baselineRef to `result`,
      // i.e. this run's own just-computed output, which is also exactly
      // what displayResult already equals at this point. The "Baseline"
      // toggle in RunControls therefore always overlaid a run against
      // itself: identical lines, no visible difference, indistinguishable
      // from doing nothing. lastRealResultRef holds the previous run
      // across any slider previews in between (which never update it),
      // so this rolls the baseline forward one real run at a time.
      setBaselineRef(lastRealResultRef.current);
      lastRealResultRef.current = result;
      createRun(runRecord).then(({ error: err }) => {
        // R3 (Run Integrity): a failed write must be visible, not just
        // logged — the whole point of Run History is that a completed run
        // is durably recorded, so silently swallowing the error here would
        // let a user believe a run is saved when it never reached the DB.
        if (err) { console.error('Failed to write run record:', err); setRunSaved('error'); setTimeout(() => setRunSaved(null), 6000); }
        else { setRunSaved('saved'); setTimeout(() => setRunSaved(null), 4000); }
      });
    }
  }, [status]);

  const seriesList = useMemo(() => expandSeries(displayResult, model), [displayResult, model]);
  // Metrics section badge is the TOTAL recorded series count (below), which
  // rarely matches how many cards ResultsMetricCards actually renders (it
  // filters to the curated Output Variables via hiddenKeys) — this drives
  // the badge's tooltip so that gap is explained rather than silent.
  const visibleMetricCount = seriesList.filter(s => !hiddenKeys.has(s.key)).length;

  // Reset scrub position and series-visibility when a new result arrives —
  // see computeDefaultHiddenKeys for why a fresh run doesn't start with
  // every series visible. The Output Variables block in RunSettingsPanel is
  // now the single source of truth for what is recorded; the chart legend
  // click-to-hide is still available as a temporary view filter.
  useEffect(() => {
    if (!displayResult) return;
    setScrubIndex(0);
    setHiddenKeys(computeDefaultHiddenKeys(seriesList, model.experimentDefaults?.outputVariables));
  }, [displayResult]); // eslint-disable-line react-hooks/exhaustive-deps

  // When the user edits Output Variables in Settings, reset the temporary
  // legend hide state so the selected variables reappear (and unselected ones
  // hide) without needing a separate Series panel.
  const outputVarsRef = useRef(null);
  useEffect(() => {
    const outputVars = model.experimentDefaults?.outputVariables || [];
    const prev = outputVarsRef.current;
    outputVarsRef.current = outputVars;
    if (!displayResult || !prev) return;
    if (JSON.stringify(prev) !== JSON.stringify(outputVars)) {
      setHiddenKeys(computeDefaultHiddenKeys(seriesList, outputVars));
    }
  }, [model.experimentDefaults?.outputVariables, displayResult, seriesList]);

  const chartData = useMemo(() => buildChartData(displayResult, seriesList, model.experimentDefaults), [displayResult, seriesList, model.experimentDefaults]);
  const baselineSeries = useMemo(
    () => (baselineRef ? expandSeries(baselineRef, model) : []),
    [baselineRef, model]
  );
  const baselineChartData = useMemo(
    () => (baselineRef ? buildChartData(baselineRef, baselineSeries, model.experimentDefaults) : []),
    [baselineRef, baselineSeries, model.experimentDefaults]
  );
  const hasData = chartData.length > 0 && seriesList.length > 0;
  // Merge baseline values into chart data for overlay comparison — 4A:
  // aligned by time value (mergeBaselineData), not row index, so a baseline
  // run recorded under a different SAVEPER/startTime still overlays
  // correctly instead of silently pairing unrelated timesteps.
  const combinedChartData = useMemo(() => (showBaseline && baselineChartData.length > 0
    ? mergeBaselineData(chartData, baselineChartData)
    : chartData), [showBaseline, baselineChartData, chartData]);

  // 4A (FN-25, widened): additional saved-run comparisons, resolved from
  // comparisonRunIds + comparisonRunCache into {id, label, series, chartData}
  // — series/chartData built against EACH run's OWN snapshot/config (a
  // comparison run's model may differ from the live model, same as
  // ResultsSummaryPanel's `snapshot = run?.model_snapshot || model`
  // convention), so a comparison stays correct even after the live model
  // has since changed. Runs still being fetched (in comparisonRunIds but
  // not yet in the cache) are silently skipped — they'll appear the render
  // after their getRun() resolves.
  const comparisonRuns = useMemo(() => {
    const out = [];
    for (const id of comparisonRunIds) {
      const run = comparisonRunCache.get(id);
      if (!run || !run.results) continue;
      const runModel = run.model_snapshot || model;
      const series = expandSeries(run.results, runModel);
      out.push({
        id, label: run.run_label || 'Untitled run', series, chartData: buildChartData(run.results, series, run.experiment_config),
        // Only read by ResultsTable.jsx's JSON/Markdown export — see
        // ResultsShell.jsx's identical comparisons memo for why.
        runAt: run.run_at, seed: run.base_seed, config: run.experiment_config, model: runModel, result: run.results,
      });
    }
    return out;
  }, [comparisonRunIds, comparisonRunCache, model]);

  // Describes the CURRENT/live run (this session's just-run simulation, not
  // yet — or never — saved) for ResultsTable.jsx's JSON/Markdown export,
  // the same shape a saved run's `runMeta` already takes in
  // ResultsSummaryPanel.jsx. `snapshotRef` is the model actually simulated
  // (overrides applied, if any) — falls back to the live `model` before the
  // first run.
  const liveRunMeta = useMemo(() => {
    const ed = model.experimentDefaults || {};
    return {
      id: null, label: model.name || 'Current run', runAt: null, seed: resolvedSeed,
      config: {
        integrationMethod: ed.integrationMethod, dt: ed.dt, stopTime: ed.stopTime, warmupPeriod: ed.warmupPeriod,
        stochasticTerms: ed.stochasticTerms, timeUnit: ed.timeUnit, startDate: ed.startDate,
      },
      model: snapshotRef || model,
    };
  }, [model, resolvedSeed, snapshotRef]);

  // Sub-model grouping for Metrics/Overlay/Per variable — null (render
  // flat, as before) unless the model actually uses sub-models. Against
  // `model` (not `liveRunMeta.model`) to match what `seriesList` itself was
  // already built from (expandSeries(displayResult, model)) and what
  // ResultsMetricCards/ResultsOverlayChart/ResultsPerVariableGrid already
  // receive as their own `model` prop below — same reasoning
  // ResultsSummaryPanel.jsx's identical memo documents.
  const subModelGroups = useMemo(() => groupBySubModel(seriesList, model), [seriesList, model]);

  // Grid/Table have no separate legacy "baseline" mechanism (unlike the
  // Overlay chart) — the quick baseline, when shown, joins the same
  // comparisons list under id 'baseline' so those two surfaces render it
  // exactly like any other comparison run.
  const gridTableComparisons = useMemo(() => (
    showBaseline && baselineRef
      ? [{ id: 'baseline', label: 'Baseline', series: baselineSeries, chartData: baselineChartData }, ...comparisonRuns]
      : comparisonRuns
  ), [showBaseline, baselineRef, baselineSeries, baselineChartData, comparisonRuns]);
  const gridChartData = useMemo(() => mergeComparisonData(chartData, gridTableComparisons), [chartData, gridTableComparisons]);
  // Overlay keeps its own combinedChartData (baseline_ prefix, above) and
  // layers the EXTRA comparison runs on top under their cmp_ prefixes —
  // baseline isn't duplicated into comparisonRuns here since it already has
  // its dedicated baseline_ columns.
  const overlayChartData = useMemo(() => mergeComparisonData(combinedChartData, comparisonRuns), [combinedChartData, comparisonRuns]);

  const showResults = status === 'complete' || (simulationResult && !result);

  // Diagram (Flow) view's zen-mode toggle (⛶/Escape) only exists inside
  // ResultsFlowReplay.jsx itself, which (like the rest of the results
  // block) only mounts once showResults is true — so gating on `view`
  // alone would auto-engage zen mode on first load, before any run,
  // hiding RunControls (the Run button) with nothing rendered underneath
  // able to turn it back off: a genuine dead end (regression report).
  // Requiring showResults too means zen mode only ever turns on once
  // there's actually a Flow-view result to look at, i.e. once its own
  // exit control is guaranteed to be mounted. Depends on `view` and
  // `showResults`, not `zenMode` itself, so a manual toggle while still on
  // a shown Flow view isn't immediately fought by this effect re-firing.
  useEffect(() => {
    onZenModeChange?.(!!(view === 'Flow' && showResults));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, showResults]);

  // Evaluate goals against the latest result
  const goalsEval = displayResult && model.goals ? evaluateGoals(model.goals, displayResult, model) : [];

  return (
    // height:'100%' + this component being the scroll owner (overflowY
    // below) is what lets Flow view's canvas fill the viewport like the
    // Design tab's does -- ExecuteShell.jsx's wrapper is now bounded and
    // non-scrolling for the 'run' tab specifically, so this root needs to
    // both resolve a real height against it AND decide whether to scroll
    // itself. Non-Flow views (Overlay/Per variable/Table) keep scrolling
    // exactly as before, just from this box instead of ExecuteShell's --
    // Flow view gets no outer scroll at all, matching Design, but ONLY in
    // the side-by-side (!isTablet) layout -- that's the one case where a
    // non-scrolling ancestor actually buys something (the canvas filling
    // exact remaining height via flex). In the stacked fallback (isTablet,
    // includes mobile), all of Run's chrome above (RunControls, Live
    // Parameter Sliders, Metrics — especially once expanded) plus the
    // stacked canvas/time-series/table can easily add up to more than a
    // phone's viewport height; clipping instead of scrolling there made
    // whatever didn't fit permanently unreachable (reported: "doesn't let
    // me scroll down if metrics are showing"). Regular document scroll is
    // the right trade-off on a screen too small for the fill trick anyway.
    <div style={{ padding: t.space.md, fontFamily: t.fontFamily, display: 'flex', flexDirection: 'column', minHeight: 0, boxSizing: 'border-box', height: '100%', overflowY: (view === 'Flow' && !isTablet) ? 'hidden' : 'auto' }}>
      {!zenMode && (
        <RunControls
          status={status} onRun={() => handleRun()} onCancel={cancel} validationErrors={validationErrors}
          isMobile={isMobile}
          showSettings={showSettings} onToggleSettings={() => setShowSettings(s => !s)}
          showGoals={showGoals} onToggleGoals={() => setShowGoals(s => !s)}
          showRealityChecks={showRealityChecks} onToggleRealityChecks={() => setShowRealityChecks(s => !s)}
          canSaveRun={isSliderRun.current && status === 'complete' && !!displayResult} onSaveRun={() => setSavingSliderRun(true)}
          runSaved={runSaved}
          resolvedSeed={resolvedSeed}
          hasBaseline={!!baselineRef} showBaseline={showBaseline} onShowBaselineChange={setShowBaseline}
          modelId={model.id} comparisonIds={comparisonRunIds} onToggleComparison={toggleComparisonRun}
          showViewToggle={showResults && hasData} view={view} onViewChange={setView} viewOptions={VIEW_OPTIONS}
        />
      )}

      {/* Error banner — links straight to the impacted variable when the
          message names one findErrorVariable can actually resolve in this
          model, rather than leaving the user to search for it by name. */}
      {status === 'error' && (() => {
        const errorVariable = findErrorVariable(model, error);
        return (
          <div
            role="alert"
            style={{ background: d.danger + '18', border: `1px solid ${d.danger}`, borderRadius: t.radius.md, padding: t.space.md, marginBottom: t.space.lg, fontSize: t.fontSize.sm, color: d.danger }}
          >
            {`Simulation error: ${error}`}
            {errorVariable && onFocusVariable && (
              <>
                {' — '}
                <button
                  onClick={() => onFocusVariable(errorVariable.id)}
                  style={{ background: 'none', border: 'none', padding: 0, color: d.danger, textDecoration: 'underline', cursor: 'pointer', font: 'inherit' }}
                >{`Go to ${labelFor(errorVariable.kind)} "${errorVariable.name}"`}</button>
              </>
            )}
          </div>
        );
      })()}

      {showSettings && <RunSettingsPanel model={model} isMobile={isMobile} onChange={onChange} />}

      {showGoals && <GoalsPanel model={model} onChange={onChange} goalsEval={goalsEval} />}

      {showRealityChecks && <RealityChecksPanel model={model} />}

      {/* Live Parameter Sliders sit above the results they drive (dragging
          one triggers a debounced re-run whose output appears below) rather
          than after them — a control belongs next to what it controls, not
          on the far side of a scroll from it. */}
      {!zenMode && (
        <LiveParameterSliders model={model} onRunWithOverrides={overrides => handleRun(overrides)} />
      )}

      {/* Results: chart / per-variable / table / diagram */}
      {showResults && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', width: '100%', maxWidth: view === 'Flow' || view === 'Per variable' ? '100%' : '900px', margin: '0 auto', gap: t.space.lg }}>
          {/* result is this session's fresh run (useSimulation()'s local
              state, reset on remount); simulationResult is the parent's
              longer-lived copy, which survives switching away to another
              tab and back. Showing simulationResult alone (result is null)
              means we're displaying a run from earlier this session, not
              one that just happened — worth saying so, since opening this
              tab and immediately seeing a chart otherwise reads as "it
              already ran" with no indication it's stale relative to any
              settings changes made since. */}
          {!result && simulationResult && (
            <p style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginBottom: t.space.sm, fontStyle: 'italic' }}>
              Showing your last run this session — click ▶ Run &amp; Save above to run again with the current settings.
            </p>
          )}

          {!zenMode && canToggleTimeAxis && hasData && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: t.space.sm }}>
              <TimeAxisToggle dateMode={dateMode} onChange={setTimeAxisDates} />
            </div>
          )}

          {!zenMode && (
            <ResultsSection
              id="live-metrics" label="Metrics" badge={seriesList.length}
              badgeTitle={`${seriesList.length} variables recorded in this model — showing ${visibleMetricCount} curated output variable${visibleMetricCount === 1 ? '' : 's'} below (change these in ⚙ Settings → Output Variables)`}
              defaultOpen={true}
            >
              {subModelGroups ? subModelGroups.map(g => (
                <ResultsSubGroup key={g.subModel?.id ?? 'ungrouped'} subModel={g.subModel} count={g.items.length}>
                  <ResultsMetricCards result={displayResult} model={model} hiddenKeys={maskToGroup(hiddenKeys, seriesList, g.items)} />
                </ResultsSubGroup>
              )) : (
                <ResultsMetricCards result={displayResult} model={model} hiddenKeys={hiddenKeys} />
              )}
            </ResultsSection>
          )}

          {/* Parameters — the values that actually produced the results
              below (both constants and stock initial conditions), a static
              read-only complement to the editable Live Parameter Sliders
              above: this always answers "what exactly produced what I'm
              looking at right now" even after sliders have been moved (or
              Define edited) without re-running since. */}
          {!zenMode && (
            <ResultsSection id="live-parameters" label="Parameters" defaultOpen={true}>
              <ResultsParametersSection model={liveRunMeta.model} />
            </ResultsSection>
          )}

          {/* Flow renders as a direct child, not wrapped in a ResultsSection
              — its own root already provides the flex:1/minHeight:0 fill
              this container wants, and a "RESULTS" header row with no
              collapse affordance (Flow's canvas is never meant to be
              hidden this way) was just dead chrome above the canvas. Every
              other view keeps the collapsible "Results" section as before. */}
          {view === 'Flow' ? (
            <ResultsFlowReplay
              model={model} displayResult={displayResult}
              scrubIndex={scrubIndex} onScrubIndexChange={setScrubIndex}
              playing={playing} onPlayingChange={setPlaying}
              showSparklines={showSparklines} onShowSparklinesChange={setShowSparklines}
              seriesList={seriesList} chartData={chartData} hiddenKeys={hiddenKeys} onToggleKey={toggleSeriesKey}
              zenMode={zenMode} onZenModeChange={onZenModeChange}
              dateMode={dateMode} canToggleTimeAxis={canToggleTimeAxis} onTimeAxisModeChange={setTimeAxisDates}
            />
          ) : (
            <ResultsSection id="live-charts" label="Results" defaultOpen={true}>
              {!hasData ? (
                <div style={{ height: 320, display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px dashed ${d.border}`, borderRadius: t.radius.md, color: d.textMuted, fontSize: t.fontSize.sm }}>
                  No output variables declared.
                </div>
              ) : view === 'Overlay' ? (
                subModelGroups ? subModelGroups.map(g => {
                  // Unlike ResultsPerVariableGrid below, ResultsOverlayChart's
                  // baselineSeries/comparisonRuns are drawn independently of
                  // its `seriesList` prop (not per-tile) — so narrowing only
                  // `seriesList` per group would still leak every OTHER
                  // group's baseline/comparison lines onto every group's
                  // chart. Both need filtering down to this group's keys too.
                  const groupKeys = new Set(g.items.map(s => s.key));
                  return (
                    <ResultsSubGroup key={g.subModel?.id ?? 'ungrouped'} subModel={g.subModel} count={g.items.length}>
                      <ResultsOverlayChart
                        model={model} seriesList={g.items} combinedChartData={overlayChartData}
                        showBaseline={showBaseline} baselineSeries={baselineSeries.filter(s => groupKeys.has(s.key))}
                        comparisonRuns={comparisonRuns.map(run => ({ ...run, series: run.series.filter(s => groupKeys.has(s.key)) }))}
                        hiddenKeys={hiddenKeys} onToggleKey={toggleSeriesKey} result={displayResult} dateMode={dateMode}
                      />
                    </ResultsSubGroup>
                  );
                }) : (
                  <ResultsOverlayChart model={model} seriesList={seriesList} combinedChartData={overlayChartData} showBaseline={showBaseline} baselineSeries={baselineSeries} comparisonRuns={comparisonRuns} hiddenKeys={hiddenKeys} onToggleKey={toggleSeriesKey} result={displayResult} dateMode={dateMode} />
                )
              ) : view === 'Per variable' ? (
                subModelGroups ? subModelGroups.map(g => (
                  <ResultsSubGroup key={g.subModel?.id ?? 'ungrouped'} subModel={g.subModel} count={g.items.length}>
                    <ResultsPerVariableGrid model={model} seriesList={g.items} chartData={gridChartData} comparisonRuns={gridTableComparisons} hiddenKeys={hiddenKeys} dateMode={dateMode} onTraceVariable={setTraceRootId} />
                  </ResultsSubGroup>
                )) : (
                  <ResultsPerVariableGrid model={model} seriesList={seriesList} chartData={gridChartData} comparisonRuns={gridTableComparisons} hiddenKeys={hiddenKeys} dateMode={dateMode} onTraceVariable={setTraceRootId} />
                )
              ) : (
                <ResultsTable result={displayResult} model={model} comparisons={gridTableComparisons} hiddenKeys={hiddenKeys} dateMode={dateMode} runMeta={liveRunMeta} />
              )}
              {displayResult && (
                <p style={{ fontSize: t.fontSize.xs, color: d.textMuted, marginTop: t.space.sm }}>
                  {`${displayResult.meta?.integrationMethod?.toUpperCase()} · DT=${displayResult.meta?.dt} · ${displayResult.meta?.stepsRecorded} steps · Seed: ${displayResult.meta?.seed} · ${displayResult.meta?.wallClockMs}ms`}
                </p>
              )}
            </ResultsSection>
          )}
        </div>
      )}

      {/* 4C (FN-14): the causes strip renders as a modal overlay — same
          fixed-inset/backdrop convention as ConfirmDialog — rather than
          inline in the results flow, since a drill session can run several
          hops deep and shouldn't fight the page for vertical space. Keyed
          on traceRootId so a NEW trace (different root) starts its own
          fresh drill path instead of resuming a stale one. */}
      {traceRootId && displayResult && (
        <div
          style={{ position: 'fixed', inset: 0, background: d.overlay, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', zIndex: t.zIndex.modal, padding: t.space.lg, boxSizing: 'border-box', overflowY: 'auto' }}
          onClick={e => { if (e.target === e.currentTarget) setTraceRootId(null); }}
        >
          <div style={{ width: '100%', maxWidth: '960px', marginTop: t.space.xl }}>
            <ErrorBoundary
              resetKey={traceRootId}
              fallback={() => (
                <div style={{ background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.md, boxShadow: t.shadow.lg, padding: t.space.md, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: t.space.md }}>
                  <span style={{ color: d.textMuted, fontSize: t.fontSize.sm }}>Something went wrong showing this trace.</span>
                  <button
                    onClick={() => setTraceRootId(null)}
                    style={{ padding: '6px 14px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: 'none', color: d.text, cursor: 'pointer', fontSize: t.fontSize.sm, flexShrink: 0 }}
                  >Close</button>
                </div>
              )}
            >
              <CausesStripPanel
                key={traceRootId}
                model={model} result={displayResult} rootId={traceRootId}
                onClose={() => setTraceRootId(null)}
                comparisonRuns={gridTableComparisons}
                dateMode={dateMode}
              />
            </ErrorBoundary>
          </div>
        </div>
      )}

      {/* C: prompts for a name before actually saving — the
          describeOverrides(...) fallback keeps a sensible non-blank
          default even if sliderOverridesRef.current is somehow empty. */}
      {savingSliderRun && (
        <SaveSliderRunDialog
          defaultName={
            describeOverrides(snapshotRef, sliderOverridesRef.current)
            || `Slider — ${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}`
          }
          onConfirm={name => { saveSliderRun(name); setSavingSliderRun(false); }}
          onClose={() => setSavingSliderRun(false)}
        />
      )}
    </div>
  );
}
