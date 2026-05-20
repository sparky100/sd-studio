import React, { useState } from 'react';
import SplitPanel from './SplitPanel.jsx';
import EquationEditor from '../shared/EquationEditor.jsx';
import { getVariableNames } from './variableNames.js';
import t from '../shared/tokens.js';

let idCounter = 0;
function uid() { return `s_${Date.now()}_${idCounter++}`; }

function Field({ label, children }) {
  return React.createElement('label', { style: { display: 'block', marginBottom: t.space.md } },
    React.createElement('span', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs } }, label),
    children,
  );
}

function Input({ value, onChange, type = 'text', ...props }) {
  return React.createElement('input', {
    type, value: value ?? '', onChange: e => onChange(type === 'number' ? Number(e.target.value) : e.target.value),
    style: { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base },
    ...props,
  });
}

export default function StocksTab({ model, onChange }) {
  const [selectedId, setSelectedId] = useState(null);
  const stocks = model.stocks || [];
  const selected = stocks.find(s => s.id === selectedId);

  function update(id, patch) {
    onChange({ ...model, stocks: stocks.map(s => s.id === id ? { ...s, ...patch } : s) });
  }

  function handleAdd() {
    const newStock = { id: uid(), name: 'New Stock', units: '', initialEquation: '0', nonNegative: false, description: '' };
    onChange({ ...model, stocks: [...stocks, newStock] });
    setSelectedId(newStock.id);
  }

  function handleDelete(id) {
    onChange({ ...model, stocks: stocks.filter(s => s.id !== id) });
    if (selectedId === id) setSelectedId(null);
  }

  const varNames = getVariableNames(model, 'stock-initial');

  return React.createElement(SplitPanel, {
    items: stocks.map(s => ({ id: s.id, label: s.name, sublabel: s.units || '(no units)' })),
    selectedId, onSelect: setSelectedId,
    onAdd: handleAdd, addLabel: '+ Add Stock',
    onDelete: handleDelete,
    emptyMessage: 'Select a stock to edit its properties.',
  },
    selected && React.createElement('div', null,
      Field({ label: 'Name' }, React.createElement(Input, { value: selected.name, onChange: v => update(selected.id, { name: v }) })),
      Field({ label: 'Units' },
        React.createElement('div', null,
          React.createElement(Input, { value: selected.units, onChange: v => update(selected.id, { units: v }) }),
          !selected.units && React.createElement('p', { style: { margin: '4px 0 0', fontSize: t.fontSize.xs, color: t.warning } }, 'Units are required for dimensional analysis.'),
        ),
      ),
      React.createElement(EquationEditor, {
        label: 'Initial Value',
        value: selected.initialEquation,
        onChange: v => update(selected.id, { initialEquation: v }),
        variableNames: varNames,
        placeholder: 'e.g. 100',
      }),
      Field({ label: '' },
        React.createElement('label', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm, cursor: 'pointer' } },
          React.createElement('input', { type: 'checkbox', checked: !!selected.nonNegative, onChange: e => update(selected.id, { nonNegative: e.target.checked }) }),
          React.createElement('span', { style: { fontSize: t.fontSize.sm } }, 'Non-negative (clamp at zero)'),
        ),
      ),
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
