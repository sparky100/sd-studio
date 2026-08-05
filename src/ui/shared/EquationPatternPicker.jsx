import { useState, useEffect, useRef } from 'react';
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';
import {
  EQUATION_PATTERNS,
  suggestPatternsForVariable,
  autoFillSlots,
  instantiatePattern,
  candidatesForSlot,
} from '../../engine/equationPatterns.js';

// A small dropdown menu of generic equation patterns, plus a slot-assignment
// form for the chosen pattern. Used inside EquationEditor (as a toolbar
// insert menu) and inside InspectorPanel (as contextual chips).

function useClickOutside(ref, onClose) {
  useEffect(() => {
    function onDocClick(e) { if (ref.current && !ref.current.contains(e.target)) onClose(); }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [ref, onClose]);
}

export function PatternMenu({ label = 'Insert Pattern ▾', model, ownerId, ownerKind, onPick, disabled }) {
  const { C: d } = useTheme();
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  useClickOutside(ref, () => setOpen(false));

  const suggestions = model && ownerId ? suggestPatternsForVariable(model, ownerId, ownerKind) : [];
  if (suggestions.length === 0) return null;

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(o => !o)}
        style={{
          padding: '4px 9px', minHeight: '28px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm,
          background: open ? d.surfaceHover : 'none', color: d.textMuted, fontSize: t.fontSize.xs,
          fontWeight: t.fontWeight.medium, cursor: disabled ? 'default' : 'pointer', whiteSpace: 'nowrap',
        }}
      >{label}</button>
      {open && (
        <div style={{
          position: 'absolute', top: '32px', left: 0, zIndex: t.zIndex.overlay, minWidth: '220px', maxWidth: '320px',
          maxHeight: '320px', overflowY: 'auto', background: d.surfaceAlt, border: `1px solid ${d.border}`,
          borderRadius: t.radius.md, boxShadow: t.shadow.lg, padding: t.space.xs,
        }}>
          {suggestions.map(({ pattern }) => (
            <button
              key={pattern.id}
              type="button"
              onClick={() => { onPick(pattern); setOpen(false); }}
              style={{
                display: 'block', width: '100%', textAlign: 'left', padding: '6px 8px', border: 'none', borderRadius: t.radius.sm,
                background: 'none', cursor: 'pointer', fontFamily: t.fontFamily,
              }}
              onMouseEnter={e => { e.currentTarget.style.background = d.surfaceHover; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
            >
              <div style={{ fontSize: t.fontSize.sm, color: d.text, fontWeight: t.fontWeight.medium }}>{pattern.label}</div>
              <div style={{ fontSize: '10px', color: d.textMuted, marginTop: '1px' }}>{pattern.description}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function PatternSlotForm({ pattern, model, ownerId, ownerKind, onConfirm, onCancel, placement = 'inline', existingEquation = '' }) {
  const { C: d } = useTheme();
  const [assignments, setAssignments] = useState(() => autoFillSlots(pattern, model, ownerId, ownerKind));

  function setSlot(key, name) {
    const allVars = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])];
    const selected = allVars.find(v => v.name === name);
    setAssignments(prev => ({ ...prev, [key]: selected || null }));
  }

  function slotOptions(slot) {
    return candidatesForSlot(model, ownerId, slot);
  }

  function confirm() {
    if (!allSlotsFilled) return; // belt-and-suspenders — the button below is also disabled
    const eq = instantiatePattern(pattern, assignments, model, ownerId);
    onConfirm(eq);
  }

  // Insert must be disabled while any slot is still on "Select…" —
  // instantiatePattern leaves an unassigned slot's `{slotKey}` placeholder
  // text verbatim in the output, which used to get written straight into
  // the model's equation field before any validation gate. The user only
  // found out from a later parse-error banner, by which point the
  // malformed text (with literal `{...}` syntax) was already committed.
  const allSlotsFilled = pattern.slots.every(s => assignments[s.key]);

  const footer = (
    <div style={{ display: 'flex', gap: t.space.xs, justifyContent: 'flex-end', marginTop: t.space.xs }}>
      <button
        type="button"
        onClick={onCancel}
        style={{ padding: '4px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: 'none', color: d.text, cursor: 'pointer', fontSize: t.fontSize.xs }}
      >Cancel</button>
      <button
        type="button"
        onClick={confirm}
        disabled={!allSlotsFilled}
        title={allSlotsFilled ? undefined : 'Fill in every slot above before inserting'}
        style={{
          padding: '4px 10px', border: 'none', borderRadius: t.radius.sm,
          background: allSlotsFilled ? d.accent : d.surfaceHover,
          color: allSlotsFilled ? d.accentText : d.textMuted,
          cursor: allSlotsFilled ? 'pointer' : 'not-allowed',
          opacity: allSlotsFilled ? 1 : 0.6,
          fontSize: t.fontSize.xs,
        }}
      >Insert</button>
    </div>
  );

  const hasExisting = typeof existingEquation === 'string' && existingEquation.trim() && existingEquation.trim() !== '0';

  const body = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: t.space.xs }}>
      {hasExisting && (
        <div style={{ fontSize: '10px', color: d.warning, lineHeight: 1.4, padding: '4px 6px', background: d.warning + '14', borderRadius: t.radius.sm }}>
          This will replace the current equation: <code style={{ fontFamily: t.fontMono }}>{existingEquation}</code>
        </div>
      )}
      {pattern.slots.map(slot => {
        const options = slotOptions(slot);
        const value = assignments[slot.key]?.name || '';
        return (
          <div key={slot.key} style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            <label style={{ fontSize: '10px', color: d.textMuted, fontWeight: t.fontWeight.medium }}>{slot.label}</label>
            <select
              value={value}
              onChange={e => setSlot(slot.key, e.target.value)}
              style={{
                padding: '5px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm,
                background: d.inputBg, color: d.text, fontSize: t.fontSize.xs,
              }}
            >
              <option value="">Select…</option>
              {options.map(v => <option key={v.id} value={v.name}>{v.name}</option>)}
            </select>
          </div>
        );
      })}
      {footer}
    </div>
  );

  if (placement === 'popover') {
    return (
      <div style={{
        position: 'absolute', top: '28px', left: 0, zIndex: t.zIndex.overlay, width: '240px',
        background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
        boxShadow: t.shadow.lg, padding: t.space.sm,
      }}>
        <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: t.space.xs }}>{pattern.label}</div>
        {body}
      </div>
    );
  }

  return (
    <div style={{
      marginTop: t.space.xs, padding: t.space.sm, background: d.surfaceAlt,
      border: `1px solid ${d.border}`, borderRadius: t.radius.md,
    }}>
      <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.text, marginBottom: t.space.xs }}>{pattern.label}</div>
      {body}
    </div>
  );
}

export function PatternChips({ model, ownerId, ownerKind, onPick, disabled }) {
  const { C: d } = useTheme();
  const suggestions = model && ownerId ? suggestPatternsForVariable(model, ownerId, ownerKind).slice(0, 4) : [];
  if (suggestions.length === 0) return null;

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: t.space.xs, alignItems: 'center' }}>
      <span style={{ fontSize: '10px', color: d.textMuted, fontWeight: t.fontWeight.medium }}>Pattern:</span>
      {suggestions.map(({ pattern, assignments }) => {
        const filled = pattern.slots.filter(s => assignments[s.key]).length;
        const total = pattern.slots.length;
        return (
          <button
            key={pattern.id}
            type="button"
            disabled={disabled}
            onClick={() => onPick(pattern)}
            title={pattern.description}
            style={{
              padding: '3px 8px', border: `1px solid ${d.border}`, borderRadius: t.radius.pill || '999px',
              background: 'none', color: d.textMuted, cursor: disabled ? 'default' : 'pointer', fontSize: '10px',
            }}
          >
            {pattern.label}{filled < total && <span style={{ color: d.warning, marginLeft: '4px' }}>({filled}/{total})</span>}
          </button>
        );
      })}
    </div>
  );
}
