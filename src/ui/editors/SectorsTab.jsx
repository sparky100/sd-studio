import React, { useState } from 'react';
import SplitPanel from './SplitPanel.jsx';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

let idCounter = 0;
function uid() { return `sec_${Date.now()}_${idCounter++}`; }

const SWATCHES = ['#3498DB', '#1ABC9C', '#E74C3C', '#F39C12', '#9B59B6', '#2ECC71', '#E67E22', '#EC407A'];

// A sector groups related variables for canvas filtering/highlighting only —
// zero simulation impact. See docs/decisions/ADR-007-sectors.md.
export default function SectorsTab({ model, onChange }) {
  const { C: d } = useTheme();
  const inStyle = { width: '100%', boxSizing: 'border-box', padding: '7px 10px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, color: d.text, outline: 'none' };

  function Field({ label, children }) {
    return React.createElement('div', { style: { marginBottom: t.space.md } },
      React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, label),
      children,
    );
  }

  const [selectedId, setSelectedId] = useState(null);
  const sectors = model.sectors || [];
  const selected = sectors.find(s => s.id === selectedId);

  function update(id, patch) {
    onChange({ ...model, sectors: sectors.map(s => s.id === id ? { ...s, ...patch } : s) });
  }
  function handleAdd() {
    const used = new Set(sectors.map(s => s.color));
    const color = SWATCHES.find(c => !used.has(c)) || SWATCHES[sectors.length % SWATCHES.length];
    const ns = { id: uid(), name: 'New Sector', color };
    onChange({ ...model, sectors: [...sectors, ns] });
    setSelectedId(ns.id);
  }
  function handleDelete(id) {
    onChange({ ...model, sectors: sectors.filter(s => s.id !== id) });
    if (selectedId === id) setSelectedId(null);
  }

  const memberCount = selected
    ? [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])]
      .filter(v => v.sectorId === selected.id).length
    : 0;

  return React.createElement(SplitPanel, {
    items: sectors.map(s => ({ id: s.id, label: s.name, sublabel: s.color })),
    selectedId, onSelect: setSelectedId,
    onAdd: handleAdd, addLabel: '+ Add Sector',
    onDelete: handleDelete,
    emptyMessage: 'Select a sector, or add one to group related variables (e.g. "Production", "HR") for canvas filtering.',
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
      React.createElement('p', { style: { fontSize: t.fontSize.sm, color: d.textMuted } }, `${memberCount} variable(s) in this sector — assign them from each variable's editor tab.`),
    ),
  );
}
