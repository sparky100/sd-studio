import React, { useState, useEffect, useRef, useMemo } from 'react';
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

const TYPE_CONFIG = [
  { key: 'stocks',         label: 'Stocks',          icon: '▭',  field: 'initialEquation', eqLabel: 'Initial Value' },
  { key: 'flows',          label: 'Flows',           icon: '▶',  field: 'equation',         eqLabel: 'Equation' },
  { key: 'auxiliaries',    label: 'Auxiliaries',     icon: '◯',  field: 'equation',         eqLabel: 'Equation' },
  { key: 'constants',      label: 'Constants',       icon: '⊙',  field: 'value',            eqLabel: 'Value' },
  { key: 'tableFunctions', label: 'Table Functions', icon: '📈', field: null,                eqLabel: null },
];

const BOTTOM_TABS = [
  { key: 'subscripts', label: 'Subscripts' },
  { key: 'sectors',    label: 'Sectors' },
];

function itemValue(item, type) {
  if (type === 'constants') return String(item.value ?? '');
  if (type === 'stocks') return item.initialEquation || '';
  if (type === 'flows' || type === 'auxiliaries') return item.equation || '';
  if (type === 'tableFunctions') return item.interpolation || '';
  return '';
}

export default function FormsEditor({ model, onChange, focusTableFunctionId, onClearFocus }) {
  const { C: d } = useTheme();
  const { errors, warnings } = validateModel(model);
  const [search, setSearch] = useState('');
  const [expandedSections, setExpandedSections] = useState(() => new Set(TYPE_CONFIG.map(c => c.key)));
  const [expandedItem, setExpandedItem] = useState(null); // { type, id }
  const [bottomTab, setBottomTab] = useState(null);
  const pendingFocus = useRef(focusTableFunctionId);
  if (focusTableFunctionId) pendingFocus.current = focusTableFunctionId;

  useEffect(() => {
    if (focusTableFunctionId) {
      const tf = (model.tableFunctions || []).find(t => t.id === focusTableFunctionId);
      if (tf) {
        setExpandedItem({ type: 'tableFunctions', id: focusTableFunctionId });
        setExpandedSections(prev => { const next = new Set(prev); next.add('tableFunctions'); return next; });
      }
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

  function toggleSection(key) {
    setExpandedSections(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  function handleAdd(type) {
    const listKey = type === 'tableFunctions' ? 'tableFunctions' : type;
    if (type === 'stocks') {
      const ns = { id: uid('s'), name: 'New Stock', units: '', initialEquation: '0', nonNegative: false, description: '' };
      onChange({ ...model, stocks: [...(model.stocks || []), ns] });
      setExpandedItem({ type: 'stocks', id: ns.id });
    } else if (type === 'flows') {
      const nf = { id: uid('f'), name: 'New Flow', units: '', equation: '0', sourceStockId: null, destStockId: null, biflow: false, description: '' };
      onChange({ ...model, flows: [...(model.flows || []), nf] });
      setExpandedItem({ type: 'flows', id: nf.id });
    } else if (type === 'auxiliaries') {
      const na = { id: uid('a'), name: 'New Auxiliary', units: '', equation: '0', description: '' };
      onChange({ ...model, auxiliaries: [...(model.auxiliaries || []), na] });
      setExpandedItem({ type: 'auxiliaries', id: na.id });
    } else if (type === 'constants') {
      const nc = { id: uid('c'), name: 'New Constant', units: '', value: 1, min: null, max: null, description: '' };
      onChange({ ...model, constants: [...(model.constants || []), nc] });
      setExpandedItem({ type: 'constants', id: nc.id });
    } else if (type === 'tableFunctions') {
      const nt = { id: uid('tf'), name: 'New Table Function', inputVariableId: null, outputUnits: '', xyData: [{ x: 0, y: 0 }, { x: 1, y: 1 }], interpolation: 'linear' };
      onChange({ ...model, tableFunctions: [...(model.tableFunctions || []), nt] });
      setExpandedItem({ type: 'tableFunctions', id: nt.id });
    }
  }

  function handleDelete(type, id) {
    const listKey = type === 'tableFunctions' ? 'tableFunctions' : type;
    onChange({ ...model, [listKey]: (model[listKey] || []).filter(v => v.id !== id) });
    if (expandedItem?.type === type && expandedItem?.id === id) setExpandedItem(null);
  }

  function handleUpdate(type, id, patch) {
    const listKey = type === 'tableFunctions' ? 'tableFunctions' : type;
    let newModel = { ...model, [listKey]: (model[listKey] || []).map(v => v.id === id ? { ...v, ...patch } : v) };
    const eqText = patch.equation !== undefined ? patch.equation : patch.initialEquation;
    if (eqText !== undefined) {
      newModel = { ...newModel, causalLinks: syncCausalLinksForEquation(newModel, id, eqText) };
    }
    onChange(newModel);
  }

  // ── Filtered items ──────────────────────────────────────────────────────
  const filterItems = useMemo(() => {
    if (!search.trim()) return null;
    const q = search.toLowerCase();
    const result = {};
    for (const cfg of TYPE_CONFIG) {
      const list = model[cfg.key] || [];
      result[cfg.key] = list.filter(v => v.name?.toLowerCase().includes(q));
    }
    return result;
  }, [model, search]);

  // ── Accordion section ───────────────────────────────────────────────────
  function renderSection(cfg) {
    const { key, label, icon, field } = cfg;
    const isOpen = expandedSections.has(key);
    const items = (filterItems ? filterItems[key] : model[key]) || [];
    const isEmpty = items.length === 0;

    return React.createElement('div', { key, style: { borderBottom: `1px solid ${d.border}` } },
      // Section header
      React.createElement('div', {
        style: { display: 'flex', alignItems: 'center', gap: t.space.sm, padding: '10px 16px', cursor: 'pointer', background: d.surfaceAlt, borderLeft: `3px solid ${sectionColor[key]}` },
        onClick: () => toggleSection(key),
      },
        React.createElement('span', { style: { fontSize: '12px', color: d.textMuted, width: '16px', textAlign: 'center' } }, isOpen ? '▾' : '▸'),
        React.createElement('span', { style: { fontSize: '14px' } }, icon),
        React.createElement('span', { style: { flex: 1, fontSize: t.fontSize.sm, fontWeight: t.fontWeight.semibold, color: d.text } }, label),
        React.createElement('span', { style: { fontSize: t.fontSize.xs, color: d.textMuted } }, `(${items.length})`),
        React.createElement('button', {
          onClick: e => { e.stopPropagation(); handleAdd(key); },
          style: { padding: '4px 10px', fontSize: t.fontSize.xs, color: d.accent, background: 'none', border: `1px solid ${d.accent}44`, borderRadius: t.radius.sm, cursor: 'pointer' },
        }, '+ Add'),
      ),
      // Items (when section expanded)
      isOpen && items.map(item => {
        const isExpanded = expandedItem?.type === key && expandedItem?.id === item.id;
        const val = itemValue(item, key);
        return React.createElement('div', { key: item.id },
          // Item row (collapsed)
          React.createElement('div', {
            onClick: () => setExpandedItem(isExpanded ? null : { type: key, id: item.id }),
            style: {
              display: 'flex', alignItems: 'center', gap: t.space.sm, padding: '8px 16px 8px 48px',
              background: isExpanded ? d.bg : 'transparent', cursor: 'pointer',
              borderBottom: `1px solid ${d.border}22`,
            },
          },
            React.createElement('span', { style: { flex: 1, fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium, color: d.text } }, item.name),
            val && React.createElement('span', { style: { fontSize: t.fontSize.xs, fontFamily: t.fontMono, color: d.textMuted, maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, val),
            React.createElement('button', {
              onClick: e => { e.stopPropagation(); handleDelete(key, item.id); },
              style: { background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '14px', padding: '0 4px', lineHeight: 1 },
            }, '×'),
          ),
          // Expanded inline editing form
          isExpanded && React.createElement('div', { style: { padding: `${t.space.md} ${t.space.lg} ${t.space.md} 48px`, background: d.bg, borderBottom: `1px solid ${d.border}22` } },
            renderForm(key, item),
          ),
        );
      }),
    );
  }

  // ── Inline editing form per type ────────────────────────────────────────
  function renderForm(type, item) {
    switch (type) {
      case 'stocks':
        return React.createElement('div', null,
          Field({ label: 'Name' }, React.createElement('input', { type: 'text', value: item.name || '', onChange: e => handleUpdate(type, item.id, { name: e.target.value }), style: inStyle })),
          Field({ label: 'Units' }, React.createElement('input', { type: 'text', value: item.units || '', onChange: e => handleUpdate(type, item.id, { units: e.target.value }), style: inStyle })),
          React.createElement(EquationEditor, {
            label: 'Initial Value', value: item.initialEquation,
            onChange: v => handleUpdate(type, item.id, { initialEquation: v }),
            variableNames: getVariableNames(model, 'stock-initial'),
            placeholder: 'e.g. 100',
          }),
          Field({ label: '' },
            React.createElement('label', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm, cursor: 'pointer', color: d.text, fontSize: t.fontSize.sm } },
              React.createElement('input', { type: 'checkbox', checked: !!item.nonNegative, onChange: e => handleUpdate(type, item.id, { nonNegative: e.target.checked }) }),
              'Non-negative (clamp at zero)',
            ),
          ),
        );

      case 'flows':
        return React.createElement('div', null,
          Field({ label: 'Name' }, React.createElement('input', { type: 'text', value: item.name || '', onChange: e => handleUpdate(type, item.id, { name: e.target.value }), style: inStyle })),
          Field({ label: 'Units' },
            React.createElement('div', null,
              React.createElement('input', { type: 'text', value: item.units || '', onChange: e => handleUpdate(type, item.id, { units: e.target.value }), style: inStyle }),
              !item.units && React.createElement('p', { style: { margin: '4px 0 0', fontSize: t.fontSize.xs, color: d.warning } }, 'Units are required for dimensional analysis.'),
            ),
          ),
          React.createElement(EquationEditor, {
            label: 'Equation', value: item.equation,
            onChange: v => handleUpdate(type, item.id, { equation: v }),
            variableNames: getVariableNames(model, 'flow'),
            placeholder: 'e.g. 0.1 * Population',
          }),
          Field({ label: 'Source stock' },
            React.createElement('select', { value: item.sourceStockId || '', onChange: e => handleUpdate(type, item.id, { sourceStockId: e.target.value || null }), style: selectStyle },
              React.createElement('option', { value: '' }, 'Cloud ☁ (exogenous inflow)'),
              ...(model.stocks || []).map(s => React.createElement('option', { key: s.id, value: s.id }, s.name)),
            ),
          ),
          Field({ label: 'Destination stock' },
            React.createElement('select', { value: item.destStockId || '', onChange: e => handleUpdate(type, item.id, { destStockId: e.target.value || null }), style: selectStyle },
              React.createElement('option', { value: '' }, 'Cloud ☁ (exogenous outflow)'),
              ...(model.stocks || []).map(s => React.createElement('option', { key: s.id, value: s.id }, s.name)),
            ),
          ),
          Field({ label: '' },
            React.createElement('label', { style: { display: 'flex', alignItems: 'center', gap: t.space.sm, cursor: 'pointer', color: d.text, fontSize: t.fontSize.sm } },
              React.createElement('input', { type: 'checkbox', checked: !!item.biflow, onChange: e => handleUpdate(type, item.id, { biflow: e.target.checked }) }),
              'Allow negative values (flow can reverse)',
            ),
          ),
        );

      case 'auxiliaries':
        return React.createElement('div', null,
          Field({ label: 'Name' }, React.createElement('input', { type: 'text', value: item.name || '', onChange: e => handleUpdate(type, item.id, { name: e.target.value }), style: inStyle })),
          Field({ label: 'Units' }, React.createElement('input', { type: 'text', value: item.units || '', onChange: e => handleUpdate(type, item.id, { units: e.target.value }), style: inStyle })),
          React.createElement(EquationEditor, {
            label: 'Equation', value: item.equation,
            onChange: v => handleUpdate(type, item.id, { equation: v }),
            variableNames: getVariableNames(model, 'auxiliary', item.id),
            placeholder: 'e.g. birth_rate * Population',
          }),
        );

      case 'constants':
        return React.createElement('div', null,
          Field({ label: 'Name' }, React.createElement('input', { type: 'text', value: item.name || '', onChange: e => handleUpdate(type, item.id, { name: e.target.value }), style: inStyle })),
          Field({ label: 'Units' }, React.createElement('input', { type: 'text', value: item.units || '', onChange: e => handleUpdate(type, item.id, { units: e.target.value }), style: inStyle })),
          Field({ label: 'Value' }, React.createElement('input', { type: 'number', step: '0.01', value: item.value ?? '', onChange: e => handleUpdate(type, item.id, { value: Number(e.target.value) }), style: inStyle })),
          React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: t.space.md, marginBottom: t.space.md } },
            Field({ label: 'Min (optional)' }, React.createElement('input', { type: 'number', step: 'any', value: item.min ?? '', placeholder: 'None', onChange: e => handleUpdate(type, item.id, { min: e.target.value === '' ? null : Number(e.target.value) }), style: inStyle })),
            Field({ label: 'Max (optional)' }, React.createElement('input', { type: 'number', step: 'any', value: item.max ?? '', placeholder: 'None', onChange: e => handleUpdate(type, item.id, { max: e.target.value === '' ? null : Number(e.target.value) }), style: inStyle })),
          ),
        );

      case 'tableFunctions': {
        const [tfView, setTfView] = useState('table');
        const [csvMsg, setCsvMsg] = useState(null);
        const csvRef = useRef(null);
        const allVars = [...(model.stocks||[]), ...(model.flows||[]), ...(model.auxiliaries||[]), ...(model.constants||[])];
        const xyData = item.xyData || [];

        function updateRow(idx, f, val) {
          const newData = xyData.map((row, i) => i === idx ? { ...row, [f]: Number(val) } : row);
          handleUpdate(type, item.id, { xyData: newData });
        }

        function isXMonotone(data) {
          for (let i = 1; i < data.length; i++) { if (data[i].x <= data[i - 1].x) return false; }
          return true;
        }

        function parseCsv(text) {
          return text.trim().split('\n').map(line => {
            const parts = line.split(',');
            if (parts.length < 2) return null;
            const x = parseFloat(parts[0].trim());
            const y = parseFloat(parts[1].trim());
            return (isNaN(x) || isNaN(y)) ? null : { x, y };
          }).filter(Boolean);
        }

        return React.createElement('div', null,
          Field({ label: 'Name' }, React.createElement('input', { type: 'text', value: item.name || '', onChange: e => handleUpdate(type, item.id, { name: e.target.value }), style: inStyle })),
          Field({ label: 'Input variable' },
            React.createElement('select', { value: item.inputVariableId || '', onChange: e => handleUpdate(type, item.id, { inputVariableId: e.target.value || null }), style: selectStyle },
              React.createElement('option', { value: '' }, 'Select…'),
              ...allVars.map(v => React.createElement('option', { key: v.id, value: v.id }, v.name)),
            ),
          ),
          React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: t.space.md, marginBottom: t.space.md } },
            Field({ label: 'Output units' }, React.createElement('input', { type: 'text', value: item.outputUnits || '', onChange: e => handleUpdate(type, item.id, { outputUnits: e.target.value }), style: inStyle })),
            Field({ label: 'Interpolation' },
              React.createElement('select', { value: item.interpolation || 'linear', onChange: e => handleUpdate(type, item.id, { interpolation: e.target.value }), style: selectStyle },
                React.createElement('option', { value: 'linear' }, 'Linear'),
                React.createElement('option', { value: 'discrete' }, 'Discrete (step)'),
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
          tfView === 'curve' && React.createElement(TableCurveEditor, {
            xyData, interpolation: item.interpolation || 'linear',
            onChange: xyData => handleUpdate(type, item.id, { xyData }),
          }),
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
                      React.createElement('button', { onClick: () => { const d = xyData.filter((_, j) => j !== i); handleUpdate(type, item.id, { xyData: d }); }, disabled: xyData.length <= 2, style: { background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, fontSize: '12px' } }, '×'),
                    ),
                  ),
                ),
              ),
            ),
            React.createElement('div', { style: { display: 'flex', gap: t.space.sm, alignItems: 'center' } },
              React.createElement('button', { onClick: () => { const lastX = xyData.length > 0 ? xyData[xyData.length - 1].x + 1 : 0; handleUpdate(type, item.id, { xyData: [...xyData, { x: lastX, y: 0 }] }); }, style: { fontSize: t.fontSize.xs, color: d.accent, background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: '3px 8px', cursor: 'pointer' } }, '+ Add row'),
              React.createElement('button', { onClick: () => csvRef.current?.click(), style: { fontSize: t.fontSize.xs, color: d.accent, background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: '3px 8px', cursor: 'pointer' } }, '📄 Import CSV'),
              React.createElement('input', { ref: csvRef, type: 'file', accept: '.csv', style: { display: 'none' }, onChange: e => {
                const file = e.target.files?.[0]; if (!file) return;
                const reader = new FileReader();
                reader.onload = ev => {
                  const text = ev.target?.result;
                  if (typeof text !== 'string') { setCsvMsg({ ok: false, text: 'Failed to read file.' }); return; }
                  const data = parseCsv(text);
                  if (data.length < 2) { setCsvMsg({ ok: false, text: 'CSV must have at least 2 data points.' }); return; }
                  handleUpdate(type, item.id, { xyData: data });
                  setCsvMsg({ ok: true, text: `Imported ${data.length} data points.` });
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

    // Accordion sections (centred on wide screens)
    React.createElement('div', { style: { flex: 1, overflowY: 'auto' } },
      React.createElement('div', { style: { maxWidth: '800px', margin: '0 auto' } },
        ...TYPE_CONFIG.map(renderSection),
      ),
    ),

    // Bottom tabs (Subscripts, Sectors)
    bottomTab !== null
      ? React.createElement('div', { style: { flex: 1, overflowY: 'auto', borderTop: `1px solid ${d.border}` } },
        bottomTab === 'subscripts' && React.createElement(SubscriptsTab, { model, onChange }),
        bottomTab === 'sectors' && React.createElement(SectorsTab, { model, onChange }),
        React.createElement('div', { style: { padding: t.space.sm, textAlign: 'center', borderTop: `1px solid ${d.border}` } },
          React.createElement('button', { onClick: () => setBottomTab(null), style: { fontSize: t.fontSize.xs, color: d.accent, background: 'none', border: 'none', cursor: 'pointer' } }, '← Back to variables'),
        ),
      )
      : React.createElement('div', { style: { display: 'flex', gap: t.space.xs, padding: t.space.sm, borderTop: `1px solid ${d.border}`, background: d.surfaceAlt, flexShrink: 0, overflowX: 'auto', justifyContent: 'center' } },
        ...BOTTOM_TABS.map(tab =>
          React.createElement('button', {
            key: tab.key, onClick: () => setBottomTab(tab.key),
            style: {
              padding: '6px 14px', border: `1px solid ${d.border}`, borderRadius: t.radius.full,
              background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.textMuted, whiteSpace: 'nowrap',
            },
          }, tab.label),
        ),
      ),
  );
}
