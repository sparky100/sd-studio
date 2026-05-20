import React from 'react';
import EquationEditor from '../shared/EquationEditor.jsx';
import { getVariableNames } from '../editors/variableNames.js';
import t from '../shared/tokens.js';

function Field({ label, children }) {
  return React.createElement('div', { style: { marginBottom: t.space.md } },
    React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, marginBottom: t.space.xs, color: '#555' } }, label),
    children,
  );
}

function TextIn({ value, onChange }) {
  return React.createElement('input', {
    type: 'text', value: value || '',
    onChange: e => onChange(e.target.value),
    style: { width: '100%', boxSizing: 'border-box', padding: '6px 8px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.sm, fontSize: t.fontSize.sm },
  });
}

export default function InspectorPanel({ selectedId, selectedType, model, onChange }) {
  if (!selectedId || !selectedType) {
    return React.createElement('div', { style: { padding: t.space.lg, color: '#999', fontSize: t.fontSize.sm } },
      'Click a node to edit its properties.');
  }

  const allVars = {
    stock: (model.stocks || []),
    flow: (model.flows || []),
    auxiliary: (model.auxiliaries || []),
    constant: (model.constants || []),
    tableFunction: (model.tableFunctions || []),
  };

  const item = (allVars[selectedType] || []).find(v => v.id === selectedId);
  if (!item) return null;

  function updateItem(patch) {
    const listKey = {
      stock: 'stocks', flow: 'flows', auxiliary: 'auxiliaries',
      constant: 'constants', tableFunction: 'tableFunctions',
    }[selectedType];
    if (!listKey) return;
    onChange({ ...model, [listKey]: model[listKey].map(v => v.id === selectedId ? { ...v, ...patch } : v) });
  }

  const inStyle = { width: '100%', boxSizing: 'border-box', padding: '6px 8px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.sm, fontSize: t.fontSize.sm };

  return React.createElement('div', { style: { padding: t.space.md, fontSize: t.fontSize.sm } },
    React.createElement('div', { style: { fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.base, marginBottom: t.space.md, color: t.navy, textTransform: 'capitalize' } }, selectedType),

    Field({ label: 'Name' }, React.createElement(TextIn, { value: item.name, onChange: v => updateItem({ name: v }) })),

    (selectedType === 'stock' || selectedType === 'flow' || selectedType === 'auxiliary') &&
      Field({ label: 'Units' }, React.createElement(TextIn, { value: item.units, onChange: v => updateItem({ units: v }) })),

    selectedType === 'stock' && React.createElement(EquationEditor, {
      label: 'Initial Value', value: item.initialEquation,
      onChange: v => updateItem({ initialEquation: v }),
      variableNames: getVariableNames(model, 'stock-initial'),
      placeholder: 'e.g. 100',
    }),

    (selectedType === 'flow' || selectedType === 'auxiliary') && React.createElement(EquationEditor, {
      label: 'Equation', value: item.equation,
      onChange: v => updateItem({ equation: v }),
      variableNames: getVariableNames(model, selectedType === 'flow' ? 'flow' : 'auxiliary', selectedType === 'auxiliary' ? selectedId : null),
    }),

    selectedType === 'stock' && Field({ label: '' },
      React.createElement('label', { style: { display: 'flex', alignItems: 'center', gap: t.space.xs, cursor: 'pointer' } },
        React.createElement('input', { type: 'checkbox', checked: !!item.nonNegative, onChange: e => updateItem({ nonNegative: e.target.checked }) }),
        React.createElement('span', null, 'Non-negative'),
      ),
    ),

    selectedType === 'flow' && React.createElement('div', null,
      Field({ label: 'Source stock' },
        React.createElement('select', {
          value: item.sourceStockId || '',
          onChange: e => updateItem({ sourceStockId: e.target.value || null }),
          style: inStyle,
        },
          React.createElement('option', { value: '' }, 'Cloud ☁'),
          ...(model.stocks || []).map(s => React.createElement('option', { key: s.id, value: s.id }, s.name)),
        ),
      ),
      Field({ label: 'Dest stock' },
        React.createElement('select', {
          value: item.destStockId || '',
          onChange: e => updateItem({ destStockId: e.target.value || null }),
          style: inStyle,
        },
          React.createElement('option', { value: '' }, 'Cloud ☁'),
          ...(model.stocks || []).map(s => React.createElement('option', { key: s.id, value: s.id }, s.name)),
        ),
      ),
    ),

    selectedType === 'constant' && React.createElement('div', null,
      Field({ label: 'Units' }, React.createElement(TextIn, { value: item.units, onChange: v => updateItem({ units: v }) })),
      Field({ label: 'Value' },
        React.createElement('input', {
          type: 'number', step: 'any', value: item.value ?? '',
          onChange: e => updateItem({ value: Number(e.target.value) }),
          style: inStyle,
        }),
      ),
    ),
  );
}
