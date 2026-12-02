// Pure helpers for turning a raw simulation result into chart-ready series —
// shared by ExecutePanel (for its own seriesList/chartData/baseline
// derivations) and the results-view components (ResultsOverlayChart,
// ResultsPerVariableGrid) that render per-series lines.

import { buildRow } from './chartRow.js';
import { getSubscripts, elementsOfSubscripts } from '../../engine/subscriptUtils.js';
import { groupItemsBySections, orderItemsBySections } from '../../engine/outputGroups.js';
import { aggregateRuleForUnits } from '../../engine/statementTable.js';
import { ALL_SEGMENTS, SEPARATE_SEGMENTS } from '../../engine/segments.js';

export { ALL_SEGMENTS, SEPARATE_SEGMENTS };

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

// Whether an overridable-variable row (listOverridableVariables' shape:
// {id, baseId, kind, ...}) is a boolean constant — an on/off parameter
// whose value is 0 or 1, per the "Boolean (on/off)" checkbox in
// FormsEditor.jsx's Constants form. listOverridableVariables deliberately
// doesn't copy `isBoolean` onto each row (its rows aren't only constants —
// stock-initial rows have no such concept), so callers join back to
// model.constants via `baseId` (a per-element/subscripted row's underlying
// constant) — shared here so LiveParameterSliders.jsx,
// ResultsParametersSection.jsx, and ScenarioPanel.jsx's override editor
// don't each re-derive the same lookup.
export function isBooleanConstant(p, model) {
  return !!(model.constants || []).find(c => c.id === (p.baseId || p.id))?.isBoolean;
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

// One consolidated series per subscripted variable: its elements summed, or
// averaged for a per-unit/ratio line (see aggregateRuleForUnits). The
// descriptor carries the elements and the rule; buildChartData does the
// arithmetic at each step, and buildStatement does the same for the table.
// The label says what it is, so a visitor cannot mistake it for a model
// variable that the author wrote.
export function buildAggregateSeries(result, model) {
  if (!result || !model) return [];
  const rangeById = Object.fromEntries((model.subscriptRanges || []).map(r => [r.id, r]));
  const out = [];
  for (const id of Object.keys(result.timeSeries)) {
    const v = findVar(id, model);
    const subs = getSubscripts(v);
    if (subs.length === 0) continue;
    const elements = elementsOfSubscripts(subs, rangeById);
    if (elements.length === 0) continue;
    const unit = v?.units ?? v?.outputUnits;
    out.push({
      key: `${id}::${ALL_SEGMENTS}`,
      id,
      element: ALL_SEGMENTS,
      label: `${v?.name || id} (all segments)`,
      unit,
      aggregate: aggregateRuleForUnits(unit),
      elements,
    });
  }
  return out;
}

// The segment options for a set of series: every element in model order, and
// — when there is more than one — an "All segments" option. The editor also
// asks for `separate: true`, which adds "Each segment separately" first and
// keeps that as its default reading. No subscripted outputs means no picker.
export function segmentChoicesFor(seriesList, { separate = false } = {}) {
  const seen = new Map();
  for (const s of seriesList || []) {
    if (s.element != null && s.element !== ALL_SEGMENTS && s.element !== SEPARATE_SEGMENTS && !seen.has(s.element)) {
      seen.set(s.element, s.element.split('|').join(', '));
    }
  }
  const elements = [...seen].map(([value, label]) => ({ value, label }));
  if (elements.length <= 1) return elements;
  const choices = [{ value: ALL_SEGMENTS, label: 'All segments' }, ...elements];
  return separate ? [{ value: SEPARATE_SEGMENTS, label: 'Each segment separately' }, ...choices] : choices;
}

// What a surface charts for the chosen segment. Whole-variable series always
// stay; a chosen element keeps its own rows, ALL_SEGMENTS swaps every
// subscripted variable's element series for its one combined series, and
// SEPARATE_SEGMENTS (or null) keeps the long-standing per-element view.
export function seriesForSegment(seriesList, aggregateSeries, choice) {
  if (choice == null || choice === SEPARATE_SEGMENTS) return seriesList;
  if (choice !== ALL_SEGMENTS) {
    return seriesList.filter(s => s.element == null || s.element === choice);
  }
  const aggregateById = new Map((aggregateSeries || []).map(s => [s.id, s]));
  const out = [];
  const seen = new Set();
  for (const s of seriesList) {
    if (s.element == null) { out.push(s); continue; }
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    const aggregate = aggregateById.get(s.id);
    if (aggregate) out.push(aggregate);
  }
  return out;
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

// The value of one series at one stored step. An element reads its own
// value, a whole-variable series reads the number, and a consolidated series
// sums (or averages) the elements present at that step. Used by the chart
// data and the metric cards so both read the same number.
export function seriesValueAt(result, series, i) {
  const raw = result?.timeSeries?.[series.id]?.[i];
  if (series.aggregate) {
    const present = (series.elements || [])
      .map(element => raw?.[element])
      .filter(n => typeof n === 'number' && Number.isFinite(n));
    if (present.length === 0) return null;
    const total = present.reduce((sum, n) => sum + n, 0);
    return series.aggregate === 'mean' ? total / present.length : total;
  }
  return series.element !== null ? raw?.[series.element] : raw;
}

// A series' finite values, for summaries (peak/mean/last).
export function seriesValues(result, series) {
  const raw = result?.timeSeries?.[series.id];
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const v = seriesValueAt(result, series, i);
    if (typeof v === 'number' && Number.isFinite(v)) out.push(v);
  }
  return out;
}

export function buildChartData(result, seriesList, experimentDefaults) {
  if (!result || !result.timeAxis) return [];
  return result.timeAxis.map((time, i) => {
    const row = buildRow(time, experimentDefaults);
    for (const s of seriesList) {
      const v = seriesValueAt(result, s, i);
      row[s.key] = typeof v === 'number' ? Math.round(v * 10000) / 10000 : null;
    }
    return row;
  });
}

// Keeps only the chart data for the series a caller wants to show.
//
// Used by the surfaces that chart a SUBSET of a model's variables — the
// published simulator charts only the outputs its owner exposed. Two
// things have to survive the filter:
//
//   - `date` — the epoch-ms column buildRow adds when the model has a
//     start date and a calendar time unit. Dropping it with the
//     unexposed series silently turns every dated model's axis back
//     into raw simulation time.
//   - the comparison columns (`cmp_<runId>_<seriesKey>`) for the
//     visible series — a comparison view charts the baseline plus one
//     line per case, and losing those columns loses the cases.
//
// The comparison column names are built exactly rather than parsed back
// out of the key: a series key can itself contain underscores, so
// splitting on the last one would be wrong.
export function filterChartDataToSeries(chartData, visibleSeries, comparisonRuns = []) {
  if (!chartData) return [];
  const keys = new Set((visibleSeries || []).map(s => s.key));
  const allowed = new Set();
  for (const run of comparisonRuns || []) {
    for (const s of visibleSeries || []) allowed.add(`cmp_${run.id}_${s.key}`);
  }
  if (keys.size === 0 && allowed.size === 0) return chartData;
  return chartData.map(row => {
    const out = { time: row.time };
    for (const [k, v] of Object.entries(row)) {
      if (k === 'time' || k === 'date' || keys.has(k) || allowed.has(k)) out[k] = v;
    }
    return out;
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
//
// There are SIX tiers, not three. The published simulator's case
// comparison draws one line per published case, and with only three
// tiers a fourth case was drawn with the third's IDENTICAL dash and
// opacity — two cases the reader could not tell apart on any chart, with
// no indication that anything was wrong. Six distinguishable patterns is
// the practical ceiling before a chart turns to soup, so it is also the
// ceiling on how many cases a published simulator may compare.
//
// (The Run tab's own comparison is still capped at three — MAX_COMPARISON_RUNS
// in RunComparisonPicker.jsx. That cap is now a legibility choice rather
// than a technical limit.)
const COMPARISON_LINE_STYLES = [
  { strokeDasharray: undefined, opacity: 0.55 },
  { strokeDasharray: '7 3', opacity: 0.5 },
  { strokeDasharray: '2 2', opacity: 0.45 },
  { strokeDasharray: '9 3 2 3', opacity: 0.4 },
  { strokeDasharray: '1 3', opacity: 0.45 },
  { strokeDasharray: '4 2 1 2', opacity: 0.4 },
];
export function comparisonLineStyle(index) {
  return COMPARISON_LINE_STYLES[Math.min(index, COMPARISON_LINE_STYLES.length - 1)];
}

// How many comparison runs can be told apart from one another — one per
// line style tier. Beyond this, two runs would be drawn identically, so
// a surface that can publish more than this must refuse rather than
// mislead.
export const MAX_DISTINGUISHABLE_COMPARISONS = COMPARISON_LINE_STYLES.length;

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

// Resolves ANY variable id — stock, flow, auxiliary, OR constant (findVar
// above only searches the first three, since it's built for the recorded
// time-series variables the results views chart) — to its sub-model
// membership. Falls back to the legacy `sectorId` field, same fallback
// modelNormalize.js's additive sectors -> subModels migration establishes
// elsewhere (normalizeSubModels always runs before UI code sees a model,
// but this stays defensive rather than assuming that).
export function subModelIdFor(id, model) {
  const all = [
    ...(model.stocks || []), ...(model.flows || []),
    ...(model.auxiliaries || []), ...(model.constants || []),
  ];
  const v = all.find(x => x.id === id);
  return v?.subModelId ?? v?.sectorId ?? null;
}

// Groups an arbitrary array of items (series rows, parameter rows, …)
// by sub-model, via `resolveId(item)` naming the underlying model variable id
// each item belongs to (defaults to `item.id`, series rows' own shape;
// ResultsParametersSection.jsx passes `p => p.baseId` instead, since a
// subscripted parameter row's `id` is a composite `id::element` key).
//
// Returns `null` — "don't group, render flat" — when the model defines no
// sub-models at all, or when grouping wouldn't actually separate anything
// (e.g. sub-models exist but nothing's assigned to any of them, collapsing
// to a single bucket). Every caller renders its ordinary flat layout,
// byte-identical to before this existed, in either case — grouping is
// purely additive for a model that actually uses sub-models (user ask:
// "if sub models have been used").
//
// Otherwise returns an ordered array of `{ subModel, items }`, one per
// `model.subModels` entry with >=1 matching item (in `model.subModels`
// order), plus a trailing `{ subModel: null, items }` "Ungrouped" bucket
// only when at least one item didn't match a sub-model.
export function groupBySubModel(items, model, resolveId = item => item.id) {
  const subModels = model.subModels || model.sectors || [];
  if (subModels.length === 0) return null;
  const byId = new Map(subModels.map(sm => [sm.id, { subModel: sm, items: [] }]));
  const ungrouped = { subModel: null, items: [] };
  for (const item of items) {
    const smId = subModelIdFor(resolveId(item), model);
    (byId.get(smId) || ungrouped).items.push(item);
  }
  const groups = [...byId.values()].filter(g => g.items.length > 0);
  if (ungrouped.items.length > 0) groups.push(ungrouped);
  return groups.length > 1 ? groups : null;
}

// The per-group `hiddenKeys` set fed into ResultsMetricCards/
// ResultsOverlayChart/ResultsPerVariableGrid so rendering the SAME
// component once per sub-model group (from groupBySubModel's series-shaped
// groups) shows only that group's variables — no changes needed inside
// those three components at all, since they already filter by hiddenKeys
// for the unrelated "Series" show/hide affordance; this reuses that exact
// mechanism instead of teaching each component a second grouping concept.
export function maskToGroup(hiddenKeys, allSeries, groupSeries) {
  const groupKeys = new Set(groupSeries.map(s => s.key));
  const masked = new Set(hiddenKeys);
  for (const s of allSeries) if (!groupKeys.has(s.key)) masked.add(s.key);
  return masked;
}

// The modeller's output sections (engine/outputGroups.js), in section order, or
// null — render flat — when there are none. NOT used to regroup the results
// views: sub-model grouping stays there (product decision, October 2026).
// These helpers exist for the surfaces where the modeller's order is what a
// reader wants — the financial table still to come — and delegate to the
// engine so a surface and the CSV cannot order differently.
export function groupBySection(items, model, resolveId = item => item.id) {
  return groupItemsBySections(items, model, resolveId);
}

// The table's columns, ordered by section, with the groups needed for a
// two-tier header: `{ groups: [{ section, items }], items }`. Null when there
// is nothing to separate. Reserved for the financial table (see above).
export function orderColumnsBySection(columns, model) {
  return orderItemsBySections(columns, model);
}
