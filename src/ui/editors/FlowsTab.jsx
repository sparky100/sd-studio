import React, { useState } from 'react';
import SplitPanel from './SplitPanel.jsx';
import EquationEditor from '../shared/EquationEditor.jsx';
import { getVariableNames } from './variableNames.js';
import t from '../shared/tokens.js';

let idCounter = 0;
function uid() { return `f_${Date.now()}_${idCounter++}`; }

function Field({ label, children }) {
  return React.createElement('label', { style: { display: 'block', marginBottom: t.space.md } },
    React.createElement('span', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs } }, label),
    children,
  );
}

function StockSelect({ value, onChange, stocks, placeholder }) {
  return React.createElement('select', {
    value: value ?? '', onChange: e => onChange(e.target.value || null),
    style: { width: '100%', padding: '7px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base },
  },
    React.createElement('option', { value: '' }, placeholder),
    ...stocks.map(s => React.createElement('option', { key: s.id, value: s.id }, s.name)),
  );
}

export default function FlowsTab({ model, onChange }) {
  const [selectedId, setSelectedId] = useState(null);
  const flows = model.flows || [];
  const stocks = model.stocks || [];
  const selected = flows.find(f => f.id === selectedId);

  function update(id, patch) {
    onChange({ ...model, flows: flows.map(f => f.id === id ? { ...f, ...patch } : f) });
  }

  function handleAdd() {
    const f = { id: uid(), name: 'New Flow', units: '', equation: '0', sourceStockId: null, destStockId: null, biflow: false, description: '' };
    onChange({ ...model, flows: [...flows, f] });
    setSelectedId(f.id);
  }

  function handleDelete(id) {
    onChange({ ...model, flows: flows.filter(f => f.id !== id) });
    if (selectedId === id) setSelectedId(null);
  }

  const varNames = getVariableNames(model, 'flow');

  return React.createElement(SplitPanel, {
    items: flows.map(f => ({ id: f.id, label: f.name, sublabel: f.units || '(no units)' })),
    selectedId, onSelect: setSelectedId,
    onAdd: handleAdd, addLabel: '+ Add Flow',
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
          React.createElement('p', { style: { margin: '4px 0 0', fontSize: t.fontSize.xs, color: '#888' } }, 'Flow units should be [stock units] per [time unit], e.g. "people/year"'),
        ),
      ),
      React.createElement(EquationEditor, {
        label: 'Equation', value: selected.equation,
        onChange: v => update(selected.id, { equation: v }),
        variableNames: varNames, placeholder: 'e.g. 0.1 * Population',
      }),
      Field({ label: 'Source stock' },
        React.createElement(StockSelect, {
          value: selected.sourceStockId, stocks,
          onChange: v => update(selected.id, { sourceStockId: v }),
          placeholder: 'Cloud ☁ (exogenous inflow)',
        }),
      ),
      Field({ label: 'Destination stock' },
        React.createElement(StockSelect, {
          value: selected.destStockId, stocks,
          onChange: v => update(selected.id, { destStockId: v }),
          placeholder: 'Cloud ☁ (exogenous outflow)',
        }),
      ),
      Field({ label: '' },
        React.createElement('label', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm, cursor: 'pointer' } },
          React.createElement('input', { type: 'checkbox', checked: !!selected.biflow, onChange: e => update(selected.id, { biflow: e.target.checked }) }),
          React.createElement('span', { style: { fontSize: t.fontSize.sm } }, 'Allow negative values (flow can reverse)'),
        ),
      ),
      Field({ label: 'Description (optional)' },
        React.createElement('textarea', {
          value: selected.description || '', rows: 2,
          onChange: e => update(selected.id, { description: e.target.value }),
          style: { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.sm, resize: 'vertical' },
        }),
      ),
    ),
  );
}
