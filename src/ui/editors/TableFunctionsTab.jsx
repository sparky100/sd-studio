import React, { useState, useRef } from 'react';
import SplitPanel from './SplitPanel.jsx';
import TableCurveEditor from './TableCurveEditor.jsx';
import SectorSelector from './SectorSelector.jsx';
import { parseCsv } from '../shared/csvParse.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { IconFile } from '../shared/Icon.jsx';

let idCounter = 0;
function uid() { return `tf_${Date.now()}_${idCounter++}`; }

export default function TableFunctionsTab({ model, onChange, initialSelectedId }) {
  const { C: d } = useTheme();
  const inStyle = { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, background: d.inputBg, color: d.text };
  const [selectedId, setSelectedId] = useState(initialSelectedId || null);
  const [view, setView] = useState('table'); // 'table' | 'curve'
  const [csvMsg, setCsvMsg] = useState(null);
  const csvRef = useRef(null);
  const tableFunctions = model.tableFunctions || [];
  const allVars = [...(model.stocks||[]), ...(model.flows||[]), ...(model.auxiliaries||[]), ...(model.constants||[])];
  const selected = tableFunctions.find(tf => tf.id === selectedId);

  function update(id, patch) {
    onChange({ ...model, tableFunctions: tableFunctions.map(tf => tf.id === id ? { ...tf, ...patch } : tf) });
  }

  function handleAdd() {
    const tf = { id: uid(), name: 'New Table Function', inputVariableId: null, outputUnits: '', xyData: [{ x: 0, y: 0 }, { x: 1, y: 1 }], interpolation: 'linear', description: '' };
    onChange({ ...model, tableFunctions: [...tableFunctions, tf] });
    setSelectedId(tf.id);
  }

  function handleDelete(id) {
    onChange({ ...model, tableFunctions: tableFunctions.filter(tf => tf.id !== id) });
    if (selectedId === id) setSelectedId(null);
  }

  function updateRow(idx, field, value) {
    const newData = (selected.xyData || []).map((row, i) => i === idx ? { ...row, [field]: Number(value) } : row);
    update(selected.id, { xyData: newData });
  }

  function addRow() {
    const data = selected.xyData || [];
    const lastX = data.length > 0 ? data[data.length - 1].x + 1 : 0;
    update(selected.id, { xyData: [...data, { x: lastX, y: 0 }] });
  }

  function deleteRow(idx) {
    const data = (selected.xyData || []).filter((_, i) => i !== idx);
    update(selected.id, { xyData: data });
  }

  function isXMonotone(xyData) {
    for (let i = 1; i < (xyData || []).length; i++) {
      if (xyData[i].x <= xyData[i - 1].x) return false;
    }
    return true;
  }

  return React.createElement(SplitPanel, {
    items: tableFunctions.map(tf => ({ id: tf.id, label: tf.name, sublabel: tf.interpolation })),
    selectedId, onSelect: setSelectedId,
    onAdd: handleAdd, addLabel: '+ Add Table Function',
    onDelete: handleDelete,
  },
    selected && React.createElement('div', null,
      React.createElement('label', { style: { display: 'block', marginBottom: t.space.md } },
        React.createElement('span', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, 'Name'),
        React.createElement('input', {
          type: 'text', value: selected.name,
          onChange: e => update(selected.id, { name: e.target.value }),
          style: inStyle,
        }),
      ),
      React.createElement('label', { style: { display: 'block', marginBottom: t.space.md } },
        React.createElement('span', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, 'Input variable'),
        React.createElement('select', {
          value: selected.inputVariableId || '',
          onChange: e => update(selected.id, { inputVariableId: e.target.value || null }),
          style: inStyle,
        },
          React.createElement('option', { value: '' }, 'Select…'),
          ...allVars.map(v => React.createElement('option', { key: v.id, value: v.id }, v.name)),
        ),
      ),
      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: t.space.md, marginBottom: t.space.md } },
        React.createElement('label', null,
          React.createElement('span', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, 'Output units'),
          React.createElement('input', {
            type: 'text', value: selected.outputUnits || '',
            onChange: e => update(selected.id, { outputUnits: e.target.value }),
            style: inStyle,
          }),
        ),
        React.createElement('label', null,
          React.createElement('span', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, 'Interpolation'),
          React.createElement('select', {
            value: selected.interpolation || 'linear',
            onChange: e => update(selected.id, { interpolation: e.target.value }),
            style: inStyle,
          },
            React.createElement('option', { value: 'linear' }, 'Linear'),
            React.createElement('option', { value: 'discrete' }, 'Discrete (step)'),
          ),
        ),
      ),
      !isXMonotone(selected.xyData) && React.createElement('p', { style: { color: d.danger, fontSize: t.fontSize.xs, marginBottom: t.space.sm } }, 'X values must be strictly increasing.'),

      React.createElement(SectorSelector, { model, value: selected.subModelId, onChange: v => update(selected.id, { subModelId: v }) }),

      React.createElement('label', { style: { display: 'block', marginBottom: t.space.md } },
        React.createElement('span', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, 'Description'),
        React.createElement('textarea', {
          value: selected.description || '',
          rows: 3,
          onChange: e => update(selected.id, { description: e.target.value }),
          style: { ...inStyle, resize: 'vertical' },
        }),
      ),

      React.createElement('div', { style: { display: 'flex', gap: '2px', marginBottom: t.space.sm } },
        ...['table', 'curve'].map(v => React.createElement('button', {
          key: v, onClick: () => setView(v),
          style: {
            padding: '7px 12px', minHeight: '32px', border: `1px solid ${d.border}`, borderRadius: t.radius.md,
            background: view === v ? d.accent : 'none', color: view === v ? d.accentText : d.textMuted,
            cursor: 'pointer', fontSize: t.fontSize.xs, textTransform: 'capitalize',
          },
        }, v)),
      ),

      view === 'curve' && React.createElement(TableCurveEditor, {
        xyData: selected.xyData || [], interpolation: selected.interpolation,
        onChange: xyData => update(selected.id, { xyData }),
      }),

      view === 'table' && React.createElement('table', { style: { width: '100%', borderCollapse: 'collapse', marginBottom: t.space.sm } },
        React.createElement('thead', null,
          React.createElement('tr', null,
            React.createElement('th', { style: { fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, textAlign: 'left', padding: '4px', borderBottom: `1px solid ${d.border}`, color: d.text } }, 'X'),
            React.createElement('th', { style: { fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, textAlign: 'left', padding: '4px', borderBottom: `1px solid ${d.border}`, color: d.text } }, 'Y'),
            React.createElement('th', null),
          ),
        ),
        React.createElement('tbody', null,
          ...(selected.xyData || []).map((row, i) =>
            React.createElement('tr', { key: i },
              React.createElement('td', { style: { padding: '4px' } },
                React.createElement('input', { type: 'number', step: 'any', value: row.x, onChange: e => updateRow(i, 'x', e.target.value), style: { width: '100%', boxSizing: 'border-box', padding: '4px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text } }),
              ),
              React.createElement('td', { style: { padding: '4px' } },
                React.createElement('input', { type: 'number', step: 'any', value: row.y, onChange: e => updateRow(i, 'y', e.target.value), style: { width: '100%', boxSizing: 'border-box', padding: '4px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text } }),
              ),
              React.createElement('td', { style: { padding: '4px' } },
                React.createElement('button', {
                  onClick: () => deleteRow(i),
                  disabled: (selected.xyData || []).length <= 2,
                  'aria-label': 'Delete row',
                  style: { background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '14px' },
                }, '×'),
              ),
            ),
          ),
        ),
      ),
      view === 'table' && React.createElement('div', { style: { display: 'flex', gap: t.space.sm, alignItems: 'center', marginBottom: t.space.sm } },
        React.createElement('button', {
          onClick: addRow,
          style: { fontSize: t.fontSize.sm, color: d.accent, background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: '4px 10px', cursor: 'pointer' },
        }, '+ Add row'),
        React.createElement('button', {
          onClick: () => csvRef.current?.click(),
          style: { display: 'flex', alignItems: 'center', gap: 5, fontSize: t.fontSize.sm, color: d.accent, background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: '4px 10px', cursor: 'pointer' },
        }, React.createElement(IconFile, { size: 13 }), 'Import CSV'),
        React.createElement('input', {
          ref: csvRef, type: 'file', accept: '.csv',
          style: { display: 'none' },
          onChange: e => {
            const file = e.target.files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = ev => {
              const text = ev.target?.result;
              if (typeof text !== 'string') { setCsvMsg({ ok: false, text: 'Failed to read file.' }); return; }
              const data = parseCsv(text);
              if (data.length < 2) { setCsvMsg({ ok: false, text: 'CSV must have at least 2 data points (X,Y).' }); return; }
              update(selected.id, { xyData: data });
              setCsvMsg({ ok: true, text: `Imported ${data.length} data points.` });
            };
            reader.readAsText(file);
            e.target.value = '';
          },
        }),
        csvMsg && React.createElement('span', { style: { fontSize: t.fontSize.xs, color: csvMsg.ok ? d.success : d.danger } }, csvMsg.text),
      ),
    ),
  );
}
