import EquationEditor from '../shared/EquationEditor.jsx';
import { getVariableNames } from '../editors/variableNames.js';
import { syncCausalLinksForEquation } from '../shared/equationCausalLinks.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

export default function InspectorPanel({ selectedId, selectedType, model, onChange, onClose, onDuplicate, onDelete, onSwitchToForms, onFocus }) {
  const { C: d } = useTheme();

  function Field({ label }, children) {
    return (
      <div style={{ marginBottom: t.space.md }}>
        <label style={{ display: 'block', fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, marginBottom: t.space.xs, color: d.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</label>
        {children}
      </div>
    );
  }

  const inStyle = { width: '100%', boxSizing: 'border-box', padding: '9px 10px', background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm, fontSize: t.fontSize.base, color: d.text, outline: 'none' };

  // Touch-friendly (>=36px tall) action button used in the header row below.
  function ActionBtn({ label, danger, onClick }) {
    return (
      <button
        onClick={onClick} title={label} aria-label={label}
        style={{
          padding: '7px 10px', minHeight: '44px', background: 'none',
          border: `1px solid ${danger ? d.danger + '55' : d.border}`, borderRadius: t.radius.sm,
          color: danger ? d.danger : d.textMuted, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.medium,
          cursor: 'pointer', whiteSpace: 'nowrap',
        }}
      >{label}</button>
    );
  }

  if (!selectedId || !selectedType) {
    return (
      <div style={{ padding: t.space.lg, color: d.textMuted, fontSize: t.fontSize.sm }}>
        Select a node to edit its properties.
      </div>
    );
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

  return (
    <div style={{ padding: t.space.md }}>
      {/* Header: type badge + touch-accessible node actions (mirrors the
          desktop right-click context menu, since long-press/right-click isn't
          reliable across all touch browsers) + optional mobile close button. */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: t.space.sm, marginBottom: t.space.md }}>
        <span style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.bold, letterSpacing: '0.1em', color: typeColor, padding: '4px 8px', background: typeColor + '18', borderRadius: t.radius.sm }}>{typeLabel}</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: t.space.xs, alignItems: 'center' }}>
          {/* Icons match SelectionToolbar.jsx's multi-select toolbar (⧉/🗑),
              which established this icon set first — keep them in sync. */}
          {onFocus && <ActionBtn label="🔍 Focus" onClick={() => onFocus(selectedId)} />}
          {onDuplicate && <ActionBtn label="⧉ Duplicate" onClick={() => onDuplicate(selectedId, selectedType)} />}
          {onDelete && <ActionBtn label="🗑 Delete" danger onClick={() => onDelete(selectedId, selectedType)} />}
          {onClose && (
            <button
              onClick={onClose} title="Close" aria-label="Close inspector"
              style={{ minWidth: '36px', minHeight: '36px', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, color: d.textMuted, fontSize: t.fontSize.md, cursor: 'pointer', lineHeight: 1 }}
            >✕</button>
          )}
        </div>
      </div>

      {Field({ label: 'Name' },
        <input type="text" value={item.name || ''} onChange={e => updateItem({ name: e.target.value })} style={inStyle} />,
      )}

      {(selectedType === 'stock' || selectedType === 'flow' || selectedType === 'auxiliary') &&
        Field({ label: 'Units' },
          <input type="text" value={item.units || ''} onChange={e => updateItem({ units: e.target.value })} style={inStyle} />,
        )}

      {selectedType === 'stock' && (
        <EquationEditor
          label="Initial Value" value={item.initialEquation}
          onChange={v => updateItem({ initialEquation: v })}
          variableNames={getVariableNames(model, 'stock-initial')}
          placeholder="e.g. 100"
        />
      )}

      {(selectedType === 'flow' || selectedType === 'auxiliary') && (
        <EquationEditor
          label="Equation" value={item.equation}
          onChange={v => updateItem({ equation: v })}
          variableNames={getVariableNames(model, selectedType === 'flow' ? 'flow' : 'auxiliary', selectedType === 'auxiliary' ? selectedId : null)}
        />
      )}

      {selectedType === 'stock' && Field({ label: '' },
        <label style={{ display: 'flex', alignItems: 'center', gap: t.space.xs, cursor: 'pointer', color: d.text, fontSize: t.fontSize.sm }}>
          <input type="checkbox" checked={!!item.nonNegative} onChange={e => updateItem({ nonNegative: e.target.checked })} />
          Non-negative
        </label>,
      )}

      {selectedType === 'flow' && (
        <div>
          {Field({ label: 'Source stock' },
            <select value={item.sourceStockId || ''} onChange={e => updateItem({ sourceStockId: e.target.value || null })} style={inStyle}>
              <option value="">Cloud ☁ (exogenous)</option>
              {(model.stocks || []).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>,
          )}
          {Field({ label: 'Dest stock' },
            <select value={item.destStockId || ''} onChange={e => updateItem({ destStockId: e.target.value || null })} style={inStyle}>
              <option value="">Cloud ☁ (exogenous)</option>
              {(model.stocks || []).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>,
          )}
        </div>
      )}

      {selectedType === 'constant' && (
        <div>
          {Field({ label: 'Units' }, <input type="text" value={item.units || ''} onChange={e => updateItem({ units: e.target.value })} style={inStyle} />)}
          {Field({ label: 'Value' }, <input type="number" step="any" value={item.value ?? ''} onChange={e => updateItem({ value: Number(e.target.value) })} style={inStyle} />)}
        </div>
      )}

      {/* Every stock/flow/auxiliary/constant row already carries a
          description field (set on creation in VisualDesigner.jsx's
          addNode) and it's editable from Define → the relevant tab
          (StocksTab.jsx etc.) — this was the one field missing from the
          canvas-side Inspector, unlike Name/Units/Equation/Value which are
          already editable here. Table functions and annotations have no
          description field in the data model, so this is intentionally
          gated to the same four types Define exposes it for. */}
      {(selectedType === 'stock' || selectedType === 'flow' || selectedType === 'auxiliary' || selectedType === 'constant') &&
        Field({ label: 'Description' },
          <textarea
            value={item.description || ''} rows={2} placeholder="Optional notes about this variable"
            onChange={e => updateItem({ description: e.target.value })}
            style={{ ...inStyle, resize: 'vertical' }}
          />,
        )}

      {selectedType === 'tableFunction' && (
        <div>
          {Field({ label: 'Input variable' },
            <select
              value={item.inputVariableId || ''}
              onChange={e => updateItem({ inputVariableId: e.target.value || null })}
              style={inStyle}
            >
              <option value="">Select…</option>
              {[...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])].map(v =>
                <option key={v.id} value={v.id}>{v.name}</option>,
              )}
            </select>,
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: t.space.sm, marginBottom: t.space.md }}>
            {Field({ label: 'Output units' }, <input type="text" value={item.outputUnits || ''} onChange={e => updateItem({ outputUnits: e.target.value })} style={inStyle} />)}
            {Field({ label: 'Interpolation' },
              <select
                value={item.interpolation || 'linear'}
                onChange={e => updateItem({ interpolation: e.target.value })}
                style={inStyle}
              >
                <option value="linear">Linear</option>
                <option value="discrete">Discrete</option>
              </select>,
            )}
          </div>
          {Field({ label: 'Data points' },
            <div style={{ maxHeight: '140px', overflowY: 'auto', border: `1px solid ${d.border}`, borderRadius: t.radius.sm }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: t.fontSize.xs }}>
                <thead>
                  <tr>
                    <th style={{ padding: '4px 6px', borderBottom: `1px solid ${d.border}`, textAlign: 'right', color: d.textMuted }}>X</th>
                    <th style={{ padding: '4px 6px', borderBottom: `1px solid ${d.border}`, textAlign: 'right', color: d.textMuted }}>Y</th>
                  </tr>
                </thead>
                <tbody>
                  {(item.xyData || []).map((row, i) =>
                    <tr key={i}>
                      <td style={{ padding: '2px 6px' }}>{row.x}</td>
                      <td style={{ padding: '2px 6px' }}>{row.y}</td>
                    </tr>,
                  )}
                </tbody>
              </table>
            </div>,
          )}
          {onSwitchToForms && (
            <button
              onClick={() => onSwitchToForms(selectedId)}
              style={{ marginTop: t.space.sm, width: '100%', padding: '7px 10px', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, color: d.accent, fontSize: t.fontSize.xs, cursor: 'pointer', fontWeight: t.fontWeight.medium }}
            >Edit in Define → Table Functions</button>
          )}
        </div>
      )}
    </div>
  );
}
