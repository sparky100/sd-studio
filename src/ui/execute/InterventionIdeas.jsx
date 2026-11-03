import { useMemo, useState } from 'react';
import { interventionSuggestions, validExperimentValue } from './interventionSuggestions.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import t from '../shared/tokens.js';
import { IconCheck } from '../shared/Icon.jsx';

function Experiment({ idea, onReview, disabled }) {
  const [value, setValue] = useState('');
  const { C: d } = useTheme();
  return <div style={{ borderTop: `1px solid ${d.border}`, padding: '12px 0', overflowWrap: 'anywhere' }}>
    <strong>{idea.question}</strong>
    <p><strong>Why this question?</strong> {idea.reason}</p>
    <p><strong>What to watch:</strong> {idea.watch}</p>
    <details><summary>See the model relationship</summary>{idea.relationships.map(r => <p key={r.name}><code>{r.name} = {r.equation}</code></p>)}</details>
    {idea.description && <p>{idea.description}</p>}
    <p><strong>What to change:</strong> {idea.name}. Current value: {idea.value} {idea.units}</p>
    <label>Comparison value for {idea.name}{' '}
      {idea.isBoolean ? <select style={{ minHeight: 44 }} value={value} onChange={e => setValue(e.target.value)}><option value="">Choose…</option><option value="0">Off (0)</option><option value="1">On (1)</option></select>
        : <input type="number" step="any" value={value} min={idea.timing ? Math.max(Number.MIN_VALUE, idea.min ?? 0) : idea.min} max={idea.max} onChange={e => setValue(e.target.value)} style={{ width: '120px', maxWidth: '100%', boxSizing: 'border-box', minHeight: 44 }} />}
    </label>{' '}
    <button disabled={disabled || !validExperimentValue(idea, value)} onClick={() => onReview({ name: `Explore ${idea.name}`, overrides: { [idea.id]: Number(value) }, description: `${idea.question}\n${idea.name}: ${idea.value} → ${Number(value)} ${idea.units}.\n${idea.reason}\n${idea.watch}` })} style={{ minHeight: 44 }}>Review scenario</button>
    <p>Choose a different value to review. {Number.isFinite(idea.min) && Number.isFinite(idea.max) ? `Model range: ${idea.min} to ${idea.max}.` : "No alternative range is supplied by the model; choose one you can justify."}</p>
  </div>;
}

export default function InterventionIdeas({ model, scenarios, onReview, onSelectExisting, viewOnly, canSelectExisting = () => true, isSelected = () => false }) {
  const { C: d } = useTheme();
  const [open, setOpen] = useState(false);
  const ideas = useMemo(() => open ? interventionSuggestions(model, scenarios) : { existing: [], candidates: [] }, [open, model, scenarios]);
  return <details open={open} style={{ margin: '12px 0', padding: 12, border: `1px solid ${d.border}`, borderRadius: t.radius.md, color: d.text, fontSize: t.fontSize.sm }}>
    <summary onClick={e => { e.preventDefault(); setOpen(value => !value); }} style={{ cursor: 'pointer', minHeight: 44 }}>What might Donella say?</summary>
    {open && <>
    <p>Where could you intervene? Prompts inspired by Donella Meadows’ <a href="https://donellameadows.org/archives/leverage-points-places-to-intervene-in-a-system/" target="_blank" rel="noreferrer">Leverage Points</a> (1999), not her words or a ranking of the best policies.</p>
    <p>Start with a question about the relationships in your model, or reuse an existing experiment. Direct effects help explain the question; feedback can change the eventual outcome. Choose a value you can justify. Nothing runs or saves until you use the scenario controls.</p>
    {ideas.existing.map(s => <div key={s.id} style={{ paddingBottom: 10, overflowWrap: 'anywhere' }}><strong>{s.name}</strong>{s.description && <p>{s.description}</p>}<button disabled={isSelected(s.id) || !canSelectExisting(s.id)}
      aria-label={isSelected(s.id) ? `${s.name} included in comparison` : `Include ${s.name} in comparison`}
      title={isSelected(s.id) ? 'Uncheck this scenario in the comparison list to remove it.' : undefined}
      style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 6, ...(isSelected(s.id) ? { color: d.success } : {}) }}
      onClick={() => onSelectExisting(s.id)}>
      {isSelected(s.id) ? <><IconCheck size={14} />Included in comparison</> : `Include ${s.name} in comparison`}
    </button><span aria-live="polite" style={{ display: 'block' }}>{isSelected(s.id) ? `${s.name} is selected. Use Run & Save Comparison when ready.` : ''}</span></div>)}
    {ideas.candidates.map(idea => <Experiment key={`${idea.id}:${idea.value}`} idea={idea} onReview={onReview} disabled={viewOnly} />)}
    {!ideas.existing.length && !ideas.candidates.length && <p>No referenced, individually adjustable parameters were identified. You can still use New Scenario to explore starting values or other controls.</p>}
    {viewOnly && <p>Make a copy of the model to save your own experiments.</p>}
    <p>Changing who receives information, how decisions are made, or the system’s goal may require changing the model itself. A sensitive number is not automatically a useful policy lever.</p>
    </>}
  </details>;
}
