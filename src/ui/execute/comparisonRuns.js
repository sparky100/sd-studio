// Builds the "comparison runs" entries that the results views take as
// `comparisons` / `comparisonRuns` — one entry per variant, each with its
// own series list and chart data.
//
// It lives here rather than in ScenarioPanel.jsx because two surfaces
// need it: the Run tab's Scenarios panel, and the published simulator's
// case comparison. The public page should not pull the whole scenario
// panel into its bundle to reach one function.
//
// A: multi-variable comparison — replaces the old single-`outputId` overlay
// chart. `results` is useBatchSimulation's own [{label, result, error}],
// order-preserving 1:1 with the runs array that produced them (results[0]
// is always Baseline). `variants` is a snapshot of {id, name} for the
// scenarios/cases actually part of THIS run, captured when the run was
// started — the live selection state can keep changing while a run is in
// flight or after it completes, so results[i+1] must be paired against
// what was true when the run started, not the current selection.
// `series` rides along too (same `seriesList` every entry, and the
// baseline, are built from — every variant shares the base model's
// structure, only override VALUES differ) so this is a drop-in
// ResultsCanvas `comparisons` entry, Overlay view included.
//
// `runsMeta` (optional): the exact per-variant array the run was built
// from, index-aligned with `results` — attaches `result`/`model`/
// `config`/`seed` to each entry, which ResultsTable.jsx's JSON/Markdown
// export needs. Defaults to `[]` so an omitted/absent runsMeta just
// degrades to today's id/label/series/chartData-only entries.
import { buildChartData } from './resultsSeries.js';

export function buildComparisonRuns(results, variants, seriesList, experimentDefaults, runsMeta = []) {
  if (!results) return [];
  const out = [];
  for (let i = 0; i < variants.length; i++) {
    const r = results[i + 1]; // +1: results[0] is the baseline
    if (!r || !r.result) continue;
    const meta = runsMeta[i + 1];
    out.push({
      id: variants[i].id, label: variants[i].name, series: seriesList,
      chartData: buildChartData(r.result, seriesList, experimentDefaults),
      result: r.result, model: meta?.modelJson, config: meta?.config, seed: meta?.config?.seed, runAt: null,
    });
  }
  return out;
}

export default buildComparisonRuns;
