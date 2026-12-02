// One-line summaries for the collapsed panels of Run → Settings
// (RunSettingsPanel.jsx). A closed panel still has to say what is in it, so a
// modeller can check a run's horizon or how many sliders are hidden without
// opening anything. Pure, so the wording is testable without a browser.

const METHOD_LABELS = { rk4: 'RK4', euler: 'Euler' };

// "2026-01-01" → "1 Jan 2026". Read as UTC so the date never shifts a day
// with the viewer's time zone.
function formatStartDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return null;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function runSettingsSummary(ed = {}, nameOf = null) {
  const parts = [];
  const unit = ed.timeUnit && ed.timeUnit !== 'unitless' ? ` ${ed.timeUnit}` : '';
  if (ed.stopTime === undefined || ed.stopTime === null || ed.stopTime === '') {
    parts.push('No stop time');
  } else {
    parts.push(`${ed.startTime ?? 0} to ${ed.stopTime}${unit}`);
  }
  if (ed.dt !== undefined && ed.dt !== null && ed.dt !== '') parts.push(`DT ${ed.dt}`);
  parts.push(METHOD_LABELS[ed.integrationMethod] || METHOD_LABELS.rk4);
  const startDate = formatStartDate(ed.startDate);
  if (startDate) parts.push(`from ${startDate}`);
  if (ed.stochasticTerms) parts.push('stochastic');
  // A conditional run must say so with the panel closed, or "0 to 5 years"
  // reads as a run that will certainly reach five years.
  const stop = ed.stopWhen && typeof ed.stopWhen === 'object' ? ed.stopWhen : null;
  if (stop) {
    const glyph = { '>=': '≥', '<=': '≤', '!=': '≠' }[stop.operator] || stop.operator || '>=';
    const name = (typeof nameOf === 'function' ? nameOf(stop.variableId) : null) || stop.variableId;
    parts.push(`stop at ${name} ${glyph} ${stop.threshold}`);
  }
  return parts.join(' · ');
}

export function outputsSummary(ticked, total) {
  if (total === 0) return 'No outputs yet';
  return ticked === total ? `All ${total} shown` : `${ticked} of ${total} shown`;
}

// Headline figures are a chosen few, so the useful summary is how many, not a
// fraction of every output.
export function headlinesSummary(chosen, total) {
  if (total === 0) return 'No outputs yet';
  if (chosen === 0) return 'None chosen';
  return `${chosen} chosen`;
}

// Arranged by hand: up to three section names, then "…", so a closed panel
// stays one line. Otherwise the headings follow the sub-models.
export function sectionsSummary(sections = [], authored = false) {
  if (!authored) return 'Headings follow the sub-models';
  const names = sections.map(s => s.name || 'Untitled');
  if (names.length === 0) return 'No sections yet';
  const shown = names.slice(0, 3).join(', ') + (names.length > 3 ? ', …' : '');
  return `${names.length} ${names.length === 1 ? 'section' : 'sections'}: ${shown}`;
}

export function slidersSummary(total, hiddenCount) {
  const shown = Math.max(0, total - hiddenCount);
  return shown === total ? `All ${total} shown` : `${shown} of ${total} shown`;
}
