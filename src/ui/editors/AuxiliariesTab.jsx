import React, { useState } from 'react';
import SplitPanel from './SplitPanel.jsx';
import EquationEditor from '../shared/EquationEditor.jsx';
import { getVariableNames } from './variableNames.js';
import t from '../shared/tokens.js';

let idCounter = 0;
function uid() { return `a_${Date.now()}_${idCounter++}`; }

export default function AuxiliariesTab({ model, onChange }) {
  const [selectedId, setSelectedId] = useState(null);
  const auxiliaries = model.auxiliaries || [];
  const selected = auxiliaries.find(a => a.id === selectedId);

  function update(id, patch) {
    onChange({ ...model, auxiliaries: auxiliaries.map(a => a.id === id ? { ...a, ...patch } : a) });
  }

  function handleAdd() {
    const a = { id: uid(), name: 'New Auxiliary', units: '', equation: '0', description: '' };
    onChange({ ...model, auxiliaries: [...auxiliaries, a] });
    setSelectedId(a.id);
  }

  function handleDelete(id) {
    onChange({ ...model, auxiliaries: auxiliaries.filter(a => a.id !== id) });
    if (selectedId === id) setSelectedId(null);
  }

  const varNames = getVariableNames(model, 'auxiliary', selectedId);

  return React.createElement(SplitPanel, {
    items: auxiliaries.map(a => ({ id: a.id, label: a.name, sublabel: a.units || '(no units)' })),
    selectedId, onSelect: setSelectedId,
    onAdd: handleAdd, addLabel: '+ Add Auxiliary',
    onDelete: handleDelete,
  },
    selected && React.createElement('div', null,
      React.createElement('label', { style: { display: 'block', marginBottom: t.space.md } },
        React.createElement('span', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs } }, 'Name'),
        React.createElement('input', {
          type: 'text', value: selected.name,
          onChange: e => update(selected.id, { name: e.target.value }),
          style: { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base },
        }),
      ),
      React.createElement('label', { style: { display: 'block', marginBottom: t.space.md } },
        React.createElement('span', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs } }, 'Units'),
        React.createElement('input', {
          type: 'text', value: selected.units || '',
          onChange: e => update(selected.id, { units: e.target.value }),
          style: { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base },
        }),
        !selected.units && React.createElement('p', { style: { margin: '4px 0 0', fontSize: t.fontSize.xs, color: t.warning } }, 'Units are required for dimensional analysis.'),
      ),
      React.createElement(EquationEditor, {
        label: 'Equation', value: selected.equation,
        onChange: v => update(selected.id, { equation: v }),
        variableNames: varNames,
        placeholder: 'e.g. 0.1 * S',
      }),
      React.createElement('label', { style: { display: 'block', marginBottom: t.space.md } },
        React.createElement('span', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs } }, 'Description (optional)'),
        React.createElement('textarea', {
          value: selected.description || '', rows: 2,
          onChange: e => update(selected.id, { description: e.target.value }),
          style: { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.sm, resize: 'vertical' },
        }),
      ),
    ),
  );
}
