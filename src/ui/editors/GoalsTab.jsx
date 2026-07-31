import React, { useState } from 'react';
import SplitPanel from './SplitPanel.jsx';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { NODE_LABELS } from '../../shared/nodeLabels.js';

let idCounter = 0;
function uid() { return `g_${Date.now()}_${idCounter++}`; }

// `value` strings are persisted in model.goals[].metric — do not rename them.
// Only the display `label` text uses the new terminology.
const METRIC_TYPES = [
  { value: 'stock final value', label: `${NODE_LABELS.stock.singular} — final value` },
  { value: 'stock mean', label: `${NODE_LABELS.stock.singular} — mean` },
  { value: 'stock peak', label: `${NODE_LABELS.stock.singular} — peak` },
  { value: 'flow mean', label: `${NODE_LABELS.flow.singular} — mean` },
  { value: 'auxiliary final', label: `${NODE_LABELS.auxiliary.singular} — final value` },
];

export default function GoalsTab({ model, onChange }) {
  const { C: d } = useTheme();
  const inStyle = { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, background: d.inputBg, color: d.text };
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

  function Field({ label }, children) {
    return React.createElement('label', { style: { display: 'block', marginBottom: t.space.md } },
      React.createElement('span', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, label),
      children,
    );
  }

  return React.createElement(SplitPanel, {
    items: goals.map(g => ({ id: g.id, label: g.label, sublabel: `${METRIC_TYPES.find(m => m.value === g.metric)?.label || g.metric} ${g.operator} ${g.target}` })),
    selectedId, onSelect: setSelectedId,
    onAdd: handleAdd, addLabel: '+ Add Goal',
    onDelete: handleDelete,
  },
    selected && React.createElement('div', null,
      Field({ label: 'Label' },
        React.createElement('input', {
          type: 'text', value: selected.label,
          onChange: e => update(selected.id, { label: e.target.value }),
          style: inStyle,
        }),
      ),
      Field({ label: 'Metric type' },
        React.createElement('select', {
          value: selected.metric || '', onChange: e => update(selected.id, { metric: e.target.value, variableId: null }),
          style: inStyle,
        },
          ...METRIC_TYPES.map(m => React.createElement('option', { key: m.value, value: m.value }, m.label)),
        ),
      ),
      Field({ label: 'Variable' },
        React.createElement('select', {
          value: selected.variableId || '',
          onChange: e => update(selected.id, { variableId: e.target.value || null }),
          style: inStyle,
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
            style: inStyle,
          },
            ...['<', '<=', '>', '>=', '='].map(op => React.createElement('option', { key: op, value: op }, op)),
          ),
        ),
        Field({ label: 'Target' },
          React.createElement('input', {
            type: 'number', step: 'any', value: selected.target ?? 0,
            onChange: e => update(selected.id, { target: Number(e.target.value) }),
            style: inStyle,
          }),
        ),
      ),
    ),
  );
}
