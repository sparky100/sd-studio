import React from 'react';
import EquationEditor from '../shared/EquationEditor.jsx';
import { getVariableNames } from './variableNames.js';
import { getSubscripts, elementsOfSubscripts } from '../../engine/subscriptUtils.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// Per-element equation overrides ("except-clauses") for a subscripted
// stock/flow/auxiliary — see Phase 3 of the engine-expansion plan and
// integrator.js's parseWithExceptions/astForElement. Every composite
// element uses the variable's own (apply-to-all) equation UNLESS it has an
// override here. Only ever rendered when the owning variable is actually
// subscripted (see FormsEditor.jsx's `hasSubscripts(item) && ...` gate) —
// this component itself assumes that and returns null otherwise, matching
// the codebase's existing convention of keeping advanced/optional sections
// invisible for the common case rather than rendering an empty shell.
export default function ExceptClauseEditor({ model, item, kind, onChange, focusFormula, onClearFocusFormula }) {
  const { C: d } = useTheme();
  const subscripts = getSubscripts(item);
  if (subscripts.length === 0) return null;

  const rangeById = Object.fromEntries((model.subscriptRanges || []).map(r => [r.id, r]));
  const allElements = elementsOfSubscripts(subscripts, rangeById);
  const overrides = item.exceptEquations || {};
  const overriddenKeys = Object.keys(overrides).filter(k => allElements.includes(k));
  const availableKeys = allElements.filter(k => !overrides[k]);

  function setOverride(key, eqnText) {
    onChange({ exceptEquations: { ...overrides, [key]: eqnText } });
  }
  function removeOverride(key) {
    const next = { ...overrides };
    delete next[key];
    onChange({ exceptEquations: next });
  }
  function addOverride(key) {
    if (!key) return;
    setOverride(key, item.equation || item.initialEquation || '0');
  }

  const variableNames = getVariableNames(model, kind, item.id);
  const selectStyle = { padding: '5px 8px', border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.sm, background: d.inputBg, color: d.text };

  return React.createElement('div', { style: { marginBottom: t.space.md, border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: t.space.sm } },
    React.createElement('div', { style: { fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, color: d.textMuted, marginBottom: t.space.xs } },
      `Per-element overrides (optional) — ${overriddenKeys.length}/${allElements.length} customized`,
    ),
    React.createElement('p', { style: { margin: '0 0 8px', fontSize: t.fontSize.xs, color: d.textMuted } },
      'Every element uses the equation above, unless overridden here for that one specific combination.',
    ),
    ...overriddenKeys.map(key => React.createElement('div', { key, style: { marginBottom: t.space.sm } },
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm, marginBottom: '4px' } },
        React.createElement('span', { style: { fontSize: t.fontSize.xs, fontFamily: t.fontMono, color: d.text, fontWeight: t.fontWeight.semibold } }, `[${key.split('|').join(', ')}]`),
        React.createElement('button', {
          type: 'button', onClick: () => removeOverride(key),
          style: { marginLeft: 'auto', padding: '2px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: 'none', color: d.danger, cursor: 'pointer', fontSize: '11px' },
        }, 'Remove override'),
      ),
      React.createElement(EquationEditor, {
        value: overrides[key], onChange: v => setOverride(key, v),
        focusReference: focusFormula?.field === 'exceptEquations' && focusFormula.element === key ? focusFormula : null,
        onFocusReferenceHandled: onClearFocusFormula,
        variableNames, model, placeholder: item.equation || item.initialEquation || '',
      }),
    )),
    availableKeys.length > 0 && React.createElement('select', {
      value: '', onChange: e => addOverride(e.target.value), style: selectStyle,
    },
      React.createElement('option', { value: '' }, '+ Override an element…'),
      ...availableKeys.map(key => React.createElement('option', { key, value: key }, key.split('|').join(', '))),
    ),
  );
}
