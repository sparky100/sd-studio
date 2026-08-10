// ui/shared/charts/useTimeAxisMode.js - per-surface state for the
// "Simulation time / Actual dates" axis toggle in run-view outputs.
//
// Calendar mode (a usable Start Date + calendar-capable Time unit) is a model
// property, not a user preference — every run-view chart auto-switches to real
// dates when it's available. This hook layers the user's choice on top of that
// engine decision and owns the one piece of state that IS a preference:
//
//   - canToggle is true only when isCalendarModeEnabled(experimentDefaults) —
//     a unitless model (or one with no Start Date) never shows the toggle and
//     never gets a date axis, no matter what showDates says.
//   - dateMode is canToggle && showDates. It therefore can never be true for a
//     model edited to drop its Start Date, and any surface that renders a
//     results chart with a stale run whose experiment_config differs from the
//     model's current defaults stays consistent with the data actually in the
//     chart (rows built from the run's own config, via buildRow).
//
// It is stateless about anything else, so callers keep their existing memoized
// chart data and just thread dateMode (plus canToggle/setShowDates for the
// toggle control) down to their charts.
import { useState } from 'react';
import { canUseCalendarDates } from './dateAxis.js';

export function useTimeAxisMode(experimentDefaults) {
  const [showDates, setShowDates] = useState(true);
  const canToggle = canUseCalendarDates(experimentDefaults);
  return { dateMode: canToggle && showDates, canToggle, setShowDates };
}
