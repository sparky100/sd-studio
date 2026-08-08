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
function uid() { return `f_${Date.now()}_${idCounter++}`; }

export default function FlowsTab({ model, onChange }) {
  const { C: d } = useTheme();
  const inStyle = { width: '100%', boxSizing: 'border-box', padding: '7px 10px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, color: d.text, outline: 'none' };

  function Field({ label }, children) {
    return React.createElement('div', { style: { marginBottom: t.space.md } },
      React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, label),
      children,
    );
  }

  const [selectedId, setSelectedId] = useState(null);
  const flows  = model.flows  || [];
  const stocks = model.stocks || [];
  const selected = flows.find(f => f.id === selectedId);

  function update(id, patch) {
    let newModel = { ...model, flows: flows.map(f => f.id === id ? { ...f, ...patch } : f) };
    if (patch.equation !== undefined) {
      newModel = { ...newModel, causalLinks: syncCausalLinksForEquation(newModel, id, patch.equation) };
    }
    onChange(newModel);
  }
  function handleAdd() {
    const nf = { id: uid(), name: `New ${NODE_LABELS.flow.singular}`, units: '', equation: '0', sourceStockId: null, destStockId: null, biflow: false, description: '' };
    onChange({ ...model, flows: [...flows, nf] }); setSelectedId(nf.id);
  }
  function handleDelete(id) { onChange({ ...model, flows: flows.filter(f => f.id !== id) }); if (selectedId === id) setSelectedId(null); }

  const selectStyle = { ...inStyle };

  return React.createElement(SplitPanel, {
    items: flows.map(f => ({ id: f.id, label: f.name, sublabel: f.units || '(no units)' })),
    selectedId, onSelect: setSelectedId,
    onAdd: handleAdd, addLabel: `+ Add ${NODE_LABELS.flow.singular}`,
    onDelete: handleDelete,
  },
    selected && React.createElement('div', null,
      Field({ label: 'Name' }, React.createElement('input', { type: 'text', value: selected.name, onChange: e => update(selected.id, { name: e.target.value }), style: inStyle })),
      Field({ label: 'Units' },
        React.createElement('div', null,
          React.createElement('input', { type: 'text', value: selected.units || '', onChange: e => update(selected.id, { units: e.target.value }), style: inStyle }),
          !selected.units && React.createElement('p', { style: { margin: '4px 0 0', fontSize: t.fontSize.xs, color: d.warning } }, 'Units are optional but recommended — filling them in helps catch equation mistakes.'),
          React.createElement('p', { style: { margin: '4px 0 0', fontSize: t.fontSize.xs, color: d.textMuted } }, `e.g. "people/year" — ${NODE_LABELS.stock.singular.toLowerCase()} units per time unit`),
        ),
      ),
      React.createElement(EquationEditor, {
        label: 'Equation', value: selected.equation,
        onChange: v => update(selected.id, { equation: v }),
        variableNames: getVariableNames(model, 'flow'),
        model,
        placeholder: 'e.g. 0.1 * Population',
      }),
      Field({ label: `Source ${NODE_LABELS.stock.singular}` },
        React.createElement('select', { value: selected.sourceStockId || '', onChange: e => update(selected.id, { sourceStockId: e.target.value || null }), style: selectStyle },
          React.createElement('option', { value: '' }, 'Cloud ☁ (comes from outside the model)'),
          ...stocks.map(s => React.createElement('option', { key: s.id, value: s.id }, s.name)),
        ),
      ),
      Field({ label: `Destination ${NODE_LABELS.stock.singular}` },
        React.createElement('select', { value: selected.destStockId || '', onChange: e => update(selected.id, { destStockId: e.target.value || null }), style: selectStyle },
          React.createElement('option', { value: '' }, 'Cloud ☁ (leaves the model)'),
          ...stocks.map(s => React.createElement('option', { key: s.id, value: s.id }, s.name)),
        ),
      ),
      Field({ label: '' },
        React.createElement('label', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm, cursor: 'pointer', color: d.text, fontSize: t.fontSize.sm } },
          React.createElement('input', { type: 'checkbox', checked: !!selected.biflow, onChange: e => update(selected.id, { biflow: e.target.checked }) }),
          'Allow negative values (flow can reverse)',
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
