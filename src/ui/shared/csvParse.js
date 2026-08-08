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

// RFC4180-aware table parser: unlike parseCsv above (a plain per-line
// `.split(delimiter)`, fine for simple 2-column x/y data but unable to
// round-trip a quoted field), this handles quoted fields that contain the
// delimiter, an embedded newline, or an escaped ("") double-quote — exactly
// what csvField() in src/reports/csvExport.js produces, so this is the
// counterpart that reads its output back correctly. Delimiter is detected
// once from the first line only (unlike parseCsv's per-line re-detection —
// a data row's own quoted field could otherwise contain a stray tab/comma
// that confuses re-detection here, which parseCsv's simpler 2-column case
// doesn't need to worry about). Returns string[][] — one array of raw cell
// strings per row, un-trimmed except for CRLF normalization; callers that
// need a header→column mapping or numeric coercion do that themselves.
export function parseCsvTable(text) {
  if (!text) return [];
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delimiter = detectDelimiter(firstLine);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let sawAnything = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else { inQuotes = false; }
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"' && field === '') { inQuotes = true; sawAnything = true; continue; }
    if (c === delimiter) { row.push(field); field = ''; sawAnything = true; continue; }
    if (c === '\r') continue;
    if (c === '\n') {
      row.push(field); rows.push(row); row = []; field = ''; sawAnything = false;
      continue;
    }
    field += c; sawAnything = true;
  }
  if (sawAnything || field !== '' || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}
