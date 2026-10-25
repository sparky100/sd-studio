import { useState } from 'react';
import {
  renameSubscriptElement, removeSubscriptElement, planSubscriptElementRemoval,
  planElementAddition, applyElementAddition,
  SubscriptElementError,
} from '../../engine/subscriptElements.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// The elements of one subscript range, each its own field.
//
// This replaced a single comma-separated text box, which could not tell a
// rename from "remove one element, add another": renaming West to North
// left every constant's West value orphaned (North silently became 0), and
// broke Population[West] and West's override equations. Here a rename is a
// rename — carried through the whole model by renameSubscriptElement — and
// removing an element first says what uses it.
//
// `onElementRenamed(rangeId, oldEl, newEl)` lets the caller carry the
// rename to what lives outside the model JSON (saved scenarios, the
// published simulator's exposed parameters).

function ElementRow({ value, onRename, onRemove, d, inStyle }) {
  const [draft, setDraft] = useState(null);
  const shown = draft ?? value;
  function commit() {
    if (draft === null) return;
    const next = draft;
    setDraft(null);
    if (next !== value) onRename(next);
  }
  return (
    <div style={{ display: 'flex', gap: t.space.xs, alignItems: 'center', marginBottom: 4 }}>
      <input
        type="text"
        value={shown}
        aria-label={`Element ${value}`}
        onChange={e => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setDraft(null); }}
        style={{ ...inStyle, flex: 1 }}
      />
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove element ${value}`}
        title="Remove this element"
        style={{ background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, color: d.textMuted, cursor: 'pointer', padding: '4px 8px', fontSize: t.fontSize.xs }}
      >×</button>
    </div>
  );
}

export default function SubscriptElementsEditor({ range, model, onChange, onElementRenamed, inStyle }) {
  const { C: d } = useTheme();
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [adding, setAdding] = useState('');
  const [pendingRemoval, setPendingRemoval] = useState(null); // { el, plan } | null
  const [pendingAddition, setPendingAddition] = useState(null); // plan | null
  const elements = range.elements || [];

  function rename(oldEl, newEl) {
    setError(null);
    setNotice(null);
    try {
      const { model: next, changes } = renameSubscriptElement(model, range.id, oldEl, newEl);
      onChange(next);
      // Saved scenarios and the published simulator store per-element keys
      // outside the model; the caller updates them and reports what it
      // could not.
      Promise.resolve(onElementRenamed?.(range.id, oldEl, newEl))
        .then(r => { if (r?.failed?.length) setError(`${oldEl} was renamed in the model, but ${r.failed.join(' and ')} could not be updated and still refer to ${oldEl}.`); })
        .catch(() => setError(`${oldEl} was renamed in the model, but saved scenarios and the published simulator could not be updated.`));
      const carried = [
        changes.values && `${changes.values} value${changes.values === 1 ? '' : 's'}`,
        changes.overrides && `${changes.overrides} per-element equation${changes.overrides === 1 ? '' : 's'}`,
        changes.references && `${changes.references} reference${changes.references === 1 ? '' : 's'} in equations`,
      ].filter(Boolean);
      setNotice(`Renamed ${oldEl} to ${newEl}${carried.length ? `, with ${carried.join(', ')}` : ''}.`);
    } catch (e) {
      if (e instanceof SubscriptElementError) setError(e.message); else throw e;
    }
  }

  function askRemove(el) {
    setError(null);
    setNotice(null);
    if (elements.length <= 1) { setError('A subscript range needs at least one element.'); return; }
    const plan = planSubscriptElementRemoval(model, range.id, el);
    if (!plan.references.length && !plan.values && !plan.overrides && !plan.backingLinks) {
      onChange(removeSubscriptElement(model, range.id, el));
      return;
    }
    setPendingRemoval({ el, plan });
  }

  function confirmRemove() {
    onChange(removeSubscriptElement(model, range.id, pendingRemoval.el));
    setPendingRemoval(null);
  }

  // New elements, one or several (comma-separated). Adding never renames.
  // A new element needs a value for every subscripted constant before the
  // model can run cleanly, so the editor asks how to seed them instead of
  // leaving each one at a silent 0.
  function add() {
    setError(null);
    setNotice(null);
    const names = adding.split(',').map(s => s.trim()).filter(Boolean);
    if (!names.length) return;
    try {
      const plan = planElementAddition(model, range.id, names);
      if (plan.constants.length === 0) {
        onChange(plan.model);
        setAdding('');
        setNotice(`Added ${names.join(', ')}.`);
        return;
      }
      setPendingAddition(plan);
      setAdding('');
    } catch (e) {
      if (e instanceof SubscriptElementError) setError(e.message); else throw e;
    }
  }

  function commitAddition(plan, copyFrom) {
    const { model: next, filled } = applyElementAddition(plan, { copyFrom });
    onChange(next);
    setPendingAddition(null);
    setNotice(`Added ${plan.added.join(', ')}; ${filled} value${filled === 1 ? '' : 's'} ${copyFrom !== null ? `copied from ${copyFrom}` : 'started at 0'}.`);
  }

  const additionCopyFrom = pendingAddition?.constants.find(c => c.copyFrom)?.copyFrom || null;

  return (
    <div>
      {elements.map(el => (
        <ElementRow key={el} value={el} d={d} inStyle={inStyle} onRename={next => rename(el, next)} onRemove={() => askRemove(el)} />
      ))}
      {elements.length === 0 && (
        <p style={{ color: d.warning, fontSize: t.fontSize.xs }}>A subscript range needs at least one element.</p>
      )}
      <div style={{ display: 'flex', gap: t.space.xs, marginTop: t.space.xs }}>
        <input
          type="text"
          value={adding}
          placeholder="Add elements (comma-separated)"
          aria-label="Add elements"
          onChange={e => setAdding(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') add(); }}
          style={{ ...inStyle, flex: 1 }}
        />
        <button type="button" onClick={add} style={{ background: 'none', border: `1px solid ${d.accent}66`, color: d.accent, borderRadius: t.radius.sm, cursor: 'pointer', padding: '4px 10px', fontSize: t.fontSize.xs }}>Add</button>
      </div>
      <p style={{ margin: '4px 0 0', fontSize: '11px', color: d.textMuted }}>
        Renaming an element here renames it everywhere: values, per-element equations and references like Var[{elements[0] || 'Element'}].
      </p>
      {error && <p role="alert" style={{ margin: '6px 0 0', fontSize: t.fontSize.xs, color: d.danger }}>{error}</p>}
      {notice && <p role="status" style={{ margin: '6px 0 0', fontSize: t.fontSize.xs, color: d.textMuted }}>{notice}</p>}
      {pendingAddition && (
        <div role="alertdialog" aria-label={`Add ${pendingAddition.added.join(', ')}?`} style={{ marginTop: t.space.sm, padding: t.space.sm, border: `1px solid ${d.accent}`, borderRadius: t.radius.sm, background: t.alpha(d.accent, 0.08), fontSize: t.fontSize.xs, color: d.text }}>
          <p style={{ margin: '0 0 6px' }}>
            <strong>{`Add ${pendingAddition.added.join(', ')}?`}</strong>{' '}
            {`${pendingAddition.missingCount} value${pendingAddition.missingCount === 1 ? '' : 's'} for ${pendingAddition.constants.map(c => c.name).join(', ')} ${pendingAddition.missingCount === 1 ? 'needs' : 'need'} a value for the new element${pendingAddition.added.length === 1 ? '' : 's'}. `}
            {additionCopyFrom !== null
              ? `Copy ${additionCopyFrom}'s values, or start them at 0.`
              : 'Start them at 0, then edit them.'}
          </p>
          <div style={{ display: 'flex', gap: t.space.xs, flexWrap: 'wrap' }}>
            {additionCopyFrom !== null && (
              <button type="button" onClick={() => commitAddition(pendingAddition, additionCopyFrom)} style={{ background: d.accent, color: '#fff', border: 'none', borderRadius: t.radius.sm, padding: '4px 10px', cursor: 'pointer', fontSize: t.fontSize.xs }}>{`Copy from ${additionCopyFrom}`}</button>
            )}
            <button type="button" onClick={() => commitAddition(pendingAddition, null)} style={{ background: 'none', border: `1px solid ${d.border}`, color: d.text, borderRadius: t.radius.sm, padding: '4px 10px', cursor: 'pointer', fontSize: t.fontSize.xs }}>Start at 0</button>
            <button type="button" onClick={() => setPendingAddition(null)} style={{ background: 'none', border: 'none', color: d.textMuted, borderRadius: t.radius.sm, padding: '4px 10px', cursor: 'pointer', fontSize: t.fontSize.xs }}>Cancel</button>
          </div>
        </div>
      )}
      {pendingRemoval && (
        <div role="alertdialog" aria-label={`Remove ${pendingRemoval.el}?`} style={{ marginTop: t.space.sm, padding: t.space.sm, border: `1px solid ${d.warning}`, borderRadius: t.radius.sm, background: t.alpha(d.warning, 0.08), fontSize: t.fontSize.xs, color: d.text }}>
          <p style={{ margin: '0 0 6px' }}>
            <strong>{`Remove ${pendingRemoval.el}?`}</strong>{' '}
            {[
              pendingRemoval.plan.values && `${pendingRemoval.plan.values} value${pendingRemoval.plan.values === 1 ? '' : 's'} for it will be removed`,
              pendingRemoval.plan.overrides && `${pendingRemoval.plan.overrides} per-element equation${pendingRemoval.plan.overrides === 1 ? '' : 's'} for it will be removed`,
              pendingRemoval.plan.backingLinks && `${pendingRemoval.plan.backingLinks} evidence/assumption link${pendingRemoval.plan.backingLinks === 1 ? '' : 's'} for it will be removed`,
            ].filter(Boolean).join('; ')}
            {pendingRemoval.plan.references.length > 0 && (
              <>{(pendingRemoval.plan.values || pendingRemoval.plan.overrides) ? '. ' : ''}{`It is used in the equations of ${pendingRemoval.plan.references.map(r => r.name).join(', ')} — those will stop validating until you change them.`}</>
            )}
          </p>
          <div style={{ display: 'flex', gap: t.space.xs }}>
            <button type="button" onClick={confirmRemove} style={{ background: d.danger, color: '#fff', border: 'none', borderRadius: t.radius.sm, padding: '4px 10px', cursor: 'pointer', fontSize: t.fontSize.xs }}>Remove anyway</button>
            <button type="button" onClick={() => setPendingRemoval(null)} style={{ background: 'none', border: `1px solid ${d.border}`, color: d.text, borderRadius: t.radius.sm, padding: '4px 10px', cursor: 'pointer', fontSize: t.fontSize.xs }}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
