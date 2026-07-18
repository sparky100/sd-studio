// Pure formatting function — builds a CSV string from a simulation result.
// No React, no DOM — the download trigger (Blob + anchor) lives in the UI
// component that calls this, consistent with reportGenerator.js's split
// between pure formatting and browser-only output triggering.

function getVariableName(id, model) {
  const all = [
    ...(model.stocks || []),
    ...(model.flows || []),
    ...(model.auxiliaries || []),
    ...(model.constants || []),
  ];
  return all.find(v => v.id === id)?.name || id;
}

function csvField(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildResultsCsv(result, model) {
  if (!result || !result.timeAxis) return '';
  const ids = Object.keys(result.timeSeries);
  const header = ['time', ...ids.map(id => getVariableName(id, model))].map(csvField).join(',');
  const rows = result.timeAxis.map((time, i) => {
    const cells = [time, ...ids.map(id => result.timeSeries[id][i])];
    return cells.map(csvField).join(',');
  });
  return [header, ...rows].join('\n');
}
