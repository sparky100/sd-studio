import React, { useState, useEffect, useRef, useMemo } from 'react';
import SplitPanel from './SplitPanel.jsx';
import EquationEditor from '../shared/EquationEditor.jsx';
import TableCurveEditor from './TableCurveEditor.jsx';
import SubscriptsTab from './SubscriptsTab.jsx';
import SectorsTab from './SectorsTab.jsx';
import { getVariableNames } from './variableNames.js';
import { syncCausalLinksForEquation } from '../shared/equationCausalLinks.js';
import { validateModel } from '../../engine/validator.js';
import ValidationPanel from '../shared/ValidationPanel.jsx';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

let idCounter = 0;
function uid(prefix) { return `${prefix}_${Date.now()}_${idCounter++}`; }

const TABS = [
  { key: 'stocks',         label: 'Stocks',          icon: '▭' },
  { key: 'flows',          label: 'Flows',           icon: '▶' },
  { key: 'auxiliaries',    label: 'Auxiliaries',     icon: '◯' },
  { key: 'constants',      label: 'Constants',       icon: '⊙' },
  { key: 'tableFunctions', label: 'Table Functions', icon: '📈' },
  { key: 'subscripts',     label: 'Subscripts',      icon: null },
  { key: 'sectors',        label: 'Sectors',         icon: null },
];

const LIST_KEY = {
  stocks: 'stocks', flows: 'flows', auxiliaries: 'auxiliaries',
  constants: 'constants', tableFunctions: 'tableFunctions',
};

function itemValue(item, key) {
  if (key === 'constants') return String(item.value ?? '');
  if (key === 'stocks') return item.initialEquation || '';
  if (key === 'flows' || key === 'auxiliaries') return item.equation || '';
  if (key === 'tableFunctions') return item.interpolation || '';
  return '';
}

export default function FormsEditor({ model, onChange, focusTableFunctionId, onClearFocus }) {
  const { C: d } = useTheme();
  const { errors, warnings } = validateModel(model);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState(focusTableFunctionId ? 'tableFunctions' : 'stocks');
  const [selectedId, setSelectedId] = useState(null);
  const pendingFocus = useRef(focusTableFunctionId);
  if (focusTableFunctionId) pendingFocus.current = focusTableFunctionId;

  useEffect(() => {
    if (focusTableFunctionId) {
      setActiveTab('tableFunctions');
      setSelectedId(focusTableFunctionId);
      onClearFocus?.();
    }
  }, [focusTableFunctionId]);

  const inStyle = { width: '100%', boxSizing: 'border-box', padding: '7px 10px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, color: d.text, outline: 'none' };
  const selectStyle = { ...inStyle };
  const sectionColor = {
    stocks: d.sdStock.border,
    flows: d.sdFlow.border,
    auxiliaries: d.sdAux.border,
    constants: d.sdConstant.border,
    tableFunctions: d.sdTable.border,
  };

  function Field({ label }, children) {
    return React.createElement('div', { style: { marginBottom: t.space.md } },
      React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, marginBottom: t.space.xs, color: d.textMuted } }, label),
      children,
    );
  }

  function handleAdd(key) {
    const list = model[LIST_KEY[key]] || [];
    if (key === 'stocks') {
      const ns = { id: uid('s'), name: 'New Stock', units: '', initialEquation: '0', nonNegative: false, description: '' };
      onChange({ ...model, stocks: [...list, ns] }); setSelectedId(ns.id);
    } else if (key === 'flows') {
      const nf = { id: uid('f'), name: 'New Flow', units: '', equation: '0', sourceStockId: null, destStockId: null, biflow: false, description: '' };
      onChange({ ...model, flows: [...list, nf] }); setSelectedId(nf.id);
    } else if (key === 'auxiliaries') {
      const na = { id: uid('a'), name: 'New Auxiliary', units: '', equation: '0', description: '' };
      onChange({ ...model, auxiliaries: [...list, na] }); setSelectedId(na.id);
    } else if (key === 'constants') {
      const nc = { id: uid('c'), name: 'New Constant', units: '', value: 1, min: null, max: null, description: '' };
      onChange({ ...model, constants: [...list, nc] }); setSelectedId(nc.id);
    } else if (key === 'tableFunctions') {
      const nt = { id: uid('tf'), name: 'New Table Function', inputVariableId: null, outputUnits: '', xyData: [{x:0,y:0},{x:1,y:1}], interpolation: 'linear' };
      onChange({ ...model, tableFunctions: [...list, nt] }); setSelectedId(nt.id);
    }
  }

  function handleDelete(key, id) {
    onChange({ ...model, [LIST_KEY[key]]: (model[LIST_KEY[key]] || []).filter(v => v.id !== id) });
    if (selectedId === id) setSelectedId(null);
  }

  function handleUpdate(key, id, patch) {
    let newModel = { ...model, [LIST_KEY[key]]: (model[LIST_KEY[key]] || []).map(v => v.id === id ? { ...v, ...patch } : v) };
    const eqText = patch.equation !== undefined ? patch.equation : patch.initialEquation;
    if (eqText !== undefined) {
      newModel = { ...newModel, causalLinks: syncCausalLinksForEquation(newModel, id, eqText) };
    }
    onChange(newModel);
  }

  // ── Filtered items ──────────────────────────────────────────────────────
  const filteredItems = useMemo(() => {
    if (!search.trim()) return null;
    const q = search.toLowerCase();
    const result = {};
    for (const tab of TABS) {
      if (!LIST_KEY[tab.key]) continue;
      result[tab.key] = (model[LIST_KEY[tab.key]] || []).filter(v => v.name?.toLowerCase().includes(q));
    }
    return result;
  }, [model, search]);

  // ── Pill tab style ─────────────────────────────────────────────────────
  function PillTab({ label, active, onClick, badge }) {
    return React.createElement('button', {
      role: 'tab', 'aria-selected': active, onClick,
      style: {
        padding: '7px 14px', minHeight: '36px', boxSizing: 'border-box',
        border: `1px solid ${active ? d.accent : d.border}`, borderRadius: t.radius.full,
        background: active ? d.accent + '14' : 'none', cursor: 'pointer',
        fontSize: t.fontSize.sm, fontWeight: active ? t.fontWeight.semibold : t.fontWeight.normal,
        color: active ? d.accent : d.textMuted, whiteSpace: 'nowrap', flexShrink: 0,
      },
    }, label);
  }

  // ── Render detail form ─────────────────────────────────────────────────
  function renderForm(key, item) {
    switch (key) {
      case 'stocks':
        return React.createElement('div', null,
          Field({ label: 'Name' }, React.createElement('input', { type: 'text', value: item.name || '', onChange: e => handleUpdate(key, item.id, { name: e.target.value }), style: inStyle })),
          Field({ label: 'Units' }, React.createElement('input', { type: 'text', value: item.units || '', onChange: e => handleUpdate(key, item.id, { units: e.target.value }), style: inStyle })),
          React.createElement(EquationEditor, {
            label: 'Initial Value', value: item.initialEquation,
            onChange: v => handleUpdate(key, item.id, { initialEquation: v }),
            variableNames: getVariableNames(model, 'stock-initial'),
            placeholder: 'e.g. 100',
          }),
          Field({ label: '' },
            React.createElement('label', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm, cursor: 'pointer', color: d.text, fontSize: t.fontSize.sm } },
              React.createElement('input', { type: 'checkbox', checked: !!item.nonNegative, onChange: e => handleUpdate(key, item.id, { nonNegative: e.target.checked }) }),
              'Non-negative (clamp at zero)',
            ),
          ),
        );

      case 'flows':
        return React.createElement('div', null,
          Field({ label: 'Name' }, React.createElement('input', { type: 'text', value: item.name || '', onChange: e => handleUpdate(key, item.id, { name: e.target.value }), style: inStyle })),
          Field({ label: 'Units' },
            React.createElement('div', null,
              React.createElement('input', { type: 'text', value: item.units || '', onChange: e => handleUpdate(key, item.id, { units: e.target.value }), style: inStyle }),
              !item.units && React.createElement('p', { style: { margin: '4px 0 0', fontSize: t.fontSize.xs, color: d.warning } }, 'Units are required.'),
            ),
          ),
          React.createElement(EquationEditor, {
            label: 'Equation', value: item.equation,
            onChange: v => handleUpdate(key, item.id, { equation: v }),
            variableNames: getVariableNames(model, 'flow'),
            placeholder: 'e.g. 0.1 * Population',
          }),
          Field({ label: 'Source stock' },
            React.createElement('select', { value: item.sourceStockId || '', onChange: e => handleUpdate(key, item.id, { sourceStockId: e.target.value || null }), style: selectStyle },
              React.createElement('option', { value: '' }, 'Cloud ☁'),
              ...(model.stocks || []).map(s => React.createElement('option', { key: s.id, value: s.id }, s.name)),
            ),
          ),
          Field({ label: 'Destination stock' },
            React.createElement('select', { value: item.destStockId || '', onChange: e => handleUpdate(key, item.id, { destStockId: e.target.value || null }), style: selectStyle },
              React.createElement('option', { value: '' }, 'Cloud ☁'),
              ...(model.stocks || []).map(s => React.createElement('option', { key: s.id, value: s.id }, s.name)),
            ),
          ),
          Field({ label: '' },
            React.createElement('label', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm, cursor: 'pointer', color: d.text, fontSize: t.fontSize.sm } },
              React.createElement('input', { type: 'checkbox', checked: !!item.biflow, onChange: e => handleUpdate(key, item.id, { biflow: e.target.checked }) }),
              'Allow negative values (flow can reverse)',
            ),
          ),
        );

      case 'auxiliaries':
        return React.createElement('div', null,
          Field({ label: 'Name' }, React.createElement('input', { type: 'text', value: item.name || '', onChange: e => handleUpdate(key, item.id, { name: e.target.value }), style: inStyle })),
          Field({ label: 'Units' }, React.createElement('input', { type: 'text', value: item.units || '', onChange: e => handleUpdate(key, item.id, { units: e.target.value }), style: inStyle })),
          React.createElement(EquationEditor, {
            label: 'Equation', value: item.equation,
            onChange: v => handleUpdate(key, item.id, { equation: v }),
            variableNames: getVariableNames(model, 'auxiliary', item.id),
            placeholder: 'e.g. birth_rate * Population',
          }),
        );

      case 'constants':
        return React.createElement('div', null,
          Field({ label: 'Name' }, React.createElement('input', { type: 'text', value: item.name || '', onChange: e => handleUpdate(key, item.id, { name: e.target.value }), style: inStyle })),
          Field({ label: 'Units' }, React.createElement('input', { type: 'text', value: item.units || '', onChange: e => handleUpdate(key, item.id, { units: e.target.value }), style: inStyle })),
          Field({ label: 'Value' }, React.createElement('input', { type: 'number', step: '0.01', value: item.value ?? '', onChange: e => handleUpdate(key, item.id, { value: Number(e.target.value) }), style: inStyle })),
          React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: t.space.md, marginBottom: t.space.md } },
            Field({ label: 'Min (optional)' }, React.createElement('input', { type: 'number', step: 'any', value: item.min ?? '', placeholder: 'None', onChange: e => handleUpdate(key, item.id, { min: e.target.value === '' ? null : Number(e.target.value) }), style: inStyle })),
            Field({ label: 'Max (optional)' }, React.createElement('input', { type: 'number', step: 'any', value: item.max ?? '', placeholder: 'None', onChange: e => handleUpdate(key, item.id, { max: e.target.value === '' ? null : Number(e.target.value) }), style: inStyle })),
          ),
        );

      case 'tableFunctions': {
        const allVars = [...(model.stocks||[]), ...(model.flows||[]), ...(model.auxiliaries||[]), ...(model.constants||[])];
        const [tfView, setTfView] = useState('table');
        const [csvMsg, setCsvMsg] = useState(null);
        const csvRef = useRef(null);
        const xyData = item.xyData || [];

        function updateRow(idx, f, val) {
          const newData = xyData.map((row, i) => i === idx ? { ...row, [f]: Number(val) } : row);
          handleUpdate(key, item.id, { xyData: newData });
        }
        function isXMonotone(data) {
          for (let i = 1; i < data.length; i++) { if (data[i].x <= data[i - 1].x) return false; }
          return true;
        }
        function parseCsv(text) {
          return text.trim().split('\n').map(line => {
            const parts = line.split(',');
            if (parts.length < 2) return null;
            const x = parseFloat(parts[0].trim()); const y = parseFloat(parts[1].trim());
            return (isNaN(x) || isNaN(y)) ? null : { x, y };
          }).filter(Boolean);
        }

        return React.createElement('div', null,
          Field({ label: 'Name' }, React.createElement('input', { type: 'text', value: item.name || '', onChange: e => handleUpdate(key, item.id, { name: e.target.value }), style: inStyle })),
          Field({ label: 'Input variable' },
            React.createElement('select', { value: item.inputVariableId || '', onChange: e => handleUpdate(key, item.id, { inputVariableId: e.target.value || null }), style: selectStyle },
              React.createElement('option', { value: '' }, 'Select…'),
              ...allVars.map(v => React.createElement('option', { key: v.id, value: v.id }, v.name)),
            ),
          ),
          React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: t.space.md, marginBottom: t.space.md } },
            Field({ label: 'Output units' }, React.createElement('input', { type: 'text', value: item.outputUnits || '', onChange: e => handleUpdate(key, item.id, { outputUnits: e.target.value }), style: inStyle })),
            Field({ label: 'Interpolation' },
              React.createElement('select', { value: item.interpolation || 'linear', onChange: e => handleUpdate(key, item.id, { interpolation: e.target.value }), style: selectStyle },
                React.createElement('option', { value: 'linear' }, 'Linear'),
                React.createElement('option', { value: 'discrete' }, 'Discrete'),
              ),
            ),
          ),
          !isXMonotone(xyData) && React.createElement('p', { style: { color: d.danger, fontSize: t.fontSize.xs, marginBottom: t.space.sm } }, 'X values must be strictly increasing.'),
          React.createElement('div', { style: { display: 'flex', gap: '2px', marginBottom: t.space.sm } },
            ...['table', 'curve'].map(v => React.createElement('button', {
              key: v, onClick: () => setTfView(v),
              style: { padding: '5px 10px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: tfView === v ? d.accent : 'none', color: tfView === v ? d.accentText : d.textMuted, cursor: 'pointer', fontSize: t.fontSize.xs },
            }, v)),
          ),
          tfView === 'curve' && React.createElement(TableCurveEditor, { xyData, interpolation: item.interpolation || 'linear', onChange: xyData => handleUpdate(key, item.id, { xyData }) }),
          tfView === 'table' && React.createElement('div', null,
            React.createElement('table', { style: { width: '100%', borderCollapse: 'collapse', marginBottom: t.space.sm, fontSize: t.fontSize.xs } },
              React.createElement('thead', null,
                React.createElement('tr', null,
                  React.createElement('th', { style: { textAlign: 'left', padding: '4px', borderBottom: `1px solid ${d.border}`, color: d.textMuted } }, 'X'),
                  React.createElement('th', { style: { textAlign: 'left', padding: '4px', borderBottom: `1px solid ${d.border}`, color: d.textMuted } }, 'Y'),
                  React.createElement('th', null),
                ),
              ),
              React.createElement('tbody', null,
                ...xyData.map((row, i) =>
                  React.createElement('tr', { key: i },
                    React.createElement('td', { style: { padding: '2px 4px' } },
                      React.createElement('input', { type: 'number', step: 'any', value: row.x, onChange: e => updateRow(i, 'x', e.target.value), style: { width: '60px', padding: '3px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text } }),
                    ),
                    React.createElement('td', { style: { padding: '2px 4px' } },
                      React.createElement('input', { type: 'number', step: 'any', value: row.y, onChange: e => updateRow(i, 'y', e.target.value), style: { width: '60px', padding: '3px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text } }),
                    ),
                    React.createElement('td', { style: { padding: '2px 4px' } },
                      React.createElement('button', { onClick: () => { handleUpdate(key, item.id, { xyData: xyData.filter((_, j) => j !== i) }); }, disabled: xyData.length <= 2, style: { background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '12px' } }, '×'),
                    ),
                  ),
                ),
              ),
            ),
            React.createElement('div', { style: { display: 'flex', gap: t.space.sm, alignItems: 'center' } },
              React.createElement('button', { onClick: () => { const lastX = xyData.length > 0 ? xyData[xyData.length - 1].x + 1 : 0; handleUpdate(key, item.id, { xyData: [...xyData, { x: lastX, y: 0 }] }); }, style: { fontSize: t.fontSize.xs, color: d.accent, background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: '3px 8px', cursor: 'pointer' } }, '+ Add row'),
              React.createElement('button', { onClick: () => csvRef.current?.click(), style: { fontSize: t.fontSize.xs, color: d.accent, background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: '3px 8px', cursor: 'pointer' } }, '📄 Import CSV'),
              React.createElement('input', { ref: csvRef, type: 'file', accept: '.csv', style: { display: 'none' }, onChange: e => {
                const file = e.target.files?.[0]; if (!file) return;
                const reader = new FileReader();
                reader.onload = ev => {
                  const text = ev.target?.result;
                  if (typeof text !== 'string') { setCsvMsg({ ok: false, text: 'Failed.' }); return; }
                  const data = parseCsv(text);
                  if (data.length < 2) { setCsvMsg({ ok: false, text: 'Need >=2 rows.' }); return; }
                  handleUpdate(key, item.id, { xyData: data });
                  setCsvMsg({ ok: true, text: `${data.length} points.` });
                }; reader.readAsText(file); e.target.value = '';
              }}),
              csvMsg && React.createElement('span', { style: { fontSize: t.fontSize.xs, color: csvMsg.ok ? d.success : d.danger } }, csvMsg.text),
            ),
          ),
        );
      }

      default:
        return null;
    }
  }

  // ── Build SplitPanel items ──────────────────────────────────────────────
  function splitPanelItems(key) {
    const items = (filteredItems ? filteredItems[key] : model[LIST_KEY[key]]) || [];
    return items.map(v => ({ id: v.id, label: v.name, sublabel: itemValue(v, key) }));
  }

  // ── Content for the active tab ──────────────────────────────────────────
  function renderContent() {
    if (activeTab === 'subscripts') return React.createElement(SubscriptsTab, { model, onChange });
    if (activeTab === 'sectors') return React.createElement(SectorsTab, { model, onChange });

    const key = activeTab;
    const items = splitPanelItems(key);
    const selected = (model[LIST_KEY[key]] || []).find(v => v.id === selectedId);

    return React.createElement('div', { style: { flex: 1, minHeight: 0, display: 'flex' } },
      React.createElement(SplitPanel, {
        items,
        selectedId, onSelect: setSelectedId,
        onAdd: () => handleAdd(key),
        addLabel: `+ Add ${TABS.find(t => t.key === key)?.label?.slice(0, -1) || 'Item'}`,
        onDelete: id => handleDelete(key, id),
        emptyMessage: 'Select an item to edit.',
      },
        selected && renderForm(key, selected),
      ),
    );
  }

  return React.createElement('div', { style: { display: 'flex', flexDirection: 'column', height: '100%', background: d.bg } },
    // Search bar
    React.createElement('div', { style: { padding: t.space.sm, borderBottom: `1px solid ${d.border}`, background: d.surfaceAlt } },
      React.createElement('input', {
        type: 'text', value: search, placeholder: 'Search variables…',
        onChange: e => setSearch(e.target.value),
        style: { width: '100%', boxSizing: 'border-box', padding: '7px 12px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.md, fontSize: t.fontSize.base, color: d.text, outline: 'none' },
      }),
    ),

    // Validation banner
    (errors.length > 0 || warnings.length > 0) && React.createElement('div', { style: { padding: `${t.space.xs} ${t.space.lg}`, flexShrink: 0 } },
      React.createElement(ValidationPanel, { errors, warnings }),
    ),

    // Pill tabs
    React.createElement('div', { style: { display: 'flex', gap: t.space.sm, padding: `${t.space.sm} ${t.space.lg}`, background: d.surfaceAlt, borderBottom: `1px solid ${d.border}`, flexShrink: 0, overflowX: 'auto' } },
      ...TABS.map(tab => React.createElement(PillTab, {
        key: tab.key, label: tab.label, active: activeTab === tab.key,
        onClick: () => { setActiveTab(tab.key); setSelectedId(null); },
      })),
    ),

    // Content
    React.createElement('div', { style: { flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' } },
      renderContent(),
    ),
  );
}
