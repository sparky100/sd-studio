import { useMemo, useState } from 'react';
import { interventionSuggestions, validExperimentValue } from './interventionSuggestions.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import t from '../shared/tokens.js';
import { IconCheck } from '../shared/Icon.jsx';

const row = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.md, minWidth: 0 };
const copy = { flex: '1 1 20rem', minWidth: 0, overflowWrap: 'anywhere' };
const paragraph = { margin: `${t.space.sm} 0`, lineHeight: 1.5 };
const disclosure = { cursor: 'pointer', minHeight: 44, alignContent: 'center' };
const buttonStyle = d => ({ minHeight: 44, padding: `${t.space.sm} ${t.space.md}`, border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: d.surface, color: d.text, font: 'inherit', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: t.space.sm, maxWidth: '100%' });
const cardStyle = d => ({ marginTop: t.space.md, padding: t.space.md, border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: d.surfaceAlt, minWidth: 0, overflowWrap: 'anywhere' });

function Experiment({ idea, onReview, disabled }) {
  const [value, setValue] = useState('');
  const { C: d } = useTheme();
  const valid = validExperimentValue(idea, value);
  const inputStyle = { width: '120px', maxWidth: '100%', boxSizing: 'border-box', minHeight: 44, padding: t.space.sm, border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, font: 'inherit' };
  return <article style={cardStyle(d)}>
    <strong>{idea.question}</strong>
    <p style={{ ...paragraph, color: d.textMuted }}>Change {idea.name}. Current value: {idea.value} {idea.units}</p>
    <details>
      <summary style={disclosure}>Why test this?</summary>
      <p style={paragraph}><strong>Why this question?</strong> {idea.reason}</p>
      <p style={paragraph}><strong>What to watch:</strong> {idea.watch}</p>
      {idea.description && <p style={paragraph}>{idea.description}</p>}
      <details><summary style={disclosure}>See the model relationship</summary>{idea.relationships.map(r => <p style={paragraph} key={r.name}><code>{r.name} = {r.equation}</code></p>)}</details>
    </details>
    <div style={row}>
      <label style={{ ...row, flex: '1 1 16rem' }}>Comparison value for {idea.name}{' '}
        {idea.isBoolean ? <select style={inputStyle} value={value} onChange={e => setValue(e.target.value)}><option value="">Choose…</option><option value="0">Off (0)</option><option value="1">On (1)</option></select>
          : <input type="number" step="any" value={value} min={idea.timing ? Math.max(Number.MIN_VALUE, idea.min ?? 0) : idea.min} max={idea.max} onChange={e => setValue(e.target.value)} style={inputStyle} />}
      </label>
      <button disabled={disabled || !valid} onClick={() => onReview({ name: `Explore ${idea.name}`, overrides: { [idea.id]: Number(value) }, description: `${idea.question}\n${idea.name}: ${idea.value} → ${Number(value)} ${idea.units}.\n${idea.reason}\n${idea.watch}` })} style={{ ...buttonStyle(d), opacity: disabled || !valid ? 0.55 : 1 }}>Review scenario</button>
    </div>
    <p style={{ ...paragraph, color: d.textMuted }}>Choose a different value to review. {Number.isFinite(idea.min) && Number.isFinite(idea.max) ? `Model range: ${idea.min} to ${idea.max}.` : 'Choose a value you can justify; the model supplies no alternative range.'}</p>
  </article>;
}

export default function InterventionIdeas({ model, scenarios, onReview, onSelectExisting, onRemoveExisting, viewOnly, canSelectExisting = () => true, isSelected = () => false }) {
  const { C: d } = useTheme();
  const [open, setOpen] = useState(false);
  const ideas = useMemo(() => open ? interventionSuggestions(model, scenarios) : { existing: [], candidates: [] }, [open, model, scenarios]);
  return <details open={open} style={{ margin: `${t.space.md} 0`, padding: t.space.md, border: `1px solid ${d.border}`, borderRadius: t.radius.md, color: d.text, fontSize: t.fontSize.sm, minWidth: 0 }}>
    <summary onClick={e => { e.preventDefault(); setOpen(value => !value); }} style={{ ...disclosure, fontWeight: 600 }}>Explore possible intervention</summary>
    {open && <>
      <p style={paragraph}>Choose an existing scenario or explore a change. Review your selection, then run the comparison using the scenario controls.</p>
      {ideas.existing.length > 0 && <p style={{ ...paragraph, fontWeight: 600 }}>Use an existing scenario</p>}
      {ideas.existing.map(s => <article key={s.id} style={cardStyle(d)}>
        <div style={row}>
          <div style={copy}><strong>{s.name}</strong>{s.description && <p style={{ ...paragraph, whiteSpace: 'pre-line' }}>{s.description}</p>}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: t.space.sm }}>
            <button disabled={isSelected(s.id) || !canSelectExisting(s.id)}
              aria-label={isSelected(s.id) ? `${s.name} included in comparison` : `Include ${s.name} in comparison`}
              style={{ ...buttonStyle(d), ...(isSelected(s.id) ? { color: d.success } : {}) }}
              onClick={() => onSelectExisting(s.id)}>
              {isSelected(s.id) ? <><IconCheck size={14} />Added</> : 'Add to comparison'}
            </button>
            {isSelected(s.id) && onRemoveExisting && <button aria-label={`Remove ${s.name} from comparison`} style={buttonStyle(d)} onClick={() => onRemoveExisting(s.id)}>Remove</button>}
          </div>
        </div>
        <span aria-live="polite" style={{ display: 'block', color: d.textMuted }}>{isSelected(s.id) ? `${s.name} is selected. Use Run & Save Comparison when ready.` : ''}</span>
        {!isSelected(s.id) && !canSelectExisting(s.id) && <p style={{ ...paragraph, color: d.textMuted }}>Comparison is full. Remove a selected scenario to add this one.</p>}
      </article>)}
      {ideas.candidates.length > 0 && <p style={{ ...paragraph, fontWeight: 600 }}>Explore a parameter change</p>}
      {ideas.candidates.map(idea => <Experiment key={`${idea.id}:${idea.value}`} idea={idea} onReview={onReview} disabled={viewOnly} />)}
      {!ideas.existing.length && !ideas.candidates.length && <p style={paragraph}>No referenced, individually adjustable parameters were identified. Use New Scenario to explore starting values or other controls.</p>}
      {viewOnly && <p style={paragraph}>Make a copy of the model to save your own experiments.</p>}
      <details style={{ marginTop: t.space.md, color: d.textMuted }}>
        <summary style={disclosure}>About these suggestions</summary>
        <p style={paragraph}>Suggestions use rules based on your model’s parameters and relationships. This section does not call an AI service. Existing scenario descriptions come from the saved model.</p>
        <p style={paragraph}>Inspired by Donella Meadows’ <a href="https://donellameadows.org/archives/leverage-points-places-to-intervene-in-a-system/" target="_blank" rel="noreferrer">Leverage Points</a> (1999). These are prompts to explore, not her words or a ranking of policies.</p>
        <p style={paragraph}>Feedback can change the eventual outcome. Changing information, decision rules or goals may require changing the model itself. A sensitive number is not automatically a useful policy lever.</p>
      </details>
    </>}
  </details>;
}
