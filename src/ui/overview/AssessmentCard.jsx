import { useMemo } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { assessModel, stateWords } from '../../engine/assessModel.js';

// Overview → "How this model holds up": the two verdicts that need no run.
//
// Sound and Readable are facts about the model as built, so they can be shown
// the moment the tab opens. Robust and Substantiated need a run and a run's
// evidence, so the card says where to check them rather than guessing — an
// unchecked verdict is "not checked", never "fine".

const TONE = { good: 'success', attention: 'warning', problem: 'danger', unknown: 'textMuted' };

export default function AssessmentCard({ model, onNavigateToTab }) {
  const { C: d } = useTheme();
  const assessment = useMemo(() => assessModel(model), [model]);
  const { sound, readable } = assessment.verdicts || {};
  if (!sound || !readable) return null;

  const rows = [
    { key: 'sound', title: 'Sound', entry: sound },
    { key: 'readable', title: 'Readable', entry: readable },
  ];

  return (
    <div
      data-testid="assessment-card"
      style={{
        border: `1px solid ${d.border}`, borderLeft: `3px solid ${d[TONE[readable.state]] || d.textMuted}`,
        borderRadius: t.radius.md, padding: t.page.gutter, background: d.surfaceAlt,
      }}
    >
      <div style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.bold, color: d.text, marginBottom: t.space.xs }}>
        How this model holds up
      </div>
      {rows.map(({ key, title, entry }) => (
        <div key={key} style={{ display: 'flex', alignItems: 'baseline', gap: t.space.sm, marginTop: t.space.xs }}>
          <span style={{ fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.text, minWidth: 76 }}>{title}</span>
          <span
            data-testid={`overview-assess-${key}`}
            style={{
              flexShrink: 0, padding: '1px 8px', borderRadius: t.radius.full,
              fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold,
              background: t.alpha(d[TONE[entry.state]] || d.textMuted, 0.15),
              color: d[TONE[entry.state]] || d.textMuted, whiteSpace: 'nowrap',
            }}
          >{stateWords(entry.state)}</span>
          <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>{entry.headline}</span>
        </div>
      ))}
      <div style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, marginTop: t.space.sm, flexWrap: 'wrap' }}>
        <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>
          Robust and Substantiated need a run — check them in Run → Assess.
        </span>
        {onNavigateToTab && (
          <button
            type="button"
            onClick={() => onNavigateToTab('execute')}
            style={{
              padding: '3px 10px', minHeight: '26px', cursor: 'pointer',
              fontSize: t.fontSize.xs, borderRadius: t.radius.sm,
              border: `1px solid ${d.border}`, background: 'none', color: d.accent,
            }}
          >Open Assess</button>
        )}
      </div>
    </div>
  );
}
