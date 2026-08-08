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
function uid() { return `s_${Date.now()}_${idCounter++}`; }

export default function StocksTab({ model, onChange }) {
  const { C: d } = useTheme();
  const inStyle = { width: '100%', boxSizing: 'border-box', padding: '7px 10px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, color: d.text, outline: 'none' };

  function Field({ label }, children) {
    return React.createElement('div', { style: { marginBottom: t.space.md } },
      React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, label),
      children,
    );
  }

  const [selectedId, setSelectedId] = useState(null);
  const stocks = model.stocks || [];
  const selected = stocks.find(s => s.id === selectedId);

  function update(id, patch) {
    let newModel = { ...model, stocks: stocks.map(s => s.id === id ? { ...s, ...patch } : s) };
    if (patch.initialEquation !== undefined) {
      newModel = { ...newModel, causalLinks: syncCausalLinksForEquation(newModel, id, patch.initialEquation) };
    }
    onChange(newModel);
  }
  function handleAdd() {
    const ns = { id: uid(), name: `New ${NODE_LABELS.stock.singular}`, units: '', initialEquation: '0', nonNegative: false, description: '' };
    onChange({ ...model, stocks: [...stocks, ns] });
    setSelectedId(ns.id);
  }
  function handleDelete(id) {
    onChange({ ...model, stocks: stocks.filter(s => s.id !== id) });
    if (selectedId === id) setSelectedId(null);
  }

  return React.createElement(SplitPanel, {
    items: stocks.map(s => ({ id: s.id, label: s.name, sublabel: s.units || '(no units)' })),
    selectedId, onSelect: setSelectedId,
    onAdd: handleAdd, addLabel: `+ Add ${NODE_LABELS.stock.singular}`,
    onDelete: handleDelete,
    emptyMessage: `Select ${NODE_LABELS.stock.article} ${NODE_LABELS.stock.singular.toLowerCase()} to edit its properties.`,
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
        label: 'Initial Value', value: selected.initialEquation,
        onChange: v => update(selected.id, { initialEquation: v }),
        variableNames: getVariableNames(model, 'stock-initial'),
        model,
        placeholder: 'e.g. 100',
      }),
      Field({ label: '' },
        React.createElement('label', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm, cursor: 'pointer', color: d.text, fontSize: t.fontSize.sm } },
          React.createElement('input', { type: 'checkbox', checked: !!selected.nonNegative, onChange: e => update(selected.id, { nonNegative: e.target.checked }) }),
          'Non-negative (clamp at zero)',
        ),
      ),
      Field({ label: 'Description (optional)' },
        React.createElement('textarea', { value: selected.description || '', rows: 4, onChange: e => update(selected.id, { description: e.target.value }), style: { ...inStyle, resize: 'vertical' } }),
      ),
      React.createElement(SubscriptSelector, { model, value: selected.subscript, onChange: v => update(selected.id, { subscript: v }) }),
      React.createElement(SectorSelector, { model, value: selected.subModelId, onChange: v => update(selected.id, { subModelId: v }) }),
    ),
  );
}
