import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { dateForTime, isCalendarModeEnabled } from '../../engine/calendarTime.js';

// A run that ended before stopTime because the model's own stop rule fired
// (experimentDefaults.stopWhen). Nothing after the stop was simulated, so the
// charts and tables end there on purpose — saying so is the difference between
// "the supplier failed in November 2027" and a chart that just looks short.
export default function RunStopNotice({ model, result, label }) {
  const { C: d } = useTheme();
  const stopped = result?.meta?.stopped;
  if (!stopped) return null;
  const defaults = model?.experimentDefaults || {};
  const date = isCalendarModeEnabled(defaults) ? dateForTime(defaults.startDate, stopped.time, defaults.timeUnit) : null;
  const when = date ? date.format('D MMM YYYY') : `t = ${Number(stopped.time.toFixed(3))}`;
  const reached = Number.isFinite(stopped.value) ? Number(stopped.value.toPrecision(4)) : '—';
  return (
    <div
      role="status"
      data-testid="run-stop-notice"
      style={{
        border: `1px solid ${d.warning}`, borderRadius: t.radius.sm, background: t.alpha(d.warning, 0.08),
        padding: `${t.space.sm} ${t.space.md}`, fontSize: t.fontSize.xs, color: d.text,
      }}
    >
      <strong style={{ color: d.warning }}>{`${label ? `${label} — ` : ''}Run stopped at ${when}`}</strong>
      <span style={{ color: d.textMuted }}>
        {` — ${stopped.variable} reached ${reached} (stop rule: ${stopped.operator} ${stopped.threshold}). Nothing after this point is simulated.`}
      </span>
    </div>
  );
}
