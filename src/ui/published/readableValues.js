// How a constant's value reads to a visitor on the published page.
//
// A percent is shown as one (the author's displayAsPercent switch, as in the
// app). A value in years is shown as a month and a year when it is a
// calendar year with a fraction: 2027.25 reads "Apr 2027", not "2027.25".
// Anything else is the ordinary number format.
import { formatDisplayNumber } from '../shared/charts/formatValue.js';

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
