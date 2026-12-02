import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';
import { ALL_SEGMENTS, SEPARATE_SEGMENTS } from '../../engine/segments.js';

// The segment control shared by the published simulator and the Run/Results
// views.
//
// A subscripted output is charted one element at a time — four segments and
// four cases would be sixteen lines on one chart — with an "All segments"
// option that combines the elements (levels and rates summed; per-unit and
// ratio lines averaged, see aggregateRuleForUnits). The sentence beside it
// says which reading is on screen, so the consolidated line is never mistaken
// for a variable the author wrote. `compact` is for the results panel, where
// the explanatory sentence would sit between the user and their charts.
export default function SegmentPicker({ choices = [], value = null, onChange = null, compact = false }) {
  const { C: d } = useTheme();
  if (!choices || choices.length <= 1) return null;
  const allSegments = value === ALL_SEGMENTS;
  const separate = value === SEPARATE_SEGMENTS;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, flexWrap: 'wrap', marginBottom: compact ? t.space.sm : t.space.md, fontSize: t.fontSize.xs, color: d.textMuted }}>
      <label htmlFor="segment-picker">Segment</label>
      <select
        id="segment-picker"
        value={value ?? ''}
        onChange={e => onChange?.(e.target.value)}
        style={{ padding: '4px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: d.surface, color: d.text, fontSize: t.fontSize.xs }}
      >
        {choices.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
      </select>
      {!compact && (
        <span>
          {allSegments
            ? 'All segments combined: levels and rates are summed; per-unit and ratio lines are averaged.'
            : separate
              ? 'Each segment is charted on its own.'
              : 'One segment is charted at a time, so the case lines stay readable.'}
        </span>
      )}
      {compact && allSegments && (
        <span>levels and rates summed; per-unit and ratio lines averaged.</span>
      )}
    </div>
  );
}
