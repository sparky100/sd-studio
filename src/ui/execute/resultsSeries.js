// Pure helpers for turning a raw simulation result into chart-ready series —
// shared by ExecutePanel (for its own seriesList/chartData/baseline
// derivations) and the results-view components (ResultsOverlayChart,
// ResultsPerVariableGrid) that render per-series lines.

import { buildRow } from './chartRow.js';
import { getSubscripts, elementsOfSubscripts } from '../../engine/subscriptUtils.js';

export function findVar(id, model) {
  const all = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || [])];
  return all.find(v => v.id === id);
}

// C: human-readable override summary, e.g. "growth_rate = 0.15" — prefills
// SaveSliderRunDialog's default name so it isn't pure friction to use.
// Overrides only ever target Constants and Stocks' initial values
// (listOverridableVariables/applyOverrides.js) — findVar deliberately
// doesn't search model.constants (it's meant for the recorded time-series
// variables charted elsewhere), so this looks constants up separately
// rather than silently falling back to a bare id for the single most
// common case (every Live Parameter Slider override is a constant).
// A subscripted per-element override key is 'id::element'
// (OVERRIDE_ELEMENT_SEP, applyOverrides.js) — split it so the element
// portion still displays (e.g. "growth_rate[North] = 0.15") even though
// the name lookup itself is keyed on the base id.
export function describeOverrides(model, overrides) {
  if (!overrides || Object.keys(overrides).length === 0) return '';
  const constants = model.constants || [];
  return Object.entries(overrides).map(([key, v]) => {
    const [id, element] = key.split('::');
    const name = constants.find(c => c.id === id)?.name || findVar(id, model)?.name || id;
    return `${name}${element ? `[${element}]` : ''} = ${v}`;
  }).join(', ');
}

export function lineStyle(id, model) {
  if ((model.stocks || []).find(s => s.id === id)) return { strokeWidth: 2, strokeDasharray: undefined };
  if ((model.flows || []).find(f => f.id === id)) return { strokeWidth: 1.5, strokeDasharray: '5 3' };
  return { strokeWidth: 1.5, strokeDasharray: '2 2' };
}

export function expandSeries(result, model) {
  if (!result) return [];
  const rangeById = Object.fromEntries((model.subscriptRanges || []).map(r => [r.id, r]));
  const series = [];
  for (const id of Object.keys(result.timeSeries)) {
    const v = findVar(id, model);
    const unit = v?.units ?? v?.outputUnits;
    const subs = getSubscripts(v);
    if (subs.length > 0) {
      // `element` stays the raw '|'-joined composite key (used to index
      // result.timeSeries[id][i][element] in buildChartData below, exactly
      // how integrator.js stores it) — only the display `label` reformats
      // it as comma-separated, one value per dimension.
      for (const element of elementsOfSubscripts(subs, rangeById)) {
        series.push({ key: `${id}::${element}`, id, element, label: `${v.name}[${element.split('|').join(', ')}]`, unit });
      }
    } else {
      series.push({ key: id, id, element: null, label: v?.name || id, unit });
    }
  }
  return series;
}

// Which series keys should start hidden on a fresh run — the engine records
// a time series for every stock/flow/auxiliary unconditionally (see
// src/engine/integrator.js), but experimentDefaults.outputVariables is the
// model author's curated shortlist of what actually matters to look at by
// default. Falls back to "nothing hidden" when outputVariables is absent/
// empty, so models without a curated list keep today's show-everything
// behavior. Matches by each series' underlying variable id (s.id), not its
// key, so a subscripted element key like "id::element" is kept/hidden as a
// whole alongside its sibling elements.
export function computeDefaultHiddenKeys(seriesList, outputVariables) {
  if (!outputVariables || outputVariables.length === 0) return new Set();
  const keep = new Set(outputVariables);
  return new Set(seriesList.filter(s => !keep.has(s.id)).map(s => s.key));
}

export function buildChartData(result, seriesList, experimentDefaults) {
  if (!result || !result.timeAxis) return [];
  return result.timeAxis.map((time, i) => {
    const row = buildRow(time, experimentDefaults);
    for (const s of seriesList) {
      const raw = result.timeSeries[s.id][i];
      const v = s.element !== null ? raw?.[s.element] : raw;
      row[s.key] = typeof v === 'number' ? Math.round(v * 10000) / 10000 : null;
    }
    return row;
  });
}

// Merges one comparison chart-data array into a base one, aligning by TIME
// VALUE (not row index) — a comparison run can have a different SAVEPER/
// startTime/stopTime (3D) than the base run, so index alignment would
// silently pair unrelated timesteps. Both sides' `time` fields already went
// through buildRow's identical `Math.round(t*1000)/1000` rounding, so an
// exact-match Map lookup is the common case; a base-run timestamp with no
// equivalent row in the comparison is left as-is (no `${prefix}key` columns
// added for that row — Recharts treats a missing/undefined dataKey as a
// gap, not a fabricated interpolated point: this never invents data a run
// didn't produce).
function mergeByTimePrefixed(chartData, comparisonChartData, prefix) {
  const byTime = new Map();
  for (const row of comparisonChartData || []) byTime.set(row.time, row);
  return chartData.map(row => {
    const match = byTime.get(row.time);
    if (!match) return row;
    const merged = { ...row };
    for (const key of Object.keys(match)) {
      if (key === 'time' || key === 'date') continue;
      merged[`${prefix}${key}`] = match[key];
    }
    return merged;
  });
}

// 4A (FN-25, widened): merge one or more comparison runs into a base
// chart-data array, keyed `cmp_${comparison.id}_${originalKey}`.
// `comparisons`: [{ id, chartData }] — each chartData built the normal way
// (buildChartData against THAT run's own seriesList/experimentDefaults).
export function mergeComparisonData(chartData, comparisons) {
  if (!comparisons || comparisons.length === 0) return chartData;
  return comparisons.reduce((acc, c) => mergeByTimePrefixed(acc, c.chartData, `cmp_${c.id}_`), chartData);
}

// The single legacy "baseline_" prefix ResultsChart/normalizeOverlayData
// already know how to render — same time-value alignment as
// mergeComparisonData above (this used to be a hand-rolled INDEX-based
// merge in ExecutePanel, which silently mispaired rows whenever the
// baseline run's time axis didn't line up 1:1 with the current run's; 4A
// replaced it with this shared, correct-by-construction helper while
// keeping the `baseline_` key contract identical, so no downstream
// consumer needed to change).
export function mergeBaselineData(chartData, baselineChartData) {
  return mergeByTimePrefixed(chartData, baselineChartData, 'baseline_');
}

// Shared visual distinction for comparison-run overlay lines — fading dash
// pattern per "how far back" a comparison run's slot is, applied uniformly
// by ResultsOverlayChart and ResultsPerVariableGrid so a comparison line
// looks the same regardless of which surface renders it. Slot 0 matches the
// long-standing single-baseline look (solid, opacity 0.55) — the common
// case of exactly one comparison run stays visually identical to the
// pre-4A baseline overlay.
const COMPARISON_LINE_STYLES = [
  { strokeDasharray: undefined, opacity: 0.55 },
  { strokeDasharray: '4 3', opacity: 0.45 },
  { strokeDasharray: '2 2', opacity: 0.4 },
];
export function comparisonLineStyle(index) {
  return COMPARISON_LINE_STYLES[Math.min(index, COMPARISON_LINE_STYLES.length - 1)];
}

// Short on-chart identifier for a comparison run's line ("R1", "R2", …) —
// printed directly at the end of its own line in small-multiple tiles
// (ResultsPerVariableGrid, CausesStripPanel), where a full Recharts
// <Legend> is deliberately turned off (repeating "This run" + every
// comparison label on a dozen tiles would be noise, not signal — see those
// components' own comments). The shared key rendered once above the tiles
// already spells out "R1 = <run label>", but reading a dash pattern or
// opacity level back off a real, curving, often-anti-aliased line is
// unreliable at that size; a short label printed on the line itself isn't.
// Index is the run's position in the `comparisonRuns` array — independent
// of comparisonLineStyle's own tier numbering (ResultsOverlayChart offsets
// that by 1 to reserve its legacy-baseline look; the badge doesn't need to
// track that, it just names which run, not which dash tier).
export function comparisonRunBadge(index) {
  return `R${index + 1}`;
}
