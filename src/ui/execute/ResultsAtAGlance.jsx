import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { IconCheck, IconCircleX } from '../shared/Icon.jsx';
import {
  goalActualText, goalConditionText, goalNotCheckedReason, headlineExactText, headlineValueText, isAssertionGoal,
  unitsForVariable,
} from './resultsAtAGlance.js';

// The quick read at the top of Results: every goal (met, missed or not
// checked) and the curated output variables' final values, in the segment
// scope the charts are using.
//
// "Edit goals" is the only way into the goals editor on the Run tab; it opens
// the existing GoalsPanel in place. Summary and Scenarios have no live model to
// edit, so they render the same block read-only.
export default function ResultsAtAGlance({
  model, result, goals = [], goalsEval = [], headlineRows = [],
  onEditGoals = null, editingGoals = false, goalsEditor = null,
}) {
  const { C: d } = useTheme();
  const rows = goalsEval.length > 0 ? goalsEval : goals;
  const hasGoals = rows.length > 0;
  const canEdit = !!onEditGoals;
  const hasHeadlines = headlineRows.length > 0;
  // Before a run on the Run tab the card is still useful: it is where goals
  // are found and edited, and it says the figures arrive with the run. Other
  // surfaces never render it without a result.
  if (!hasGoals && !hasHeadlines && !(canEdit && !result)) return null;

  return (
    <div
      data-testid="results-at-a-glance"
      style={{
        background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
        padding: t.space.md, display: 'flex', flexDirection: 'column', gap: t.space.md,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: t.space.sm, flexWrap: 'wrap' }}>
        <span style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold, letterSpacing: '0.08em', color: d.accent, textTransform: 'uppercase' }}>
          At a glance
        </span>
        {canEdit && (
          <button
            type="button"
            onClick={onEditGoals}
            style={{
              padding: '4px 10px', border: `1px solid ${editingGoals ? d.accent : d.border}`, borderRadius: t.radius.md,
              background: editingGoals ? d.accent + '18' : 'none', color: editingGoals ? d.accent : d.text,
              cursor: 'pointer', fontSize: t.fontSize.xs,
            }}
          >{editingGoals ? 'Done editing' : 'Edit goals'}</button>
        )}
      </div>

      <section aria-label="Goals">
        <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, marginBottom: t.space.xs }}>Goals</div>
        {!hasGoals ? (
          <p style={{ margin: 0, fontSize: t.fontSize.xs, color: d.textMuted }}>
            No goals yet.{canEdit ? ' Use Edit goals to add one.' : ''}
          </p>
        ) : (
          <div role="list" style={{ display: 'flex', flexDirection: 'column' }}>
            {rows.map((g, i) => {
              const units = unitsForVariable(model, g.variableId);
              const pass = g.evaluated && g.pass;
              const fail = g.evaluated && !g.pass;
              const assertion = isAssertionGoal(g);
              return (
                <div
                  key={g.id || `${g.variableId}-${i}`}
                  role="listitem"
                  aria-label={`${g.label || g.variableId}: ${!g.evaluated ? 'not checked' : pass ? 'met' : 'missed'}`}
                  style={{
                    display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: t.space.sm,
                    padding: '5px 0', borderBottom: i === rows.length - 1 ? 'none' : `1px solid ${d.border}`,
                    fontSize: t.fontSize.sm,
                  }}
                >
                  <span style={{ display: 'inline-flex', color: !g.evaluated ? d.textMuted : pass ? d.success : d.danger, flexShrink: 0 }}>
                    {!g.evaluated ? <span aria-hidden="true">—</span> : pass ? <IconCheck size={12} /> : <IconCircleX size={12} />}
                  </span>
                  <span style={{ flex: '1 1 160px', minWidth: 0, color: d.text }}>{g.label || g.variableId}</span>
                  {assertion ? (
                    <span style={{ color: d.textMuted, fontSize: t.fontSize.xs, fontVariantNumeric: 'tabular-nums' }}>
                      {`${g.metric} ${goalConditionText(g, units)}`}
                      {!g.evaluated
                        ? ` — ${goalNotCheckedReason(g) || 'not checked'}`
                        : fail && g.violatedAt != null
                          ? ` — violated at t=${g.violatedAt}${g.violatedElement ? ` [${g.violatedElement}]` : ''}`
                          : pass ? ' — held at every step' : ''}
                    </span>
                  ) : (
                    <span style={{ color: d.textMuted, fontSize: t.fontSize.xs, fontVariantNumeric: 'tabular-nums' }}>
                      {g.evaluated
                        ? `${goalActualText(g, units)} ${goalConditionText(g, units)}`
                        : (goalNotCheckedReason(g) || 'not checked')}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {editingGoals && goalsEditor}
      </section>

      <section aria-label="Headline figures">
        <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, marginBottom: t.space.xs }}>
          {result ? 'Headline figures, at the end of the run' : 'Headline figures'}
        </div>
        {!result ? (
          <p style={{ margin: 0, fontSize: t.fontSize.xs, color: d.textMuted }}>Run the model to see them.</p>
        ) : !hasHeadlines ? (
          <p style={{ margin: 0, fontSize: t.fontSize.xs, color: d.textMuted }}>
            No output variables are recorded in this view — choose them in ⚙ Settings → Output sections.
          </p>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: t.space.sm }}>
            {headlineRows.map(row => (
              <div
                key={row.key}
                style={{ background: d.bg, border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: '7px 9px', minWidth: 0 }}
              >
                <div
                  title={`${row.label}${row.unit ? ` (${row.unit})` : ''}`}
                  style={{
                    fontSize: '10px', color: d.textMuted, overflow: 'hidden', textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap', marginBottom: '2px',
                  }}
                >{row.label}{row.unit ? ` (${row.unit})` : ''}</div>
                <div
                  title={headlineExactText(row.value, row.unit)}
                  style={{ fontSize: t.fontSize.lg, fontWeight: t.fontWeight.semibold, color: d.text, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}
                >{headlineValueText(row.value)}</div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
