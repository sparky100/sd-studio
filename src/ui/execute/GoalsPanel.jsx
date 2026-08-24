import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { NODE_LABELS } from '../../shared/nodeLabels.js';
import { IconCheck, IconCircleX } from '../shared/Icon.jsx';

// Whitelisted comparison operators — never eval()/new Function() user data.
// `goals` lives inside the freeform model_json blob and is writable directly
// via the DB layer, so it cannot be trusted just because the UI only offers
// these five choices in a <select>.
const COMPARATORS = {
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b,
  '>': (a, b) => a > b,
  '>=': (a, b) => a >= b,
  '=': (a, b) => a === b,
};

// Pure function: evaluate goal conditions against simulation results.
// Exported so ExecutePanel can compute `goalsEval` once (from `displayResult`)
// and pass it down alongside `model`/`onChange`.
export function evaluateGoals(goals, result, model) {
  if (!goals || !result) return [];
  return goals.map(g => {
    const series = result.timeSeries[g.variableId];
    if (!series || series.length === 0) return { ...g, actual: null, pass: false, evaluated: false };
    let actual;
    if (g.metric === 'stock final value' || g.metric === 'auxiliary final') actual = series.at(-1);
    else if (g.metric === 'stock mean' || g.metric === 'flow mean') actual = series.reduce((a, b) => a + b, 0) / series.length;
    // Not Math.max(...series): spreading a long time series as call
    // arguments blows V8's call-stack limit past roughly 100k elements.
    else if (g.metric === 'stock peak') actual = series.reduce((a, b) => Math.max(a, b), -Infinity);
    else actual = series.at(-1);
    const compare = COMPARATORS[g.operator];
    const target = Number(g.target);
    if (!compare || typeof actual !== 'number' || Number.isNaN(target)) return { ...g, actual, pass: false, evaluated: true };
    return { ...g, actual, pass: compare(actual, target), evaluated: true };
  });
}

// Inline goals editor + evaluation block, shown/hidden by ExecutePanel's
// "Goals" toggle (RunControls.jsx). `goalsEval` is the latest evaluateGoals() output for the
// current displayResult, computed by ExecutePanel (it needs model.goals from
// the same model this panel edits, so evaluation stays a level up).
export default function GoalsPanel({ model, onChange, goalsEval }) {
  const { C: d } = useTheme();
  const goals = model.goals || [];
  const stockVars = model.stocks || [];
  const allVars = [...stockVars, ...(model.flows || []), ...(model.auxiliaries || [])];

  function updateGoal(id, patch) { onChange({ ...model, goals: goals.map(g => g.id === id ? { ...g, ...patch } : g) }); }
  function addGoal() {
    const id = `g_${Date.now()}`;
    onChange({ ...model, goals: [...goals, { id, label: 'New Goal', metric: 'stock final value', variableId: null, operator: '<', target: 0 }] });
  }
  function deleteGoal(id) { onChange({ ...model, goals: goals.filter(g => g.id !== id) }); }

  return (
    <div style={{ maxWidth: '900px', margin: '0 auto 16px', padding: t.space.md, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: t.space.sm }}>
        <span style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted }}>{`Goals (${goals.length})`}</span>
        <button onClick={addGoal} style={{ padding: '3px 8px', fontSize: t.fontSize.xs, color: d.accent, background: 'none', border: `1px solid ${d.accent}44`, borderRadius: t.radius.sm, cursor: 'pointer' }}>+ Add goal</button>
      </div>
      {goals.length === 0 && <p style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>No goals defined. Goals check whether a variable stays within a target range.</p>}
      {goals.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: t.space.sm }}>
          {goals.map(g => {
            const varsForMetric = g.metric?.startsWith('stock') ? stockVars : allVars;
            const ev = goalsEval.find(e => e.id === g.id);
            return (
              <div key={g.id} style={{ display: 'flex', alignItems: 'center', gap: t.space.sm, background: d.bg, padding: '6px 10px', borderRadius: t.radius.sm, border: `1px solid ${d.border}` }}>
                {ev?.evaluated && <span style={{ display: 'flex', color: ev.pass ? d.success : d.danger, flexShrink: 0 }}>{ev.pass ? <IconCheck size={12} /> : <IconCircleX size={12} />}</span>}
                <input type="text" value={g.label || ''} placeholder="Label" onChange={e => updateGoal(g.id, { label: e.target.value })} style={{ width: '80px', padding: '4px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs }} />
                <select value={g.metric || 'stock final value'} onChange={e => updateGoal(g.id, { metric: e.target.value, variableId: null })} style={{ padding: '4px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs }}>
                  <option value="stock final value">{`${NODE_LABELS.stock.singular} final`}</option>
                  <option value="stock mean">{`${NODE_LABELS.stock.singular} mean`}</option>
                  <option value="stock peak">{`${NODE_LABELS.stock.singular} peak`}</option>
                  <option value="flow mean">{`${NODE_LABELS.flow.singular} mean`}</option>
                  <option value="auxiliary final">{`${NODE_LABELS.auxiliary.singular} final`}</option>
                </select>
                <select value={g.variableId || ''} onChange={e => updateGoal(g.id, { variableId: e.target.value || null })} style={{ padding: '4px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs }}>
                  <option value="">Select…</option>
                  {varsForMetric.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
                <select value={g.operator || '<'} onChange={e => updateGoal(g.id, { operator: e.target.value })} style={{ padding: '4px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs }}>
                  <option value="<">{'<'}</option>
                  <option value="<=">{'<='}</option>
                  <option value=">">{'>'}</option>
                  <option value=">=">{'>='}</option>
                  <option value="=">{'='}</option>
                </select>
                <input type="number" step="any" value={g.target ?? 0} onChange={e => updateGoal(g.id, { target: Number(e.target.value) })} style={{ width: '60px', padding: '4px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.xs }} />
                {ev?.evaluated && <span style={{ fontSize: t.fontSize.xs, color: d.textMuted, minWidth: '60px', textAlign: 'right' }}>{ev.actual != null ? ev.actual.toFixed(2) : ''}</span>}
                <button onClick={() => deleteGoal(g.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '12px', padding: 0, lineHeight: 1 }}>×</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
