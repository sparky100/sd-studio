// Shared calendar-time conversion, used by both the display layer (chart
// axes/ticks, CSV export) and the equation engine (the DATE scope variable).
// Both must derive from this single primitive so a chart's date label and an
// equation's DATE value never drift apart for the same simulation step.
//
// Fixed average day-lengths per unit — not calendar-chained dayjs
// .add(n, 'month'), which has no defined meaning for fractional n (e.g.
// dt=0.25 with timeUnit='months'). This mirrors the traditional System
// Dynamics convention of fixed DAYS/MONTH, DAYS/YEAR constants.

import dayjs from 'dayjs';

const DAYS_PER_UNIT = {
  unitless: null,
  seconds: 1 / 86400,
  days: 1,
  weeks: 7,
  months: 30.4368,   // 365.2425 / 12
  quarters: 91.3106,  // 365.2425 / 4
  years: 365.2425,
};

// Calendar mode needs a valid Start Date AND a Time unit with calendar
// meaning — the model's default Time unit is "Unitless" (DAYS_PER_UNIT.unitless
// is null), and nothing in the UI stops a Start Date from being set while
// Time unit is left there. Checking startDate alone used to let that
// combination through: dateForTime()/wholeDayCountForTime() below both
// return null for it, which crashed CSV export (formatting null) and made
// DATE silently evaluate to 0 in every equation (Number(null)) — this is
// the single source of truth every caller (equation engine, CSV export,
// chart axes, the validator's E12 check) shares, so all of them agree on
// when calendar mode is really usable.
export function isCalendarModeEnabled(experimentDefaults) {
  const sd = experimentDefaults?.startDate;
  const timeUnit = experimentDefaults?.timeUnit;
  return !!sd && dayjs(sd).isValid() && DAYS_PER_UNIT[timeUnit] != null;
}

// Fractional day-count corresponding to `time` units of `timeUnit`.
// Returns null when timeUnit has no calendar meaning (unitless/unknown).
export function dayCountForTime(time, timeUnit) {
  const perUnit = DAYS_PER_UNIT[timeUnit];
  return perUnit == null ? null : time * perUnit;
}

// Real calendar date for `time`, or null if startDate/timeUnit don't support
// calendar mode. Returns a dayjs instance — callers format it for display.
export function dateForTime(startDate, time, timeUnit) {
  const days = dayCountForTime(time, timeUnit);
  if (days == null || !startDate) return null;
  const base = dayjs(startDate);
  return base.isValid() ? base.add(days, 'day') : null;
}

// Whole-day integer since startDate — this is exactly what the equation
// engine exposes as the DATE scope variable, derived from the same
// dayCountForTime() used for chart ticks, just rounded to a whole day.
export function wholeDayCountForTime(time, timeUnit) {
  const days = dayCountForTime(time, timeUnit);
  return days == null ? null : Math.round(days);
}
