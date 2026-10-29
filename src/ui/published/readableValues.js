// How a constant's value reads to a visitor on the published page.
//
// A percent is shown as one (the author's displayAsPercent switch, as in the
// app). A value in years is shown as a month and a year when it is a
// calendar year with a fraction: 2027.25 reads "Apr 2027", not "2027.25".
// Anything else is the ordinary number format.
import { formatDisplayNumber } from '../shared/charts/formatValue.js';
import { plainName } from './plainNames.js';
import { isCalendarModeEnabled, dateForTime } from '../../engine/calendarTime.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const YEAR_UNITS = new Set(['year', 'years', 'yr', 'yrs']);

// A decimal year as "Mon YYYY". The fraction is split into twelfths, so
// .25 is April (the fourth month) and .0 is January.
export function formatDecimalYear(value) {
  const year = Math.floor(value);
  const month = Math.min(12, Math.floor((value - year) * 12) + 1);
  return `${MONTHS[month - 1]} ${year}`;
}

// Whether a constant is a calendar year: its units say years, and the value
// is in the range a year would be. A duration in years (0.5 years) stays a
// number.
export function isCalendarYearValue(value, units) {
  const u = String(units || '').trim().toLowerCase();
  return YEAR_UNITS.has(u) && Number.isFinite(value) && value >= 1000 && value < 3000;
}

// The value of a constant as the page shows it. `constant` is the model's
// constant (for its units and percent switch), or undefined for a stock.
export function formatModelValue(value, constant) {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  // A whole percent reads "5%", not "5.0%"; the rounding drops the float
  // noise in 0.05 * 100 (5.000000000000001).
  if (constant?.displayAsPercent) {
    const pct = Number((n * 100).toFixed(6));
    return `${Number.isInteger(pct) ? pct : formatDisplayNumber(pct)}%`;
  }
  if (isCalendarYearValue(n, constant?.units)) return formatDecimalYear(n);
  return formatDisplayNumber(n);
}

// ── Switches (boolean constants) as events ──────────────────────────────
//
// A switch that is on reads as an event: "Supplier failed: on, from Aug
// 2027". Its date comes from a timing constant the model keeps alongside it,
// found by name: the two share a word, and the timing ends in a time word
// (supplier_failed ↔ supplier_failure_time). A switch with no timing reads as
// on or off.

const TIMING_SUFFIXES = ['_time', '_year', '_day', '_date', '_start', '_years'];
const GENERIC_WORDS = new Set(['c', 'active', 'on', 'off', 'enabled', 'flag', 'switch', 'is', 'has', 'the']);

function wordsOf(id) {
  return String(id || '').split('_').filter(w => w && !GENERIC_WORDS.has(w.toLowerCase()));
}

// The timing constant for a switch, or null. Matched by a shared word with
// the switch, and a name that ends in a time word. The shared word has to be
// the switch's first word, so "carbon_pricing_active" does not pick up a
// "carbon_price_time" belonging to another part of the model.
export function timingForSwitch(switchConst, constants) {
  const first = wordsOf(switchConst?.id)[0];
  if (!first) return null;
  return (constants || []).find(c => {
    if (c === switchConst || c.isBoolean) return false;
    if (!TIMING_SUFFIXES.some(sfx => String(c.id).endsWith(sfx))) return false;
    return wordsOf(String(c.id).replace(/_(time|year|day|date|start|years)$/, ''))
      .some(w => w.toLowerCase() === first.toLowerCase());
  }) || null;
}

// A switch's value as the page reads it. `model` gives the timing constant
// and the calendar, when the model has a start date.
export function describeSwitch(switchConst, value, model) {
  const name = plainName(switchConst.name || switchConst.id);
  if (!(Number(value) > 0)) return `${name}: off`;
  const timing = timingForSwitch(switchConst, model?.constants);
  if (!timing) return `${name}: on`;
  const when = formatTiming(timing, model);
  return when ? `${name}: on from ${when}` : `${name}: on`;
}

// The event bands for a run: one per switch that is on and has a timing, from
// the timing's time (or date, in calendar mode). `overrides` are the values
// the run uses, so a timing the visitor moved is the one shown.
export function eventBandsFor(model, overrides) {
  const constants = model?.constants || [];
  const valueOf = c => (overrides && c.id in overrides ? overrides[c.id] : c.value);
  const ed = model?.experimentDefaults;
  const calendar = isCalendarModeEnabled(ed);
  const bands = [];
  for (const sw of constants) {
    if (!sw.isBoolean || !(Number(valueOf(sw)) > 0)) continue;
    const timing = timingForSwitch(sw, constants);
    if (!timing) continue;
    const time = Number(valueOf(timing));
    if (!Number.isFinite(time)) continue;
    const when = calendar && timing.units === ed.timeUnit ? dateForTime(ed.startDate, time, ed.timeUnit) : null;
    bands.push({ time, date: when ? when.valueOf() : null, label: plainName(sw.name || sw.id) });
  }
  return bands;
}

// A timing constant's value as a date when the model has a start date (the
// value is the time since the start), else as the value and its units read.
// Null when the constant has no value to show.
function formatTiming(timing, model) {
  const v = timing.value;
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const ed = model?.experimentDefaults;
  if (ed && isCalendarModeEnabled(ed) && timing.units === ed.timeUnit) {
    return dateForTime(ed.startDate, v, ed.timeUnit).format('MMM YYYY');
  }
  // A bare number needs its units to mean anything: "from 19 months".
  const units = String(timing.units || '').trim();
  const text = formatModelValue(v, timing);
  return units && !isCalendarYearValue(v, timing.units) ? `${text} ${units}` : text;
}

