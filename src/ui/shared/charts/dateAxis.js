// ui/shared/charts/dateAxis.js - X-axis configuration for calendar (real-date)
// run charts, kept as pure functions so both the shared ResultsChart and the
// callers that build per-surface x-labels agree without duplicating policy.
//
// Calendar mode itself (Start Date + calendar-capable Time unit) is decided by
// the engine (isCalendarModeEnabled in engine/calendarTime.js); this module
// only converts that decision into concrete Recharts XAxis props and axis
// labels. dateAxisProps is deliberately a no-op for simulation time — a plain
// numeric time axis keeps its default Recharts tick behavior, so toggling the
// "Actual dates" switch off is guaranteed to leave charts exactly as they were
// before calendar mode existed.
import { isCalendarModeEnabled } from '../../../engine/calendarTime.js';

// Whether the model's experiment settings can ever produce real dates.
// Kept in one place so every surface (Overlay, Per-variable, Flow replay,
// Sensitivity, Scenarios, table) shows the toggle under exactly the same
// conditions the engine uses to build the `date` column in the first place.
export function canUseCalendarDates(experimentDefaults) {
  return isCalendarModeEnabled(experimentDefaults);
}

// Recharts XAxis props applied only when dateMode is on:
//   - interval="preserveStartEnd" keeps only the first/last ticks, dropping
//     the middle ones so a multi-decade sim never turns into a solid wall of
//     overlapping labels (this is the tick thinning the requirement asks for);
//     minTickGap (replot's own thinning) is set well above the 5px default so
//     even zoomed-in ranges keep gaps between labels.
//   - angle/textAnchor tilt the labels so adjacent ones overlap vertically
//     instead of colliding horizontally, and height/tickMargin reserve room
//     for the tilted labels — otherwise Recharts clips them at the axis box.
// A date x-axis rendered with type="number" (fixed xDomain, e.g. the Flow
// replay scrub) ignores both interval and minTickGap, so it gets an explicit
// tickCount instead — same goal (a bounded, readable set of dates), same
// number of config switches.
export function dateAxisProps(dateMode, { isNumberAxis = false } = {}) {
  if (!dateMode) return {};
  return {
    interval: 'preserveStartEnd',
    minTickGap: 16,
    angle: -30,
    textAnchor: 'end',
    height: 56,
    tickMargin: 10,
    ...(isNumberAxis ? { tickCount: 6 } : {}),
  };
}

// Axis label: "Date" when the chart is showing real dates, otherwise a
// "Time (unit)" hint (when the model has a named time unit) or plain "Time".
export function xAxisLabel(experimentDefaults, dateMode) {
  if (dateMode) return 'Date';
  const unit = experimentDefaults?.timeUnit;
  if (unit && unit !== 'unitless') return `Time (${unit})`;
  return 'Time';
}
