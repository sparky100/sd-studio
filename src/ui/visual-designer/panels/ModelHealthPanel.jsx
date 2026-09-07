import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

// 3J (FN-18): the "Model health" scorecard block inside AnalysisPanel's
// shared "Analysis" pill — one glance covering what Vensim users get from
// the "Check Model" ritual. No new computation: it aggregates the output of
// validateModel (which AnalysisPanel memoises and passes down) into
// errors-first, then warnings grouped by category. The categories bucket on
// stable fragments of the validator's own user-facing messages; the
// fallback bucket catches anything new so a message can never vanish from
// the scorecard just because no pattern claimed it.
const WARNING_CATEGORIES = [
  { key: 'units', label: 'Units', patterns: [/incompatible units/, /no units defined/, /per time unit|should be measured in its/, /time constant/] },
  { key: 'structure', label: 'Structure & orphans', patterns: [/not referenced by any other variable/, /has no /, /is used by \d+ variables/, /reserved word/, /sub-model/i, /headline variable/, /no value set for element/] },
  { key: 'drift', label: 'Diagram ↔ equation drift', patterns: [/the arrow is stale/, /polarity.*may be out of date/] },
  { key: 'evidence', label: 'Evidence & assumptions', patterns: [/^Evidence /, /^Assumption /, /^Backing link/, /feedback loops/] },
  { key: 'data', label: 'Data & reference modes', patterns: [/^Reference mode/, /dataPoints|sketchData/] },
  { key: 'simulation', label: 'Simulation settings', patterns: [/^DT=/, /duplicate element/, /before startTime|exceeds stopTime/] },
];

export function summariseHealth(validation) {
  const errors = validation?.errors || [];
  const warnings = validation?.warnings || [];
  const groups = WARNING_CATEGORIES.map(c => ({ key: c.key, label: c.label, items: [] }));
  const other = { key: 'other', label: 'Other checks', items: [] };
  for (const w of warnings) {
    const cat = WARNING_CATEGORIES.find(c => c.patterns.some(p => p.test(w)));
    (cat ? groups.find(g => g.key === cat.key) : other).items.push(w);
  }
  return { errors, groups: [...groups, other].filter(g => g.items.length > 0), warningCount: warnings.length };
}

// `embedded` (added for the Model tab's Health section, RightPanel.jsx's
// ModelTab.jsx) renders the bare content with no box/shadow/height-cap of
// its own — the section it's nested in already provides padding and the
// panel's own outer scroll container, so a second boxed+scrolling region
// nested inside it would double up on both. Default (embedded=false)
// keeps the original floating-card look, in case anything still wants it.
export default function ModelHealthPanel({ validation, embedded = false }) {
  const { C: d } = useTheme();
  const { errors, groups, warningCount } = summariseHealth(validation);

  const box = embedded ? {} : {
    background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
    padding: t.space.sm, boxShadow: t.shadow.md, maxHeight: '300px', overflowY: 'auto',
  };
  const msgStyle = { fontSize: t.fontSize.xs, color: d.text, padding: '3px 2px', borderTop: `1px solid ${d.border}` };

  if (errors.length === 0 && warningCount === 0) {
    return (
      <div style={box}>
        <div style={{ fontSize: t.fontSize.xs, color: d.success, fontWeight: t.fontWeight.semibold }}>
          ✓ No issues found — equations, units, and structure check clean.
        </div>
      </div>
    );
  }

  return (
    <div style={box}>
      {errors.length > 0 && (
        <details open>
          <summary style={{ cursor: 'pointer', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold, color: d.danger, padding: '2px 0' }}>
            {errors.length} error{errors.length === 1 ? '' : 's'} — model can't run
          </summary>
          {errors.map((e, i) => <div key={i} style={{ ...msgStyle, color: d.danger }}>{e}</div>)}
        </details>
      )}
      {groups.map(g => (
        <details key={g.key}>
          <summary style={{ cursor: 'pointer', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.warning, padding: '2px 0' }}>
            {g.label}: {g.items.length} warning{g.items.length === 1 ? '' : 's'}
          </summary>
          {g.items.map((w, i) => <div key={i} style={msgStyle}>{w}</div>)}
        </details>
      ))}
    </div>
  );
}
