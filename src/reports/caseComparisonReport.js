// The published case comparison as a printable document.
//
// The comparison is the part of a published simulator a client forwards:
// the cases the consultant ran, side by side, and whether each met its
// goals. On the page it is interactive charts; this is the same content
// as one HTML document the browser prints to PDF (reportDownload.js's
// openAndPrintHtml — no PDF library).
//
// The charts are drawn here as inline SVG rather than copied out of the
// page's Recharts DOM. A copied chart depends on the page's styles, the
// theme and whatever the screen width happened to be; one drawn for the
// page of paper is the same every time, and is legible in black and white
// because every line has its own dash pattern as well as its own colour.
//
// Pure: no DOM, no React, no Supabase.

function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// The baseline is black and solid; each case has a colour and a dash, so
// the lines can be told apart on a black-and-white printer too. Seven
// entries: the baseline plus the six cases a published simulator allows.
export const LINE_STYLES = [
  { color: '#111827', dash: '' },
  { color: '#2563eb', dash: '7 3' },
  { color: '#d97706', dash: '2 2' },
  { color: '#059669', dash: '9 3 2 3' },
  { color: '#dc2626', dash: '1 3' },
  { color: '#7c3aed', dash: '4 2 1 2' },
  { color: '#0891b2', dash: '12 4' },
];

function lineStyle(i) {
  return LINE_STYLES[Math.min(i, LINE_STYLES.length - 1)];
}

/**
 * A number as a person writes it: three significant figures, thousands
 * separated, no trailing noise.
 */
export function formatNumber(value) {
  if (value === null || value === undefined || typeof value !== 'number' || !Number.isFinite(value)) return '';
  if (value === 0) return '0';
  const abs = Math.abs(value);
  if (abs >= 1e9 || abs < 1e-3) return value.toExponential(2);
  const rounded = Number(value.toPrecision(3));
  return rounded.toLocaleString('en-GB', { maximumFractionDigits: 6 });
}

/**
 * One series' [time, value] points from an engine result. A value that is
 * not a finite number is null, which breaks the line rather than drawing
 * it to zero.
 */
export function seriesPointsFromResult(result, series) {
  if (!result?.timeAxis || !series) return [];
  const values = result.timeSeries?.[series.id] || [];
  return result.timeAxis.map((time, i) => {
    const raw = values[i];
    let v;
    if (series.aggregate) {
      const present = (series.elements || [])
        .map(element => raw?.[element])
        .filter(n => typeof n === 'number' && Number.isFinite(n));
      const total = present.reduce((sum, n) => sum + n, 0);
      v = present.length === 0 ? null : (series.aggregate === 'mean' ? total / present.length : total);
    } else {
      v = series.element !== null && series.element !== undefined ? raw?.[series.element] : raw;
    }
    return [time, typeof v === 'number' && Number.isFinite(v) ? v : null];
  });
}

// Up to `count` round tick values across [min, max].
function niceTicks(min, max, count = 5) {
  if (!(max > min)) return [min];
  const raw = (max - min) / Math.max(1, count - 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) || raw;
  const first = Math.ceil(min / step) * step;
  const ticks = [];
  for (let v = first; v <= max + step * 1e-9; v += step) ticks.push(Number(v.toPrecision(12)));
  return ticks;
}

// At most `max` points per line: a page of paper cannot show more, and a
// ten-thousand-step run would make a heavy PDF. Every k-th point, plus the
// last, so the line still ends where the run ends.
const MAX_POINTS = 400;
function thin(points, max = MAX_POINTS) {
  if (points.length <= max) return points;
  const k = Math.ceil(points.length / max);
  const out = points.filter((_, i) => i % k === 0);
  if (out[out.length - 1] !== points[points.length - 1]) out.push(points[points.length - 1]);
  return out;
}

/**
 * One chart as an SVG string: a line per variant, sharing the axes.
 * `lines` is aligned with the variants — lines[i] is variant i's points.
 */
export function lineChartSvg(lines, { width = 640, height = 220, xLabel = '' } = {}) {
  const pad = { left: 64, right: 12, top: 10, bottom: xLabel ? 38 : 26 };
  const all = lines.flat().filter(p => p && p[1] !== null);
  if (all.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img"><text x="${width / 2}" y="${height / 2}" text-anchor="middle" font-size="12" fill="#777">No values to draw</text></svg>`;
  }
  // Extents by loop: a long run spread into Math.min can overflow the stack.
  let xMin = Infinity; let xMax = -Infinity; let yMin = Infinity; let yMax = -Infinity;
  for (const [x, y] of all) {
    if (x < xMin) xMin = x; if (x > xMax) xMax = x;
    if (y < yMin) yMin = y; if (y > yMax) yMax = y;
  }
  if (xMax === xMin) xMax = xMin + 1;
  if (yMax === yMin) { yMin -= Math.abs(yMin) * 0.1 || 1; yMax += Math.abs(yMax) * 0.1 || 1; }
  const yPad = (yMax - yMin) * 0.05;
  yMin -= yPad; yMax += yPad;

  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const sx = x => pad.left + ((x - xMin) / (xMax - xMin)) * plotW;
  const sy = y => pad.top + (1 - (y - yMin) / (yMax - yMin)) * plotH;

  const parts = [];
  // Grid and y ticks.
  for (const v of niceTicks(yMin, yMax)) {
    const y = sy(v).toFixed(1);
    parts.push(`<line x1="${pad.left}" x2="${width - pad.right}" y1="${y}" y2="${y}" stroke="#e5e7eb" stroke-width="1"/>`);
    parts.push(`<text x="${pad.left - 6}" y="${y}" dy="0.32em" text-anchor="end" font-size="10" fill="#555">${esc(formatNumber(v))}</text>`);
  }
  // x ticks.
  for (const v of niceTicks(xMin, xMax, 6)) {
    const x = sx(v).toFixed(1);
    parts.push(`<line x1="${x}" x2="${x}" y1="${pad.top + plotH}" y2="${pad.top + plotH + 4}" stroke="#999"/>`);
    parts.push(`<text x="${x}" y="${pad.top + plotH + 15}" text-anchor="middle" font-size="10" fill="#555">${esc(formatNumber(v))}</text>`);
  }
  parts.push(`<line x1="${pad.left}" x2="${width - pad.right}" y1="${pad.top + plotH}" y2="${pad.top + plotH}" stroke="#999"/>`);
  if (xLabel) parts.push(`<text x="${pad.left + plotW / 2}" y="${height - 6}" text-anchor="middle" font-size="10" fill="#555">${esc(xLabel)}</text>`);

  // The lines — the baseline last, so it is drawn on top.
  const order = lines.map((_, i) => i).slice(1).concat(0);
  for (const i of order) {
    const pts = thin(lines[i] || []);
    const st = lineStyle(i);
    // A null value breaks the line into separate segments.
    let seg = [];
    const segments = [];
    for (const p of pts) {
      if (!p || p[1] === null) { if (seg.length) segments.push(seg); seg = []; continue; }
      seg.push(`${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`);
    }
    if (seg.length) segments.push(seg);
    for (const s of segments) {
      parts.push(`<polyline fill="none" stroke="${st.color}" stroke-width="${i === 0 ? 2 : 1.6}"${st.dash ? ` stroke-dasharray="${st.dash}"` : ''} points="${s.join(' ')}"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 ${width} ${height}" role="img">${parts.join('')}</svg>`;
}

// A small key: one swatch per variant, drawn in the line's own style.
function legendHtml(variants) {
  return `<div class="legend">${variants.map((label, i) => {
    const st = lineStyle(i);
    return `<span class="key"><svg width="28" height="8" viewBox="0 0 28 8"><line x1="0" x2="28" y1="4" y2="4" stroke="${st.color}" stroke-width="2"${st.dash ? ` stroke-dasharray="${st.dash}"` : ''}/></svg>${esc(label)}</span>`;
  }).join('')}</div>`;
}

function lastValue(points) {
  for (let i = (points || []).length - 1; i >= 0; i--) if (points[i] && points[i][1] !== null) return points[i][1];
  return null;
}

// Charts split into runs by their `group`, keeping first-appearance order.
// One section with group null when nothing is grouped.
export function chartSections(charts) {
  const sections = [];
  const byGroup = new Map();
  for (const c of charts || []) {
    const key = c.group ?? null;
    if (!byGroup.has(key)) {
      const sec = { group: key, charts: [] };
      byGroup.set(key, sec);
      sections.push(sec);
    }
    byGroup.get(key).charts.push(c);
  }
  return sections;
}

const GOAL_MARK = { met: '✓ met', missed: '✗ missed', unknown: '— not evaluated', error: '— did not run' };

/**
 * The comparison as a printable HTML document.
 *
 * report = {
 *   title, description,
 *   variants: ['Baseline', 'Case A', …],
 *   cases: [{ name, description, changes }],   // changes: a readable list
 *   charts: [{ group, label, unit, lines }],   // lines[i] = variant i's points;
 *                                              // group: sub-model name, or null
 *   goals: [{ label, metric, operator, target, targetText?, cells: [{ state, detail, detailText? }] }],
 *   xLabel,                                    // e.g. "Time (years)"
 *   generatedAt,                               // ISO string
 *   sourceUrl,                                 // the published page
 * }
 */
export function caseComparisonHtml(report) {
  const r = report || {};
  const variants = r.variants || [];
  const charts = r.charts || [];
  const goals = r.goals || [];
  const cases = r.cases || [];
  const generated = r.generatedAt ? new Date(r.generatedAt).toLocaleString('en-GB') : '';
  // Printed next to the goals and charts it qualifies, not in a footnote: a
  // reader of a chart needs to know it produced non-finite values or held a
  // stock at zero before they read it. Ringing is not claimed here: it needs
  // the half-step comparison, which this report does not run.
  const robustnessHtml = (r.robustness || []).length ? `<h2>Robustness</h2>
<p class="sub">Checked on each run's saved results alone. This is not the step-size comparison, which is run from the model's Assess tab.</p>
${(r.robustness || []).map(c => `<div style="border-left:4px solid ${c.state === 'problem' ? '#b91c1c' : '#b7791f'};padding:6px 10px;margin:8px 0;"><strong>${esc(c.label)}: ${esc(c.stateLabel)}</strong><div>${esc(c.headline)}</div>${(c.messages || []).slice(0, 3).map(m => `<div class="sub">${esc(m)}</div>`).join('')}</div>`).join('')}` : '';

  const casesHtml = cases.length ? `<h2>The cases</h2>
<p class="sub">Each case is a set of parameter values. The baseline is the model as published.</p>
<table><tr><th>Case</th><th>What it is</th><th>What it sets</th></tr>${cases.map(c => `<tr><td><strong>${esc(c.name)}</strong></td><td>${esc(c.description)}</td><td>${esc(c.changes)}</td></tr>`).join('')}</table>` : '';

  const goalsHtml = goals.length ? `<h2>Goals</h2>
<table><tr><th>Goal</th>${variants.map(v => `<th>${esc(v)}</th>`).join('')}</tr>${goals.map(g => `<tr><td>${esc(g.label)}<div class="sub">${esc(`${g.metric} ${g.operator} ${g.targetText ?? g.target}`)}</div></td>${(g.cells || []).map(c => {
    const detail = (c.state === 'met' || c.state === 'missed') ? (c.detailText ?? formatNumber(c.detail)) : '';
    return `<td class="${esc(c.state)}">${esc(GOAL_MARK[c.state] || '—')}${detail ? `<div class="sub">${esc(detail)}</div>` : ''}</td>`;
  }).join('')}</tr>`).join('')}</table>` : '';

  // Charts may carry a `group` (the sub-model they belong to). When any
  // does, both the end-values table and the charts are sectioned by it, in
  // the order the groups first appear; otherwise they stay one flat list.
  const sections = chartSections(charts);
  const grouped = sections.some(sec => sec.group);

  const endRow = c => `<tr><td>${esc(c.label)}${c.unit ? ` <span class="sub">(${esc(c.unit)})</span>` : ''}</td>${variants.map((_, i) => `<td>${esc(formatNumber(lastValue(c.lines[i])))}</td>`).join('')}</tr>`;
  const endHtml = charts.length ? `<h2>Where each case ends</h2>
<table><tr><th>Measure</th>${variants.map(v => `<th>${esc(v)}</th>`).join('')}</tr>${sections.map(sec => `${grouped ? `<tr class="group"><td colspan="${variants.length + 1}">${esc(sec.group || 'Ungrouped')}</td></tr>` : ''}${sec.charts.map(endRow).join('')}`).join('')}</table>` : '';

  const chartHtml = c => `<div class="chart">
  <h3>${esc(c.label)}${c.unit ? ` <span class="sub">(${esc(c.unit)})</span>` : ''}</h3>
  ${legendHtml(variants)}
  ${lineChartSvg(c.lines || [], { xLabel: r.xLabel || '' })}
</div>`;
  const chartsHtml = charts.length ? `<h2>How the cases compare</h2>
${sections.map(sec => `${grouped ? `<h3 class="group">${esc(sec.group || 'Ungrouped')}</h3>\n` : ''}${sec.charts.map(chartHtml).join('')}`).join('')}` : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${esc(r.title || 'Case comparison')} — Case comparison</title>
<style>
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #222; margin: 0; }
  .page { max-width: 800px; margin: 0 auto; padding: 40px; }
  h1 { color: #1A252F; margin: 0 0 4px; }
  h2 { color: #2C3E50; border-bottom: 2px solid #E8E8E8; padding-bottom: 8px; margin-top: 32px; }
  h3 { font-size: 14px; margin: 0 0 4px; }
  .sub { color: #777; font-size: 12px; font-weight: normal; }
  .lead { font-size: 14px; line-height: 1.5; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 12px; }
  th { background: #F5F6FA; text-align: left; padding: 6px 8px; border: 1px solid #ddd; }
  td { padding: 6px 8px; border: 1px solid #ddd; vertical-align: top; }
  td.met { color: #047857; } td.missed { color: #b91c1c; } td.unknown, td.error { color: #777; }
  h3.group { font-size: 15px; color: #2C3E50; margin: 24px 0 4px; page-break-after: avoid; }
  tr.group td { background: #FAFAFC; font-weight: 600; color: #2C3E50; }
  .chart { margin: 16px 0 20px; page-break-inside: avoid; }
  .legend { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 11px; color: #444; margin-bottom: 4px; }
  .legend .key { display: inline-flex; align-items: center; gap: 5px; }
  @media print { .page { padding: 16px; } h2 { page-break-after: avoid; } tr { page-break-inside: avoid; } }
</style>
</head>
<body>
<div class="page">
<h1>${esc(r.title || 'Case comparison')}</h1>
<p class="sub">Case comparison${generated ? ` · generated ${esc(generated)}` : ''}${r.sourceUrl ? ` · ${esc(r.sourceUrl)}` : ''}</p>
${r.description ? `<p class="lead">${esc(r.description)}</p>` : ''}
${casesHtml}
${robustnessHtml}
${goalsHtml}
${endHtml}
${chartsHtml}
</div>
</body>
</html>`;
}
