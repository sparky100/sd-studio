import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { NODE_LABELS } from '../../shared/nodeLabels.js';
import { IconCheck, IconCircleX } from '../shared/Icon.jsx';
import { evaluateGoals, evaluateGoalsAcrossRuns } from '../../engine/goalsEvaluation.js';
import { getSubscripts, elementsOfSubscripts, elementLabel } from '../../engine/subscriptUtils.js';

// 4I (FN-29): evaluateGoals/evaluateGoalsAcrossRuns moved to
// engine/goalsEvaluation.js so llm/prompts.js can ground AI prompts in the
// same goal outcomes this panel shows, without an engine-or-llm module
// importing from src/ui/. Re-exported here unchanged so every existing
// import site (ExecutePanel.jsx, RealityChecksPanel.jsx,
// ResultsSummaryPanel.jsx, this file's own test suite) keeps working
// exactly as before.
export { evaluateGoals, evaluateGoalsAcrossRuns };

// Inline goals editor + evaluation block, shown/hidden by ExecutePanel's
// "Goals" toggle (RunControls.jsx). `goalsEval` is the latest evaluateGoals() output for the
// current displayResult, computed by ExecutePanel (it needs model.goals from
// the same model this panel edits, so evaluation stays a level up).
export default function GoalsPanel({ model, onChange, goalsEval }) {
  const { C: d } = useTheme();
  const goals = model.goals || [];
  const stockVars = model.stocks || [];
  const allVars = [...stockVars, ...(model.flows || []), ...(model.auxiliaries || [])];
  const rangeById = Object.fromEntries((model.subscriptRanges || []).map(r => [r.id, r]));
  const elementsOf = v => (v ? elementsOfSubscripts(getSubscripts(v), rangeById) : []);
  const isAssertion = g => g.metric === 'always' || g.metric === 'never';

  function updateGoal(id, patch) { onChange({ ...model, goals: goals.map(g => g.id === id ? { ...g, ...patch } : g) }); }
  function addGoal() {
    const id = `g_${Date.now()}`;
    onChange({ ...model, goals: [...goals, { id, label: 'New Goal', metric: 'stock final value', variableId: null, element: null, operator: '<', target: 0 }] });
  }
  function deleteGoal(id) { onChange({ ...model, goals: goals.filter(g => g.id !== id) }); }
  // A summary metric (final/mean/peak) has no meaning across a
  // subscripted variable's elements, so choosing one starts on its first
  // element. An assertion may stay on "all elements".
  function chooseVariable(g, v) {
    const elements = elementsOf(v);
    const element = elements.length > 0 && !isAssertion(g) ? elements[0] : null;
    updateGoal(g.id, { variableId: v?.id || null, element });
  }

  return (
    <div style={{ width: '100%', boxSizing: 'border-box', maxWidth: '100%', margin: '0 auto 16px', padding: t.space.md, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: t.space.sm }}>
        <span style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted }}>{`Goals (${goals.length})`}</span>
        <button onClick={addGoal} style={{ padding: '3px 8px', fontSize: t.fontSize.xs, color: d.accent, background: 'none', border: `1px solid ${d.accent}44`, borderRadius: t.radius.sm, cursor: 'pointer' }}>+ Add goal</button>
      </div>
      {goals.length === 0 && <p style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>No goals defined. Goals check whether a variable stays within a target range.</p>}
      {goals.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: t.space.sm }}>
          {goals.map(g => {
            const varsForMetric = g.metric?.startsWith('stock') ? stockVars : allVars;
            const selectedVar = allVars.find(v => v.id === g.variableId);
            const elements = elementsOf(selectedVar);
            const ev = goalsEval.find(e => e.id === g.id);
            return (
              <div key={g.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.sm, background: d.bg, padding: '6px 10px', borderRadius: t.radius.sm, border: `1px solid ${d.border}` }}>
                {ev?.evaluated && <span style={{ display: 'flex', color: ev.pass ? d.success : d.danger, flexShrink: 0 }}>{ev.pass ? <IconCheck size={12} /> : <IconCircleX size={12} />}</span>}
                <input type="text" value={g.label || ''} placeholder="Goal name" aria-label="Goal name" title={g.label || ''} onChange={e => updateGoal(g.id, { label: e.target.value })} style={{ flex: '1 1 220px', minWidth: '140px', maxWidth: '420px', padding: '4px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs }} />
                <select value={g.metric || 'stock final value'} onChange={e => updateGoal(g.id, { metric: e.target.value, variableId: null, element: null })} style={{ padding: '4px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs }}>
                  <option value="stock final value">{`${NODE_LABELS.stock.singular} final`}</option>
                  <option value="stock mean">{`${NODE_LABELS.stock.singular} mean`}</option>
                  <option value="stock peak">{`${NODE_LABELS.stock.singular} peak`}</option>
                  <option value="flow mean">{`${NODE_LABELS.flow.singular} mean`}</option>
                  <option value="auxiliary final">{`${NODE_LABELS.auxiliary.singular} final`}</option>
                  <option value="always">always (every step)</option>
                  <option value="never">never (every step)</option>
                </select>
                <select value={g.variableId || ''} onChange={e => chooseVariable(g, allVars.find(v => v.id === e.target.value))} aria-label={`Variable for ${g.label || 'goal'}`} style={{ padding: '4px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs }}>
                  <option value="">Select…</option>
                  {varsForMetric.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
                {elements.length > 0 && (
                  <select
                    value={g.element || ''}
                    onChange={e => updateGoal(g.id, { element: e.target.value || null })}
                    aria-label={`Element for ${g.label || 'goal'}`}
                    title="Which element of this subscripted variable the goal is about"
                    style={{ padding: '4px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs }}
                  >
                    {isAssertion(g) && <option value="">All elements</option>}
                    {!isAssertion(g) && !g.element && <option value="">Choose element…</option>}
                    {elements.map(el => <option key={el} value={el}>{elementLabel(el)}</option>)}
                  </select>
                )}
                <select value={g.operator || '<'} onChange={e => updateGoal(g.id, { operator: e.target.value })} style={{ padding: '4px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs }}>
                  <option value="<">{'<'}</option>
                  <option value="<=">{'<='}</option>
                  <option value=">">{'>'}</option>
                  <option value=">=">{'>='}</option>
                  <option value="=">{'='}</option>
                </select>
                <input type="number" step="any" value={g.target ?? 0} aria-label={`Target for ${g.label || 'goal'}`} onChange={e => updateGoal(g.id, { target: Number(e.target.value) })} style={{ width: '100px', padding: '4px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs }} />
                {ev?.evaluated && <span style={{ fontSize: t.fontSize.xs, color: d.textMuted, minWidth: '60px', textAlign: 'right' }}>{ev.actual != null ? ev.actual.toFixed(2) : ''}</span>}
                {ev && !ev.evaluated && ev.subscripted && (
                  <span title="A summary metric needs one element. Choose an element, or use an always/never goal for all elements." style={{ fontSize: t.fontSize.xs, color: d.warning }}>choose an element</span>
                )}
                {ev && !ev.evaluated && ev.unknownMetric && (
                  <span title="This goal's measure is not one Loop knows, so it was not scored. Choose one from the list." style={{ fontSize: t.fontSize.xs, color: d.warning }}>unknown measure</span>
                )}
                {ev && !ev.evaluated && ev.elementMissing && (
                  <span title="That element is not in this run — it may have been renamed or removed." style={{ fontSize: t.fontSize.xs, color: d.warning }}>element not in this run</span>
                )}
                {ev && ev.evaluated && !ev.pass && ev.violatedAt != null && (
                  <span style={{ fontSize: t.fontSize.xs, color: d.danger }}>
                    {`at t=${ev.violatedAt}${ev.violatedElement ? ` [${ev.violatedElement}]` : ''}`}
                  </span>
                )}
                <button onClick={() => deleteGoal(g.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '12px', padding: 0, lineHeight: 1 }}>×</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
