// ui/shared/charts/TimeAxisToggle.jsx - segmented "Simulation time | Actual
// dates" control for run-view charts. Callers render it only when
// useTimeAxisMode().canToggle is true (i.e. the model actually supports
// calendar dates), so it never appears for unitless models or models without
// a Start Date.
import t from '../tokens.js';
import { useTheme } from '../ThemeContext.jsx';

export default function TimeAxisToggle({ dateMode, onChange }) {
  const { C: d } = useTheme();
  const base = {
    padding: '5px 12px',
    border: `1px solid ${d.border}`,
    background: 'none',
    cursor: 'pointer',
    fontSize: t.fontSize.xs,
    color: d.text,
    whiteSpace: 'nowrap',
  };
  const active = { ...base, background: d.accent, color: d.accentText, borderColor: d.accent };
  return (
    <div role="group" aria-label="Time axis" style={{ display: 'inline-flex' }}>
      <button
        type="button"
        onClick={() => onChange(false)}
        aria-pressed={!dateMode}
        style={{ ...(dateMode ? base : active), borderRadius: `${t.radius.md} 0 0 ${t.radius.md}`, borderRight: 'none' }}
      >Simulation time</button>
      <button
        type="button"
        onClick={() => onChange(true)}
        aria-pressed={dateMode}
        style={{ ...(dateMode ? active : base), borderRadius: `0 ${t.radius.md} ${t.radius.md} 0` }}
      >Actual dates</button>
    </div>
  );
}
