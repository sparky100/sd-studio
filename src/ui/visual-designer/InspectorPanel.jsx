import React from 'react';
import EquationEditor from '../shared/EquationEditor.jsx';
import { getVariableNames } from '../editors/variableNames.js';
import { syncCausalLinksForEquation } from '../shared/equationCausalLinks.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

export default function InspectorPanel({ selectedId, selectedType, model, onChange, onClose, onDuplicate, onDelete, onSwitchToForms, onFocus }) {
  const { C: d } = useTheme();

  function Field({ label }, children) {
    return React.createElement('div', { style: { marginBottom: t.space.md } },
      React.createElement('label', { style: { display: 'block', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, marginBottom: t.space.xs, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em' } }, label),
      children,
    );
  }

  const inStyle = { width: '100%', boxSizing: 'border-box', padding: '9px 10px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm, fontSize: t.fontSize.base, color: d.text, outline: 'none' };

  // Touch-friendly (>=36px tall) action button used in the header row below.
  function ActionBtn({ label, danger, onClick }) {
    return React.createElement('button', {
      onClick, title: label, 'aria-label': label,
      style: {
        padding: '7px 10px', minHeight: '44px', background: 'none',
        border: `1px solid ${danger ? d.danger + '55' : d.border}`, borderRadius: t.radius.sm,
        color: danger ? d.danger : d.textMuted, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.medium,
        cursor: 'pointer', whiteSpace: 'nowrap',
      },
    }, label);
  }

  if (!selectedId || !selectedType) {
    return React.createElement('div', { style: { padding: t.space.lg, color: d.textMuted, fontSize: t.fontSize.sm } },
      'Select a node to edit its properties.');
  }

  const listKey = { stock: 'stocks', flow: 'flows', auxiliary: 'auxiliaries', constant: 'constants', tableFunction: 'tableFunctions' }[selectedType];
  const item = (model[listKey] || []).find(v => v.id === selectedId);
  if (!item) return null;

  function updateItem(patch) {
    let newModel = { ...model, [listKey]: model[listKey].map(v => v.id === selectedId ? { ...v, ...patch } : v) };
    const eqText = patch.equation !== undefined ? patch.equation : patch.initialEquation;
    if (eqText !== undefined) {
      newModel = { ...newModel, causalLinks: syncCausalLinksForEquation(newModel, selectedId, eqText) };
    }
    onChange(newModel);
  }

  const typeLabel = { stock: 'STOCK', flow: 'FLOW', auxiliary: 'AUXILIARY', constant: 'CONSTANT', tableFunction: 'TABLE FUNCTION' }[selectedType] || selectedType.toUpperCase();
  const typeColor = { stock: d.sdStock.border, flow: d.sdFlow.border, auxiliary: d.sdAux.border, constant: d.sdConstant.border, tableFunction: d.sdTable.border }[selectedType] || d.accent;

  return React.createElement('div', { style: { padding: t.space.md } },
    // Header: type badge + touch-accessible node actions (mirrors the
    // desktop right-click context menu, since long-press/right-click isn't
    // reliable across all touch browsers) + optional mobile close button.
    React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: t.space.sm, marginBottom: t.space.md } },
      React.createElement('span', { style: { fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold, letterSpacing: '0.1em', color: typeColor, padding: '4px 8px', background: typeColor + '18', borderRadius: t.radius.sm } }, typeLabel),
      React.createElement('div', { style: { display: 'flex', gap: t.space.xs, alignItems: 'center' } },
        onFocus && React.createElement(ActionBtn, { label: 'Focus', onClick: () => onFocus(selectedId) }),
        onDuplicate && React.createElement(ActionBtn, { label: 'Duplicate', onClick: () => onDuplicate(selectedId, selectedType) }),
        onDelete && React.createElement(ActionBtn, { label: 'Delete', danger: true, onClick: () => onDelete(selectedId, selectedType) }),
        onClose && React.createElement('button', {
          onClick: onClose, title: 'Close', 'aria-label': 'Close inspector',
          style: { minWidth: '36px', minHeight: '36px', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, color: d.textMuted, fontSize: t.fontSize.md, cursor: 'pointer', lineHeight: 1 },
        }, '✕'),
      ),
    ),

    Field({ label: 'Name' },
      React.createElement('input', { type: 'text', value: item.name || '', onChange: e => updateItem({ name: e.target.value }), style: inStyle }),
    ),

    (selectedType === 'stock' || selectedType === 'flow' || selectedType === 'auxiliary') &&
      Field({ label: 'Units' },
        React.createElement('input', { type: 'text', value: item.units || '', onChange: e => updateItem({ units: e.target.value }), style: inStyle }),
      ),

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
      React.createElement('label', { style: { display: 'flex', alignItems: 'center', gap: t.space.xs, cursor: 'pointer', color: d.text, fontSize: t.fontSize.sm } },
        React.createElement('input', { type: 'checkbox', checked: !!item.nonNegative, onChange: e => updateItem({ nonNegative: e.target.checked }) }),
        'Non-negative',
      ),
    ),

    selectedType === 'flow' && React.createElement('div', null,
      Field({ label: 'Source stock' },
        React.createElement('select', { value: item.sourceStockId || '', onChange: e => updateItem({ sourceStockId: e.target.value || null }), style: inStyle },
          React.createElement('option', { value: '' }, 'Cloud ☁ (exogenous)'),
          ...(model.stocks || []).map(s => React.createElement('option', { key: s.id, value: s.id }, s.name)),
        ),
      ),
      Field({ label: 'Dest stock' },
        React.createElement('select', { value: item.destStockId || '', onChange: e => updateItem({ destStockId: e.target.value || null }), style: inStyle },
          React.createElement('option', { value: '' }, 'Cloud ☁ (exogenous)'),
          ...(model.stocks || []).map(s => React.createElement('option', { key: s.id, value: s.id }, s.name)),
        ),
      ),
    ),

    selectedType === 'constant' && React.createElement('div', null,
      Field({ label: 'Units' }, React.createElement('input', { type: 'text', value: item.units || '', onChange: e => updateItem({ units: e.target.value }), style: inStyle })),
      Field({ label: 'Value' }, React.createElement('input', { type: 'number', step: 'any', value: item.value ?? '', onChange: e => updateItem({ value: Number(e.target.value) }), style: inStyle })),
    ),

    selectedType === 'tableFunction' && React.createElement('div', null,
      Field({ label: 'Input variable' },
        React.createElement('select', {
          value: item.inputVariableId || '',
          onChange: e => updateItem({ inputVariableId: e.target.value || null }),
          style: inStyle,
        },
          React.createElement('option', { value: '' }, 'Select…'),
          ...[...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])].map(v =>
            React.createElement('option', { key: v.id, value: v.id }, v.name),
          ),
        ),
      ),
      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: t.space.sm, marginBottom: t.space.md } },
        Field({ label: 'Output units' }, React.createElement('input', { type: 'text', value: item.outputUnits || '', onChange: e => updateItem({ outputUnits: e.target.value }), style: inStyle })),
        Field({ label: 'Interpolation' },
          React.createElement('select', {
            value: item.interpolation || 'linear',
            onChange: e => updateItem({ interpolation: e.target.value }),
            style: inStyle,
          },
            React.createElement('option', { value: 'linear' }, 'Linear'),
            React.createElement('option', { value: 'discrete' }, 'Discrete'),
          ),
        ),
      ),
      Field({ label: 'Data points' },
        React.createElement('div', { style: { maxHeight: '140px', overflowY: 'auto', border: `1px solid ${d.border}`, borderRadius: t.radius.sm } },
          React.createElement('table', { style: { width: '100%', borderCollapse: 'collapse', fontSize: t.fontSize.xs } },
            React.createElement('thead', null,
              React.createElement('tr', null,
                React.createElement('th', { style: { padding: '4px 6px', borderBottom: `1px solid ${d.border}`, textAlign: 'right', color: d.textMuted } }, 'X'),
                React.createElement('th', { style: { padding: '4px 6px', borderBottom: `1px solid ${d.border}`, textAlign: 'right', color: d.textMuted } }, 'Y'),
              ),
            ),
            React.createElement('tbody', null,
              ...(item.xyData || []).map((row, i) =>
                React.createElement('tr', { key: i },
                  React.createElement('td', { style: { padding: '2px 6px' } }, row.x),
                  React.createElement('td', { style: { padding: '2px 6px' } }, row.y),
                ),
              ),
            ),
          ),
        ),
      ),
      onSwitchToForms && React.createElement('button', {
        onClick: () => onSwitchToForms(selectedId),
        style: { marginTop: t.space.sm, width: '100%', padding: '7px 10px', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, color: d.accent, fontSize: t.fontSize.xs, cursor: 'pointer', fontWeight: t.fontWeight.medium },
      }, 'Edit in Define → Table Functions'),
    ),
  );
}
