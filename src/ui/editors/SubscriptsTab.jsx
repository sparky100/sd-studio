import React, { useState } from 'react';
import SplitPanel from './SplitPanel.jsx';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { NODE_LABELS } from '../../shared/nodeLabels.js';

let idCounter = 0;
function uid() { return `sub_${Date.now()}_${idCounter++}`; }

// A subscript range is { id, name, elements: string[] }. Amounts/Rates/
// Calculations/Constants reference it by id via their own `subscript` field.
// See docs/decisions/ADR-004-subscripts.md.
export default function SubscriptsTab({ model, onChange }) {
  const { C: d } = useTheme();
  const inStyle = { width: '100%', boxSizing: 'border-box', padding: '7px 10px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, color: d.text, outline: 'none' };

  function Field({ label, note }, children) {
    return React.createElement('div', { style: { marginBottom: t.space.md } },
      React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, label),
      children,
      note && React.createElement('p', { style: { margin: '4px 0 0', fontSize: t.fontSize.xs, color: d.textMuted } }, note),
    );
  }

  const [selectedId, setSelectedId] = useState(null);
  const ranges = model.subscriptRanges || [];
  const selected = ranges.find(r => r.id === selectedId);
  const [elementsText, setElementsText] = useState('');

  React.useEffect(() => {
    setElementsText(selected ? selected.elements.join(', ') : '');
  }, [selectedId]);

  function update(id, patch) {
    onChange({ ...model, subscriptRanges: ranges.map(r => r.id === id ? { ...r, ...patch } : r) });
  }
  function handleAdd() {
    const nr = { id: uid(), name: 'New Range', elements: ['Element1', 'Element2'] };
    onChange({ ...model, subscriptRanges: [...ranges, nr] });
    setSelectedId(nr.id);
  }
  function handleDelete(id) {
    onChange({ ...model, subscriptRanges: ranges.filter(r => r.id !== id) });
    if (selectedId === id) setSelectedId(null);
  }
  function commitElements(text) {
    const elements = text.split(',').map(s => s.trim()).filter(Boolean);
    update(selected.id, { elements });
  }

  const usedBy = selected
    ? [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])]
      .filter(v => v.subscript === selected.id)
    : [];

  return React.createElement(SplitPanel, {
    items: ranges.map(r => ({ id: r.id, label: r.name, sublabel: `${r.elements.length} element(s)` })),
    selectedId, onSelect: setSelectedId,
    onAdd: handleAdd, addLabel: `+ Add ${NODE_LABELS.subscript.singular}`,
    onDelete: handleDelete,
    emptyMessage: `Select ${NODE_LABELS.subscript.article} ${NODE_LABELS.subscript.singular.toLowerCase()}, or add one to give a variable several versions at once (e.g. an amount "by region").`,
  },
    selected && React.createElement('div', null,
      Field({ label: 'Name' }, React.createElement('input', { type: 'text', value: selected.name, onChange: e => update(selected.id, { name: e.target.value }), style: inStyle })),
      Field({
        label: 'Elements (comma-separated)',
        note: 'e.g. "East, West, North, South". Every variable using this range gets one value per element.',
      },
        React.createElement('input', {
          type: 'text', value: elementsText,
          onChange: e => setElementsText(e.target.value),
          onBlur: e => commitElements(e.target.value),
          style: inStyle,
        }),
      ),
      selected.elements.length === 0 && React.createElement('p', { style: { color: d.warning, fontSize: t.fontSize.xs } }, 'A subscript range needs at least one element.'),
      usedBy.length > 0 && React.createElement('div', { style: { marginTop: t.space.lg } },
        React.createElement('div', { style: { fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, color: d.textMuted, marginBottom: t.space.xs } }, `Used by ${usedBy.length} variable(s)`),
        React.createElement('ul', { style: { margin: 0, paddingLeft: '18px', fontSize: t.fontSize.sm, color: d.text } },
          ...usedBy.map(v => React.createElement('li', { key: v.id }, v.name)),
        ),
      ),
    ),
  );
}
