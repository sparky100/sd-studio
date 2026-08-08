import React, { useState } from 'react';
import SplitPanel from './SplitPanel.jsx';
import EquationEditor from '../shared/EquationEditor.jsx';
import SubscriptSelector from './SubscriptSelector.jsx';
import SectorSelector from './SectorSelector.jsx';
import { getVariableNames } from './variableNames.js';
import { syncCausalLinksForEquation } from '../shared/equationCausalLinks.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { NODE_LABELS } from '../../shared/nodeLabels.js';

let idCounter = 0;
function uid() { return `a_${Date.now()}_${idCounter++}`; }

export default function AuxiliariesTab({ model, onChange }) {
  const { C: d } = useTheme();
  const inStyle = { width: '100%', boxSizing: 'border-box', padding: '7px 10px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, color: d.text, outline: 'none' };

  function Field({ label }, children) {
    return React.createElement('div', { style: { marginBottom: t.space.md } },
      React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, label),
      children,
    );
  }

  const [selectedId, setSelectedId] = useState(null);
  const auxiliaries = model.auxiliaries || [];
  const selected = auxiliaries.find(a => a.id === selectedId);

  function update(id, patch) {
    let newModel = { ...model, auxiliaries: auxiliaries.map(a => a.id === id ? { ...a, ...patch } : a) };
    if (patch.equation !== undefined) {
      newModel = { ...newModel, causalLinks: syncCausalLinksForEquation(newModel, id, patch.equation) };
    }
    onChange(newModel);
  }
  function handleAdd() {
    const na = { id: uid(), name: `New ${NODE_LABELS.auxiliary.singular}`, units: '', equation: '0', description: '' };
    onChange({ ...model, auxiliaries: [...auxiliaries, na] }); setSelectedId(na.id);
  }
  function handleDelete(id) { onChange({ ...model, auxiliaries: auxiliaries.filter(a => a.id !== id) }); if (selectedId === id) setSelectedId(null); }

  return React.createElement(SplitPanel, {
    items: auxiliaries.map(a => ({ id: a.id, label: a.name, sublabel: a.units || '(no units)' })),
    selectedId, onSelect: setSelectedId,
    onAdd: handleAdd, addLabel: `+ Add ${NODE_LABELS.auxiliary.singular}`,
    onDelete: handleDelete,
  },
    selected && React.createElement('div', null,
      Field({ label: 'Name' }, React.createElement('input', { type: 'text', value: selected.name, onChange: e => update(selected.id, { name: e.target.value }), style: inStyle })),
      Field({ label: 'Units' },
        React.createElement('div', null,
          React.createElement('input', { type: 'text', value: selected.units || '', onChange: e => update(selected.id, { units: e.target.value }), style: inStyle }),
          !selected.units && React.createElement('p', { style: { margin: '4px 0 0', fontSize: t.fontSize.xs, color: d.warning } }, 'Units are optional but recommended — filling them in helps catch equation mistakes.'),
        ),
      ),
      React.createElement(EquationEditor, {
        label: 'Equation', value: selected.equation,
        onChange: v => update(selected.id, { equation: v }),
        variableNames: getVariableNames(model, 'auxiliary', selectedId),
        model,
        placeholder: 'e.g. birth_rate * Population',
      }),
      Field({ label: 'Description (optional)' },
        React.createElement('textarea', { value: selected.description || '', rows: 4, onChange: e => update(selected.id, { description: e.target.value }), style: { ...inStyle, resize: 'vertical' } }),
      ),
      React.createElement(SubscriptSelector, { model, value: selected.subscript, onChange: v => update(selected.id, { subscript: v }) }),
      React.createElement(SectorSelector, { model, value: selected.subModelId, onChange: v => update(selected.id, { subModelId: v }) }),
    ),
  );
}
