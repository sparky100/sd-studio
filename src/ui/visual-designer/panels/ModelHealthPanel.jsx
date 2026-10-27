import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { summariseWarnings } from '../../../engine/warningDimensions.js';
import { legacyGhosts } from '../ghosts.js';

// 3J (FN-18): the "Model health" scorecard — one glance covering what Vensim
// users get from the "Check Model" ritual. No new computation: it aggregates
// the output of validateModel (which AnalysisPanel memoises and passes down)
// into errors-first, then warnings grouped by category.
//
// The categories themselves now live in src/engine/warningDimensions.js,
// because the assessor needs the same mapping to decide whether a warning
// makes a model "Sound". One definition, two surfaces — a warning cannot be
// filed under Units here and Structure there.
export const summariseHealth = summariseWarnings;

// Renders bare content only, no box/shadow/height-cap of its own — the
// Model tab's Health section (ModelTab.jsx) already provides padding and
// the panel's own outer scroll container, so a second boxed+scrolling
// region nested inside it would double up on both. This used to also
// support a standalone floating-card mode (`embedded=false`, AnalysisPanel's
// own usage) — removed once AnalysisPanel was retired (Step 1,
// design-panel-consolidation sprint) left it with no callers, same cleanup
// EvidenceCoveragePanel.jsx's own standalone pill mode already got.
export default function ModelHealthPanel({ validation, model = {}, fixedConflicts = [], subModelConflicts = [] }) {
  const { C: d } = useTheme();
  const { errors, groups, warningCount } = summariseHealth(validation);
  const legacy = legacyGhosts(model);

  const msgStyle = { fontSize: t.fontSize.xs, color: d.text, padding: '3px 2px', borderTop: `1px solid ${d.border}` };

  if (errors.length === 0 && warningCount === 0 && legacy.length === 0 && fixedConflicts.length === 0 && subModelConflicts.length === 0) {
    return (
      <div>
        <div style={{ fontSize: t.fontSize.xs, color: d.success, fontWeight: t.fontWeight.semibold }}>
          ✓ No issues found — equations, units, and structure check clean.
        </div>
      </div>
    );
  }

  return (
    <div>
      {legacy.length > 0 && (
        <details open>
          <summary style={{ cursor: 'pointer', fontSize: t.fontSize.xs, color: d.warning }}>
            {legacy.length} legacy stock/flow ghost{legacy.length === 1 ? '' : 's'} preserved
          </summary>
          <div style={msgStyle}>New ghosts are allowed only for auxiliaries, constants and table functions. Existing entries have not been changed.</div>
          {legacy.map(g => <div key={g.id} style={msgStyle}>{g.name || 'Unnamed variable'} ({g.kind})</div>)}
        </details>
      )}
      {subModelConflicts.length > 0 && (
        <details open>
          <summary style={{ cursor: 'pointer', fontSize: t.fontSize.xs, color: d.warning }}>
            {subModelConflicts.length} sub-model overlap{subModelConflicts.length === 1 ? '' : 's'} unresolved
          </summary>
          <div style={msgStyle}>Pinned members and pinned ghosts stay fixed. Shared cross-sub-model docking can also prevent rigid movement.</div>
          {subModelConflicts.slice(0, 10).map(([a, b], i) => <div key={i} style={msgStyle}>{a} ↔ {b}</div>)}
          {subModelConflicts.length > 10 && <div style={msgStyle}>and {subModelConflicts.length - 10} more sub-model overlaps</div>}
        </details>
      )}
      {fixedConflicts.length > 0 && (
        <details open>
          <summary style={{ cursor: 'pointer', fontSize: t.fontSize.xs, color: d.warning }}>
            {fixedConflicts.length} pinned overlap{fixedConflicts.length === 1 ? '' : 's'} unresolved
          </summary>
          <div style={msgStyle}>Fixed objects keep their positions. Move or unpin one to resolve the overlap.</div>
          {fixedConflicts.slice(0, 10).map(([a, b], i) => <div key={i} style={msgStyle}>{a} ↔ {b}</div>)}
          {fixedConflicts.length > 10 && <div style={msgStyle}>and {fixedConflicts.length - 10} more pinned overlaps</div>}
        </details>
      )}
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
