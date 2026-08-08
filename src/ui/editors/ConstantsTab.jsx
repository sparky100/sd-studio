import React, { useState } from 'react';
import SplitPanel from './SplitPanel.jsx';
import SubscriptSelector from './SubscriptSelector.jsx';
import SectorSelector from './SectorSelector.jsx';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { NODE_LABELS } from '../../shared/nodeLabels.js';

let idCounter = 0;
function uid() { return `c_${Date.now()}_${idCounter++}`; }

export default function ConstantsTab({ model, onChange }) {
  const { C: d } = useTheme();
  const inStyle = { width: '100%', boxSizing: 'border-box', padding: '7px 10px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, color: d.text, outline: 'none' };

  function Field({ label }, children) {
    return React.createElement('div', { style: { marginBottom: t.space.md } },
      React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, label),
      children,
    );
  }

  const [selectedId, setSelectedId] = useState(null);
  const constants = model.constants || [];
  const selected  = constants.find(c => c.id === selectedId);

  function update(id, patch) { onChange({ ...model, constants: constants.map(c => c.id === id ? { ...c, ...patch } : c) }); }
  function handleAdd() {
    const nc = { id: uid(), name: `New ${NODE_LABELS.constant.singular}`, units: '', value: 1, min: null, max: null, description: '' };
    onChange({ ...model, constants: [...constants, nc] }); setSelectedId(nc.id);
  }
  function handleDelete(id) { onChange({ ...model, constants: constants.filter(c => c.id !== id) }); if (selectedId === id) setSelectedId(null); }

  // Subscripted constants store `value` as { element: number } instead of a
  // plain number — convert sensibly when the user toggles the selector.
  function handleSubscriptChange(id, newRangeId) {
    const c = constants.find(x => x.id === id);
    if (!newRangeId) {
      const first = c.value && typeof c.value === 'object' ? Object.values(c.value)[0] : c.value;
      update(id, { subscript: null, value: typeof first === 'number' ? first : 0 });
    } else {
      const range = (model.subscriptRanges || []).find(r => r.id === newRangeId);
      const base = typeof c.value === 'number' ? c.value : 0;
      const value = Object.fromEntries((range?.elements || []).map(e => [e, base]));
      update(id, { subscript: newRangeId, value });
    }
  }

  return React.createElement(SplitPanel, {
    items: constants.map(c => ({ id: c.id, label: c.name, sublabel: c.subscript ? `[${((model.subscriptRanges || []).find(r => r.id === c.subscript)?.name) || '?'}]` : String(c.value) })),
    selectedId, onSelect: setSelectedId,
    onAdd: handleAdd, addLabel: `+ Add ${NODE_LABELS.constant.singular}`,
    onDelete: handleDelete,
  },
    selected && React.createElement('div', null,
      Field({ label: 'Name' }, React.createElement('input', { type: 'text', value: selected.name, onChange: e => update(selected.id, { name: e.target.value }), style: inStyle })),
      Field({ label: 'Units' },
        React.createElement('div', null,
          React.createElement('input', { type: 'text', value: selected.units || '', onChange: e => update(selected.id, { units: e.target.value }), style: inStyle }),
          !selected.units && React.createElement('p', { style: { margin: '4px 0 0', fontSize: t.fontSize.xs, color: d.warning } }, 'Units are optional but recommended — filling them in helps catch equation mistakes.'),
        ),
      ),
      React.createElement(SubscriptSelector, { model, value: selected.subscript, onChange: v => handleSubscriptChange(selected.id, v) }),
      !selected.subscript
        ? Field({ label: 'Value' }, React.createElement('input', { type: 'number', step: '0.01', value: selected.value ?? '', onChange: e => update(selected.id, { value: Number(e.target.value) }), style: inStyle }))
        : Field({ label: 'Value per element' },
          React.createElement('div', null,
            ...((model.subscriptRanges || []).find(r => r.id === selected.subscript)?.elements || []).map(e =>
              React.createElement('div', { key: e, style: { display: 'flex', alignItems: 'center', gap: t.space.sm, marginBottom: t.space.xs } },
                React.createElement('span', { style: { width: '100px', fontSize: t.fontSize.sm, color: d.textMuted, flexShrink: 0 } }, e),
                React.createElement('input', {
                  type: 'number', step: 'any', value: selected.value?.[e] ?? '',
                  onChange: ev => update(selected.id, { value: { ...(selected.value || {}), [e]: Number(ev.target.value) } }),
                  style: inStyle,
                }),
              ),
            ),
          ),
        ),
      !selected.subscript && React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: t.space.md, marginBottom: t.space.md } },
        Field({ label: 'Min (optional)' }, React.createElement('input', { type: 'number', step: 'any', value: selected.min ?? '', placeholder: 'None', onChange: e => update(selected.id, { min: e.target.value === '' ? null : Number(e.target.value) }), style: inStyle })),
        Field({ label: 'Max (optional)' }, React.createElement('input', { type: 'number', step: 'any', value: selected.max ?? '', placeholder: 'None', onChange: e => update(selected.id, { max: e.target.value === '' ? null : Number(e.target.value) }), style: inStyle })),
      ),
      !selected.subscript && selected.min !== null && selected.min > selected.value && React.createElement('p', { style: { color: d.danger, fontSize: t.fontSize.xs, marginBottom: t.space.sm } }, 'Min is greater than value.'),
      !selected.subscript && selected.max !== null && selected.max < selected.value && React.createElement('p', { style: { color: d.danger, fontSize: t.fontSize.xs, marginBottom: t.space.sm } }, 'Max is less than value.'),
      Field({ label: 'Description (optional)' },
        React.createElement('textarea', { value: selected.description || '', rows: 4, onChange: e => update(selected.id, { description: e.target.value }), style: { ...inStyle, resize: 'vertical' } }),
      ),
      React.createElement(SectorSelector, { model, value: selected.subModelId, onChange: v => update(selected.id, { subModelId: v }) }),
    ),
  );
}
