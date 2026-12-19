// DATA(series[, fallback]) — ADR-047. A series lives in an evidence record
// (`seriesName`, `dataPoints` as { time, value }, `between`, `unit`, and the
// provenance in `asOf` / `expectedUpdate` / `import`). The equation names the
// series; this module turns the model's evidence into the lookup the engine
// reads (`scope.__dataSeries`) and answers "what is the value at time t?".
//
// Pure and dependency-free so the integrator, the loop analyses and the
// validator all build the same thing. Nothing here fetches anything: a run
// reads the numbers already saved in the model (and so in its snapshot).

export const MAX_DATA_POINTS_WARNING = 5000;

// Evidence records that define a series, keyed by seriesName. A record needs a
// non-empty seriesName and at least one finite { time, value } point. Points
// are sorted by time; a repeated time keeps the later point.
export function buildDataSeries(model) {
  const out = {};
  for (const e of model?.evidence || []) {
    const name = typeof e?.seriesName === 'string' ? e.seriesName.trim() : '';
    if (!name || out[name]) continue; // the first record with a name owns it (the validator flags the rest)
    const byTime = new Map();
    for (const p of e.dataPoints || []) {
      if (p && Number.isFinite(p.time) && Number.isFinite(p.value)) byTime.set(p.time, p.value);
    }
    const points = [...byTime].map(([time, value]) => ({ time, value })).sort((a, b) => a.time - b.time);
    if (points.length === 0) continue;
    out[name] = {
      name,
      evidenceId: e.id,
      between: e.between === 'step' ? 'step' : 'linear',
      unit: e.unit ?? null,
      points,
    };
  }
  return out;
}

// The series' value at `time`, and whether `time` is inside the data
// (first point <= time <= last point). Outside the data the nearest end value
// is returned as `held`, so a caller with no fallback can hold it.
export function readSeries(series, time) {
  const pts = series.points;
  const first = pts[0], last = pts[pts.length - 1];
  if (time < first.time) return { inside: false, value: first.value, side: 'before' };
  if (time > last.time) return { inside: false, value: last.value, side: 'after' };
  if (pts.length === 1) return { inside: true, value: first.value };
  // Binary search for the last point with time <= `time`.
  let lo = 0, hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].time <= time) lo = mid; else hi = mid - 1;
  }
  const a = pts[lo];
  if (series.between === 'step' || lo === pts.length - 1 || a.time === time) return { inside: true, value: a.value };
  const b = pts[lo + 1];
  return { inside: true, value: a.value + ((time - a.time) / (b.time - a.time)) * (b.value - a.value) };
}

// DATA(...) evaluation shared by the tree walker and the compiled path.
// `fallback` is a thunk for the optional second argument (evaluated only when
// the time is outside the data).
export function evaluateData(name, time, scope, fallback) {
  const series = scope.__dataSeries?.[name];
  if (!series) {
    throw new Error(`DATA: no data series named '${name}'. Name a series on an evidence record (Evidence → data → Series name).`);
  }
  const r = readSeries(series, time);
  if (r.inside) return r.value;
  if (fallback) return fallback();
  return r.value; // held end value; the run summary reports this
}

// ── Provenance (ADR-047 §1, §3, §4) ────────────────────────────────────────────

// SHA-256 of the series' points, so "has this changed since the import?" has a
// one-line answer. Synchronous and dependency-free (Web Crypto is async and is
// not always present where tests and workers run).
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const len = bytes.length;
  const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  padded.set(bytes);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor((len * 8) / 0x100000000));
  view.setUint32(padded.length - 4, (len * 8) >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  return [...h].map(x => x.toString(16).padStart(8, '0')).join('');
}

// "sha256:…" of the points in time order, so the same data always gives the
// same digest whatever order the rows were in.
export function digestPoints(points) {
  const sorted = [...(points || [])].filter(p => p && Number.isFinite(p.time) && Number.isFinite(p.value))
    .sort((a, b) => a.time - b.time).map(p => [p.time, p.value]);
  return `sha256:${sha256Hex(JSON.stringify(sorted))}`;
}

// The `import` block a record carries after an import: where the numbers came
// from, never the full local path of the file.
export function buildImportProvenance({ fileName, sheet = null, column = null, points, from = null, importedAt = new Date().toISOString() }) {
  const name = String(fileName || '').split(/[\\/]/).pop();
  const kind = from || (/\.xlsx$/i.test(name) ? 'xlsx' : 'csv');
  return {
    id: `imp_${importedAt.slice(0, 10).replace(/-/g, '_')}_${sha256Hex(`${name}|${sheet}|${column}|${importedAt}`).slice(0, 4)}`,
    from: kind, fileName: name, ...(sheet ? { sheet } : {}), ...(column ? { column } : {}),
    rows: points.length, importedAt, digest: digestPoints(points),
  };
}

// Has the record's data been edited since it was imported?
export function editedSinceImport(record) {
  const d = record?.import?.digest;
  return !!d && d !== digestPoints(record.dataPoints || []);
}

// ── Staleness (ADR-047 §4) ─────────────────────────────────────────────────────
const MONTHS_PER = { monthly: 1, quarterly: 3, yearly: 12 };
function addMonths(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}
function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const EXPECTED_UPDATE_OPTIONS = ['daily', 'monthly', 'quarterly', 'yearly'];

// The date a record's data is next due: asOf plus its update period.
export function nextDue(record) {
  const asOf = typeof record?.asOf === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(record.asOf) ? record.asOf : null;
  const every = record?.expectedUpdate;
  if (!asOf || !every) return null;
  if (every === 'daily') return addDays(asOf, 1);
  return MONTHS_PER[every] ? addMonths(asOf, MONTHS_PER[every]) : null;
}

// Series due an update on `today` (an ISO date; the caller supplies it so this
// stays pure). Advisory: "Data to 1 Oct 2026, updated quarterly, was due 1 Jan 2027."
export function staleDataSeries(model, today) {
  const out = [];
  for (const e of model?.evidence || []) {
    if (!e?.seriesName) continue;
    const due = nextDue(e);
    if (due && due < today) out.push({ evidenceId: e.id, seriesName: e.seriesName, name: e.name || e.id, asOf: e.asOf, expectedUpdate: e.expectedUpdate, due });
  }
  return out;
}

// What a run read: one line per series an equation named, for the run summary.
export function describeSeriesUsed(model, names) {
  const series = buildDataSeries(model);
  const byName = new Map((model?.evidence || []).filter(e => e?.seriesName).map(e => [e.seriesName, e]));
  return [...names].filter(n => series[n]).sort().map(n => {
    const e = byName.get(n);
    return { seriesName: n, evidenceId: series[n].evidenceId, points: series[n].points.length, asOf: e?.asOf ?? null, digest: e?.import?.digest ?? digestPoints(series[n].points) };
  });
}

// Series names an equation text reads through DATA(...), found without a full
// parse so a run can list them cheaply.
export function dataSeriesNamesInText(text) {
  const out = [];
  if (typeof text !== 'string') return out;
  for (const m of text.matchAll(/\bDATA\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*[,)]/g)) if (!out.includes(m[1])) out.push(m[1]);
  return out;
}

// For a run summary: each series the model's equations read, the data it ran
// on (asOf, digest, how far the data reaches) so "which data was this run on?"
// has a one-line answer. Empty when the model uses no DATA().
export function seriesReadByModel(model, startTime, stopTime) {
  const names = new Set();
  for (const v of [...(model.stocks || []).map(s => s.initialEquation), ...(model.flows || []).map(f => f.equation), ...(model.auxiliaries || []).map(a => a.equation)]) {
    for (const n of dataSeriesNamesInText(v)) names.add(n);
  }
  if (names.size === 0) return [];
  const series = buildDataSeries(model);
  return describeSeriesUsed(model, names).map(d => {
    const pts = series[d.seriesName].points;
    const from = pts[0].time, to = pts[pts.length - 1].time;
    return { ...d, from, to, endsBeforeRun: to < stopTime, startsAfterRun: from > startTime };
  });
}
