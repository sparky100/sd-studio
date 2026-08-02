// Pure helpers for turning a raw simulation result into chart-ready series —
// shared by ExecutePanel (for its own seriesList/chartData/baseline
// derivations) and the results-view components (ResultsOverlayChart,
// ResultsPerVariableGrid) that render per-series lines.

import { buildRow } from './chartRow.js';

export function findVar(id, model) {
  const all = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || [])];
  return all.find(v => v.id === id);
}

export function lineStyle(id, model) {
  if ((model.stocks || []).find(s => s.id === id)) return { strokeWidth: 2, strokeDasharray: undefined };
  if ((model.flows || []).find(f => f.id === id)) return { strokeWidth: 1.5, strokeDasharray: '5 3' };
  return { strokeWidth: 1.5, strokeDasharray: '2 2' };
}

export function expandSeries(result, model) {
  if (!result) return [];
  const ranges = Object.fromEntries((model.subscriptRanges || []).map(r => [r.id, r]));
  const series = [];
  for (const id of Object.keys(result.timeSeries)) {
    const v = findVar(id, model);
    const unit = v?.units ?? v?.outputUnits;
    if (v?.subscript && ranges[v.subscript]) {
      for (const element of ranges[v.subscript].elements) {
        series.push({ key: `${id}::${element}`, id, element, label: `${v.name}[${element}]`, unit });
      }
    } else {
      series.push({ key: id, id, element: null, label: v?.name || id, unit });
    }
  }
  return series;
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
