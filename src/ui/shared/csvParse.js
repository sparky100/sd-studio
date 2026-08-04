// Shared CSV parser for importing time-series or x-y data points.
// Used by table-function import, evidence dataPoints import, and reference-mode
// sketch import. Tolerates comma or tab delimiters and optional header rows.

const DELIMITERS = [',', '\t'];

function detectDelimiter(line) {
  for (const d of DELIMITERS) {
    if (line.includes(d)) return d;
  }
  return ',';
}

function looksLikeHeader(parts) {
  if (parts.length < 2) return false;
  const first = String(parts[0]).trim().toLowerCase();
  const second = String(parts[1]).trim().toLowerCase();
  const headers = ['time', 'date', 'x', 'value', 'y', 'observed', 'simulated'];
  return headers.includes(first) || headers.includes(second);
}

export function parseCsv(text, { requireIncreasingX = false } = {}) {
  const lines = text.trim().split(/\r?\n/).filter(l => l.trim() !== '');
  const data = [];
  let startIndex = 0;

  if (lines.length > 0) {
    const delimiter = detectDelimiter(lines[0]);
    const parts = lines[0].split(delimiter).map(p => p.trim());
    if (looksLikeHeader(parts)) startIndex = 1;
  }

  for (let i = startIndex; i < lines.length; i++) {
    const delimiter = detectDelimiter(lines[i]);
    const parts = lines[i].split(delimiter).map(p => p.trim());
    if (parts.length < 2) continue;
    const a = parseFloat(parts[0]);
    const b = parseFloat(parts[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    data.push({ x: a, y: b });
  }

  if (requireIncreasingX) {
    data.sort((p1, p2) => p1.x - p2.x);
  }

  return data;
}

// Convenience wrapper for time-series data stored as { time, value }.
export function parseTimeSeriesCsv(text) {
  return parseCsv(text).map(p => ({ time: p.x, value: p.y }));
}

export function timeSeriesToCsv(points) {
  if (!points || points.length === 0) return 'time,value\n';
  return ['time,value', ...points.map(p => `${p.time},${p.value}`)].join('\n');
}
