import { useMemo, useState } from 'react';
import { parseEquation, getReferencedVariables } from '../../engine/equations.js';
import { buildVariableIndex } from '../shared/equationCausalLinks.js';
import { backingStatus, STATUS_LABELS } from '../visual-designer/panels/EvidenceCoveragePanel.jsx';
import { updateVariableField } from './variableFieldUpdate.js';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';

// Plain-English type labels for the table's Type column — deliberately not
// NODE_LABELS.*.singular (which says "Flow"/"Constant"): this column reads
// as a spreadsheet, so it favors "Rate"/"Fixed value" wording that pairs
// with "Amount"/"Calculation" as a matched set of four.
const TYPE_LABEL = { stocks: 'Amount', flows: 'Rate', auxiliaries: 'Calculation', constants: 'Fixed value' };

// One config entry per variable kind this view lists — everything the row
// builder needs to read/write that kind without a switch per field.
const KIND_CONFIG = [
  { key: 'stocks', colorKey: 'sdStock', eqField: 'initialEquation', backingTargetType: 'stock' },
  { key: 'flows', colorKey: 'sdFlow', eqField: 'equation', backingTargetType: 'flow' },
  { key: 'auxiliaries', colorKey: 'sdAux', eqField: 'equation', backingTargetType: 'variable' },
  { key: 'constants', colorKey: 'sdConstant', eqField: null, backingTargetType: 'variable' },
];

function formulaText(item, cfg) {
  if (!cfg.eqField) {
    return item.value && typeof item.value === 'object' ? `${Object.keys(item.value).length} element(s)` : String(item.value ?? '');
  }
  return item[cfg.eqField] || '';
}

// Inputs are derived, never hand-entered: parse the same equation shown in
// the Formula/Value cell with the engine's own parser and walk the AST for
// variable references, same primitives syncCausalLinksForEquation uses to
// keep the canvas's causal links in sync. An unparseable equation (mid-edit
// elsewhere, corrupt import) contributes no inputs rather than guessing.
function computeInputs(index, ownerId, equationText) {
  if (!equationText || !equationText.trim()) return [];
  const allNames = new Set([...index.keys(), 'TIME', 'DATE']);
  const result = parseEquation(equationText, allNames);
  if (!result.ok) return [];
  const names = [];
  for (const name of getReferencedVariables(result.ast)) {
    if (name === 'TIME' || name === 'DATE') continue;
    const entry = index.get(name);
    if (!entry || entry.id === ownerId) continue;
    names.push(name);
  }
  return names.sort((a, b) => a.localeCompare(b));
}

function buildRows(model) {
  const index = buildVariableIndex(model);
  const backingLinks = model.backingLinks || [];
  const rows = [];
  for (const cfg of KIND_CONFIG) {
    for (const item of model[cfg.key] || []) {
      const text = formulaText(item, cfg);
      rows.push({
        id: item.id,
        key: cfg.key,
        colorKey: cfg.colorKey,
        name: item.name || '',
        typeLabel: TYPE_LABEL[cfg.key],
        inputs: cfg.eqField ? computeInputs(index, item.id, text) : [],
        formulaText: text,
        editable: cfg.eqField ? true : !item.subscript,
        status: backingStatus(backingLinks, cfg.backingTargetType, item.id),
      });
    }
  }
  return rows;
}

function sortValue(row, key) {
  if (key === 'type') return row.typeLabel;
  if (key === 'inputs') return row.inputs.join(', ');
  if (key === 'formula') return row.formulaText;
  if (key === 'documented') return STATUS_LABELS[row.status];
  return row.name;
}

function statusColor(d, status) {
  return status === 'unbacked' ? d.danger : status === 'evidenced' ? d.success : d.warning;
}

const COLUMNS = [
  { key: 'name', label: 'Name' },
  { key: 'type', label: 'Type' },
  { key: 'inputs', label: 'Inputs' },
  { key: 'formula', label: 'Formula / Value' },
  { key: 'documented', label: 'Documented' },
];

// Spreadsheet-style variable list — every stock/flow/auxiliary/constant in
// one sortable, filterable table, with the Formula/Value cell editable
// inline like a formula bar. This is Design's new default landing view;
// Draw (the canvas) stays a separate tab for structural/loop work. Commits
// go through updateVariableField, the exact same patch path Define's
// handleUpdate uses, so an edit here behaves identically (causal link sync
// included) to typing it into a Define card.
export default function TableTab({ model, onChange }) {
  const { C: d } = useTheme();
  const [nameFilter, setNameFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [sortKey, setSortKey] = useState('name');
  const [sortDir, setSortDir] = useState('asc');
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState('');

  const rows = useMemo(() => buildRows(model), [model]);

  const filtered = useMemo(() => {
    const lc = nameFilter.trim().toLowerCase();
    return rows.filter(r =>
      (!lc || r.name.toLowerCase().includes(lc)) &&
      (typeFilter === 'all' || r.key === typeFilter),
    );
  }, [rows, nameFilter, typeFilter]);

  const sorted = useMemo(() => {
    const copy = [...filtered];
    copy.sort((a, b) => {
      const cmp = String(sortValue(a, sortKey)).localeCompare(String(sortValue(b, sortKey)));
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [filtered, sortKey, sortDir]);

  function handleSort(key) {
    if (key === sortKey) setSortDir(dir => (dir === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir('asc'); }
  }

  function startEdit(row) {
    if (!row.editable) return;
    setEditingId(row.id);
    setEditValue(row.formulaText);
  }

  function commitEdit(row) {
    if (row.key === 'constants') {
      const num = Number(editValue);
      onChange(updateVariableField(model, row.key, row.id, { value: isNaN(num) ? 0 : num }));
    } else {
      const field = row.key === 'stocks' ? 'initialEquation' : 'equation';
      onChange(updateVariableField(model, row.key, row.id, { [field]: editValue }));
    }
    setEditingId(null);
  }

  function cancelEdit() { setEditingId(null); }

  const thStyle = {
    textAlign: 'left', padding: '8px 10px', borderBottom: `1px solid ${d.border}`,
    position: 'sticky', top: 0, background: d.surfaceAlt, color: d.text, fontWeight: t.fontWeight.semibold,
    fontSize: t.fontSize.xs, cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap',
  };
  const tdStyle = { padding: '7px 10px', borderBottom: `1px solid ${d.border}22`, color: d.text, fontSize: t.fontSize.sm, verticalAlign: 'top' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: d.bg }}>
      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', justifyContent: 'center' }}>
        <div style={{ width: '100%', maxWidth: '1100px', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: t.space.md, borderBottom: `1px solid ${d.border}22` }}>
            <div style={{ fontSize: '18px', fontWeight: 700, color: d.text }}>Table</div>
            <div style={{ fontSize: '12px', color: d.textMuted, marginTop: '2px' }}>{sorted.length} of {rows.length} variable{rows.length !== 1 ? 's' : ''}</div>
            <p style={{ margin: `${t.space.xs} 0 0`, fontSize: t.fontSize.xs, color: d.textMuted, lineHeight: 1.5, maxWidth: '640px' }}>
              Every Amount, Flow, Calculation, and Constant in one spreadsheet. Click a Formula/Value cell to edit it — the same change as editing it in Define.
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: t.space.sm, flexWrap: 'wrap' }}>
            <input
              type="text" value={nameFilter}
              onChange={e => setNameFilter(e.target.value)}
              placeholder="Filter by name…"
              style={{ flex: 1, minWidth: 140, background: 'transparent', border: `1px solid ${d.border}`, borderRadius: 4, color: d.text, fontSize: '11px', padding: '5px 8px', outline: 'none' }}
            />
            <select
              value={typeFilter} onChange={e => setTypeFilter(e.target.value)}
              style={{ background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: 4, color: d.text, fontSize: '11px', padding: '5px 8px' }}
            >
              <option value="all">All types</option>
              {KIND_CONFIG.map(cfg => <option key={cfg.key} value={cfg.key}>{TYPE_LABEL[cfg.key]}</option>)}
            </select>
          </div>

          <div style={{ padding: `0 ${t.space.md} ${t.space.md}` }}>
            {rows.length === 0 ? (
              <div style={{ background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.lg, padding: '40px 24px', textAlign: 'center', color: d.textMuted, fontSize: '13px' }}>
                No variables yet — add some in Define or Draw.
              </div>
            ) : (
              <div style={{ overflow: 'auto', border: `1px solid ${d.border}`, borderRadius: t.radius.md }}>
                <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                  <thead>
                    <tr>
                      {COLUMNS.map(col => (
                        <th key={col.key} style={thStyle} onClick={() => handleSort(col.key)}>
                          {col.label}{sortKey === col.key ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sorted.length === 0 && (
                      <tr><td colSpan={COLUMNS.length} style={{ ...tdStyle, textAlign: 'center', color: d.textMuted }}>Nothing matches these filters.</td></tr>
                    )}
                    {sorted.map(row => {
                      const color = d[row.colorKey]?.border || d.textMuted;
                      const isEditing = editingId === row.id;
                      return (
                        <tr key={`${row.key}:${row.id}`}>
                          <td style={{ ...tdStyle, borderLeft: `3px solid ${color}`, fontWeight: t.fontWeight.medium }}>{row.name}</td>
                          <td style={tdStyle}>
                            <span style={{ fontSize: '10px', fontWeight: 600, color, background: `${color}18`, border: `1px solid ${color}44`, borderRadius: 3, padding: '2px 7px', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                              {row.typeLabel}
                            </span>
                          </td>
                          <td style={{ ...tdStyle, color: d.textMuted, fontFamily: t.fontMono, fontSize: t.fontSize.xs }}>
                            {row.inputs.length > 0 ? row.inputs.join(', ') : '—'}
                          </td>
                          <td style={{ ...tdStyle, fontFamily: t.fontMono, fontSize: t.fontSize.xs, cursor: row.editable ? 'text' : 'default', minWidth: 180 }}
                            onClick={() => !isEditing && startEdit(row)}
                          >
                            {isEditing ? (
                              <input
                                type="text" autoFocus value={editValue}
                                onChange={e => setEditValue(e.target.value)}
                                onBlur={() => commitEdit(row)}
                                onKeyDown={e => {
                                  if (e.key === 'Enter') { e.preventDefault(); commitEdit(row); }
                                  else if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
                                }}
                                style={{ width: '100%', boxSizing: 'border-box', padding: '4px 6px', border: `1px solid ${d.accent}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontFamily: t.fontMono, fontSize: t.fontSize.xs, outline: 'none' }}
                              />
                            ) : (
                              <span title={row.editable ? 'Click to edit' : 'Edit per-element values in Define'} style={{ color: row.formulaText ? d.text : d.textMuted }}>
                                {row.formulaText || '—'}
                              </span>
                            )}
                          </td>
                          <td style={tdStyle}>
                            <span style={{ fontSize: '10px', fontWeight: t.fontWeight.bold, color: statusColor(d, row.status) }}>{STATUS_LABELS[row.status]}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
