import React, { useState } from 'react';
import SplitPanel from './SplitPanel.jsx';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

let idCounter = 0;
function uid() { return `sm_${Date.now()}_${idCounter++}`; }

const SWATCHES = ['#3498DB', '#1ABC9C', '#E74C3C', '#F39C12', '#9B59B6', '#2ECC71', '#E67E22', '#EC407A'];

// NOTE: not currently wired into any parent editor — FormsEditor.jsx's own
// 'sectors' tab (backed by the same model.subModels/subModelId fields, see
// variableFieldUpdate.js's LIST_KEY) is the live sub-model management UI.
// Kept in sync with the schema regardless, so it's ready to reuse rather
// than a stale trap for a future session.
//
// A sub-model groups related variables into a named, colored, collapsible
// container on the Draw canvas — organizational only, zero simulation
// impact. See docs/decisions/ADR-024-sub-models.md (upgrades
// ADR-007-sectors.md's original color-tag-only concept).
export default function SectorsTab({ model, onChange }) {
  const { C: d } = useTheme();
  const inStyle = { width: '100%', boxSizing: 'border-box', padding: '7px 10px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, color: d.text, outline: 'none' };

  function Field({ label }, children) {
    return React.createElement('div', { style: { marginBottom: t.space.md } },
      React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, label),
      children,
    );
  }

  const [selectedId, setSelectedId] = useState(null);
  const subModels = model.subModels || [];
  const selected = subModels.find(s => s.id === selectedId);

  function update(id, patch) {
    onChange({ ...model, subModels: subModels.map(s => s.id === id ? { ...s, ...patch } : s) });
  }
  function handleAdd() {
    const used = new Set(subModels.map(s => s.color));
    const color = SWATCHES.find(c => !used.has(c)) || SWATCHES[subModels.length % SWATCHES.length];
    const ns = { id: uid(), name: 'New Sub-model', color, headlineVariableId: null };
    onChange({ ...model, subModels: [...subModels, ns] });
    setSelectedId(ns.id);
  }
  function handleDelete(id) {
    // Ungroups members rather than cascading their deletion — see
    // resolveNodesDelete's subModel branch (VisualDesigner.jsx) for the
    // same rule applied to canvas-driven deletes.
    const clearSubModelId = list => (list || []).map(v => v.subModelId === id ? { ...v, subModelId: null } : v);
    onChange({
      ...model,
      stocks: clearSubModelId(model.stocks), flows: clearSubModelId(model.flows),
      auxiliaries: clearSubModelId(model.auxiliaries), constants: clearSubModelId(model.constants), tableFunctions: clearSubModelId(model.tableFunctions),
      subModels: subModels.filter(s => s.id !== id),
      graph: { ...(model.graph || {}), subModelLayout: Object.fromEntries(Object.entries(model.graph?.subModelLayout || {}).filter(([k]) => k !== id)) },
    });
    if (selectedId === id) setSelectedId(null);
  }

  const members = selected
    ? [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || []), ...(model.tableFunctions || [])]
      .filter(v => v.subModelId === selected.id)
    : [];

  return React.createElement(SplitPanel, {
    items: subModels.map(s => ({ id: s.id, label: s.name, sublabel: s.color })),
    selectedId, onSelect: setSelectedId,
    onAdd: handleAdd, addLabel: '+ Add Sub-model',
    onDelete: handleDelete,
    emptyMessage: 'Select a sub-model, or add one to group related variables (e.g. "Production", "HR") into a collapsible container on the Draw canvas.',
  },
    selected && React.createElement('div', null,
      Field({ label: 'Name' }, React.createElement('input', { type: 'text', value: selected.name, onChange: e => update(selected.id, { name: e.target.value }), style: inStyle })),
      Field({ label: 'Color' },
        React.createElement('div', { style: { display: 'flex', gap: t.space.xs, flexWrap: 'wrap' } },
          ...SWATCHES.map(c => React.createElement('button', {
            key: c, onClick: () => update(selected.id, { color: c }),
            title: c,
            style: {
              width: '28px', height: '28px', borderRadius: t.radius.full, background: c, cursor: 'pointer',
              border: selected.color === c ? `2px solid ${d.text}` : '2px solid transparent',
            },
          })),
        ),
      ),
      Field({ label: 'Headline variable (shown when collapsed in Run view)' },
        React.createElement('select', {
          value: selected.headlineVariableId || '',
          onChange: e => update(selected.id, { headlineVariableId: e.target.value || null }),
          style: inStyle, disabled: members.length === 0,
        },
          React.createElement('option', { value: '' }, members.length === 0 ? '(no members yet)' : '(none)'),
          ...members.map(v => React.createElement('option', { key: v.id, value: v.id }, v.name)),
        ),
      ),
      React.createElement('p', { style: { fontSize: t.fontSize.sm, color: d.textMuted } }, `${members.length} variable(s) in this sub-model — assign them from each variable's editor tab.`),
    ),
  );
}
