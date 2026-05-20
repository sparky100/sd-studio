import React, { useState } from 'react';
import SplitPanel from './SplitPanel.jsx';
import t from '../shared/tokens.js';

let idCounter = 0;
function uid() { return `c_${Date.now()}_${idCounter++}`; }

function Field({ label, children }) {
  return React.createElement('label', { style: { display: 'block', marginBottom: t.space.md } },
    React.createElement('span', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs } }, label),
    children,
  );
}

function NumInput({ value, onChange, ...props }) {
  return React.createElement('input', {
    type: 'number', step: '0.01', value: value ?? '',
    onChange: e => onChange(e.target.value === '' ? null : Number(e.target.value)),
    style: { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base },
    ...props,
  });
}

export default function ConstantsTab({ model, onChange }) {
  const [selectedId, setSelectedId] = useState(null);
  const constants = model.constants || [];
  const selected = constants.find(c => c.id === selectedId);

  function update(id, patch) {
    onChange({ ...model, constants: constants.map(c => c.id === id ? { ...c, ...patch } : c) });
  }

  function handleAdd() {
    const c = { id: uid(), name: 'New Constant', units: '', value: 1, min: null, max: null, description: '' };
    onChange({ ...model, constants: [...constants, c] });
    setSelectedId(c.id);
  }

  function handleDelete(id) {
    onChange({ ...model, constants: constants.filter(c => c.id !== id) });
    if (selectedId === id) setSelectedId(null);
  }

  return React.createElement(SplitPanel, {
    items: constants.map(c => ({ id: c.id, label: c.name, sublabel: String(c.value) })),
    selectedId, onSelect: setSelectedId,
    onAdd: handleAdd, addLabel: '+ Add Constant',
    onDelete: handleDelete,
  },
    selected && React.createElement('div', null,
      Field({ label: 'Name' },
        React.createElement('input', {
          type: 'text', value: selected.name,
          onChange: e => update(selected.id, { name: e.target.value }),
          style: { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base },
        }),
      ),
      Field({ label: 'Units' },
        React.createElement('div', null,
          React.createElement('input', {
            type: 'text', value: selected.units || '',
            onChange: e => update(selected.id, { units: e.target.value }),
            style: { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base },
          }),
          !selected.units && React.createElement('p', { style: { margin: '4px 0 0', fontSize: t.fontSize.xs, color: t.warning } }, 'Units are required for dimensional analysis.'),
        ),
      ),
      Field({ label: 'Value' },
        React.createElement(NumInput, { value: selected.value, onChange: v => update(selected.id, { value: v ?? 0 }) }),
      ),
      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: t.space.md, marginBottom: t.space.md } },
        Field({ label: 'Min (optional)' },
          React.createElement(NumInput, {
            value: selected.min, onChange: v => update(selected.id, { min: v }),
            placeholder: 'No minimum',
          }),
        ),
        Field({ label: 'Max (optional)' },
          React.createElement(NumInput, {
            value: selected.max, onChange: v => update(selected.id, { max: v }),
            placeholder: 'No maximum',
          }),
        ),
      ),
      selected.min !== null && selected.min > selected.value && React.createElement('p', { style: { color: t.danger, fontSize: t.fontSize.xs, marginBottom: t.space.sm } }, 'Min is greater than value.'),
      selected.max !== null && selected.max < selected.value && React.createElement('p', { style: { color: t.danger, fontSize: t.fontSize.xs, marginBottom: t.space.sm } }, 'Max is less than value.'),
      Field({ label: 'Description (optional)' },
        React.createElement('textarea', {
          value: selected.description || '', rows: 3,
          onChange: e => update(selected.id, { description: e.target.value }),
          style: { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.sm, resize: 'vertical' },
        }),
      ),
    ),
  );
}
