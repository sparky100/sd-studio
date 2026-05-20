import React, { useState } from 'react';
import SplitPanel from './SplitPanel.jsx';
import t from '../shared/tokens.js';

let idCounter = 0;
function uid() { return `g_${Date.now()}_${idCounter++}`; }

const METRIC_TYPES = [
  { value: 'stock final value', label: 'Stock — final value' },
  { value: 'stock mean', label: 'Stock — mean' },
  { value: 'stock peak', label: 'Stock — peak' },
  { value: 'flow mean', label: 'Flow — mean' },
  { value: 'auxiliary final', label: 'Auxiliary — final value' },
];

export default function GoalsTab({ model, onChange }) {
  const [selectedId, setSelectedId] = useState(null);
  const goals = model.goals || [];
  const selected = goals.find(g => g.id === selectedId);

  const stockVars = model.stocks || [];
  const flowVars = model.flows || [];
  const auxVars = model.auxiliaries || [];

  function getVarsForMetric(metricType) {
    if (!metricType) return [];
    if (metricType.startsWith('stock')) return stockVars;
    if (metricType.startsWith('flow')) return flowVars;
    if (metricType.startsWith('auxiliary')) return auxVars;
    return [];
  }

  function update(id, patch) {
    onChange({ ...model, goals: goals.map(g => g.id === id ? { ...g, ...patch } : g) });
  }

  function handleAdd() {
    const g = { id: uid(), label: 'New Goal', metric: 'stock final value', variableId: null, operator: '<', target: 0 };
    onChange({ ...model, goals: [...goals, g] });
    setSelectedId(g.id);
  }

  function handleDelete(id) {
    onChange({ ...model, goals: goals.filter(g => g.id !== id) });
    if (selectedId === id) setSelectedId(null);
  }

  function Field({ label, children }) {
    return React.createElement('label', { style: { display: 'block', marginBottom: t.space.md } },
      React.createElement('span', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs } }, label),
      children,
    );
  }

  const sel = (v, onChange) => React.createElement('select', {
    value: v || '', onChange: e => onChange(e.target.value),
    style: { width: '100%', padding: '7px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base },
  });

  return React.createElement(SplitPanel, {
    items: goals.map(g => ({ id: g.id, label: g.label, sublabel: `${g.metric} ${g.operator} ${g.target}` })),
    selectedId, onSelect: setSelectedId,
    onAdd: handleAdd, addLabel: '+ Add Goal',
    onDelete: handleDelete,
  },
    selected && React.createElement('div', null,
      Field({ label: 'Label' },
        React.createElement('input', {
          type: 'text', value: selected.label,
          onChange: e => update(selected.id, { label: e.target.value }),
          style: { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base },
        }),
      ),
      Field({ label: 'Metric type' },
        React.createElement('select', {
          value: selected.metric || '', onChange: e => update(selected.id, { metric: e.target.value, variableId: null }),
          style: { width: '100%', padding: '7px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base },
        },
          ...METRIC_TYPES.map(m => React.createElement('option', { key: m.value, value: m.value }, m.label)),
        ),
      ),
      Field({ label: 'Variable' },
        React.createElement('select', {
          value: selected.variableId || '',
          onChange: e => update(selected.id, { variableId: e.target.value || null }),
          style: { width: '100%', padding: '7px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base },
        },
          React.createElement('option', { value: '' }, 'Select variable…'),
          ...getVarsForMetric(selected.metric).map(v => React.createElement('option', { key: v.id, value: v.id }, v.name)),
        ),
      ),
      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: t.space.md, marginBottom: t.space.md } },
        Field({ label: 'Operator' },
          React.createElement('select', {
            value: selected.operator || '<',
            onChange: e => update(selected.id, { operator: e.target.value }),
            style: { width: '100%', padding: '7px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base },
          },
            ...['<', '<=', '>', '>=', '='].map(op => React.createElement('option', { key: op, value: op }, op)),
          ),
        ),
        Field({ label: 'Target' },
          React.createElement('input', {
            type: 'number', step: 'any', value: selected.target ?? 0,
            onChange: e => update(selected.id, { target: Number(e.target.value) }),
            style: { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: `1px solid ${t.surface.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base },
          }),
        ),
      ),
    ),
  );
}
