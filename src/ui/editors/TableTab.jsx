import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import EquationEditor from '../shared/EquationEditor.jsx';
import { getVariableNames } from './variableNames.js';
import { parseEquation, getReferencedVariables } from '../../engine/equations.js';
import { buildVariableIndex } from '../shared/equationCausalLinks.js';
import { updateVariableField } from './variableFieldUpdate.js';
import { planVariableDelete, isNameTaken } from '../../engine/variableUsage.js';
import ConfirmDeleteDialog from '../shared/ConfirmDeleteDialog.jsx';
import { createVariable, VARIABLE_LIST_KEY } from '../shared/variableFactory.js';
import { resolveNodesDelete } from '../visual-designer/VisualDesigner.jsx';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { IconTrash, IconDownload, IconClipboard, IconFile, IconSearch, IconPencil } from '../shared/Icon.jsx';
import { useMediaQuery } from '../shared/useMediaQuery.js';
import { hasSubscripts } from '../../engine/subscriptUtils.js';
import { downloadText } from '../shared/downloadText.js';
import { buildDefinitionsCsv } from '../../reports/csvExport.js';
import { importDefinitionsCsv } from './definitionsCsvImport.js';
import { NODE_LABELS } from '../../shared/nodeLabels.js';

// Type labels for the table's group headers and type filter — derived from
// NODE_LABELS (single source of truth) rather than a hand-duplicated map,
// so this table can't drift out of sync with the rest of the app's
// terminology the way it once did.
const TYPE_LABEL = {
  stocks: NODE_LABELS.stock.singular, flows: NODE_LABELS.flow.singular,
  auxiliaries: NODE_LABELS.auxiliary.singular, constants: NODE_LABELS.constant.singular,
};

// Kinds exposed by the table's own "+ Add" menu. TableFunctions are not shown
// in the table, so they aren't listed here — use Define or Draw to add one.
const ADD_KINDS = [
  { key: 'stocks', kind: 'stock', label: TYPE_LABEL.stocks },
  { key: 'flows', kind: 'flow', label: TYPE_LABEL.flows },
  { key: 'auxiliaries', kind: 'auxiliary', label: TYPE_LABEL.auxiliaries },
  { key: 'constants', kind: 'constant', label: TYPE_LABEL.constants },
];

let _idCounter = 0;
function uid(prefix) { return `${prefix}_${Date.now()}_${(_idCounter++).toString(36)}`; }

function autoPosition(kind, index) {
  const p = {
    stock: { y: 220, xBase: 100, xStep: 220 },
    flow: { y: 220, xBase: 220, xStep: 220 },
    auxiliary: { y: 420, xBase: 100, xStep: 180 },
    constant: { y: 560, xBase: 100, xStep: 180 },
  }[kind] || { y: 300, xBase: 100, xStep: 180 };
  return { x: p.xBase + index * p.xStep, y: p.y };
}

// One config entry per variable kind this view lists — everything the row
// builder needs to read/write that kind without a switch per field. Order
// here is also the fixed group order the table renders sections in.
const KIND_CONFIG = [
  { key: 'stocks', colorKey: 'sdStock', eqField: 'initialEquation' },
  { key: 'flows', colorKey: 'sdFlow', eqField: 'equation' },
  { key: 'auxiliaries', colorKey: 'sdAux', eqField: 'equation' },
  { key: 'constants', colorKey: 'sdConstant', eqField: null },
];

function formulaText(item, cfg) {
  if (!cfg.eqField) {
    return item.value && typeof item.value === 'object' ? `${Object.keys(item.value).length} element(s)` : String(item.value ?? '');
  }
  return item[cfg.eqField] || '';
}

// Dependents are derived, never hand-entered — a variable's Formula/Initial
// equation IS its dependency list, stocks included: a stock's
// initialEquation is parsed the same way a flow's or auxiliary's equation
// is, via the engine's own parser (same primitives
// syncCausalLinksForEquation uses). Constants have no eqField, so they're
// always empty here (see buildRows). This is deliberately just the
// equation graph — the physical flow topology that drives a Stock over
// time lives in its own Inflows/Outflows column (computeStockFlows below),
// not mixed in here.
function computeFormulaInputs(index, ownerId, equationText) {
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

// A Stock's Inflows/Outflows are the Flows piped into/out of it
// (sourceStockId/destStockId) — pure topology, independent of what its
// initialEquation says. Split by direction so "In:"/"Out:" reads clearly,
// rather than one merged alphabetical list.
function computeStockFlows(model, stockId) {
  const inflows = (model.flows || [])
    .filter(f => f.destStockId === stockId)
    .map(f => f.name)
    .sort((a, b) => a.localeCompare(b));
  const outflows = (model.flows || [])
    .filter(f => f.sourceStockId === stockId)
    .map(f => f.name)
    .sort((a, b) => a.localeCompare(b));
  return { inflows, outflows };
}

function formatStockFlows(inflows, outflows) {
  const parts = [];
  if (inflows.length) parts.push(`In: ${inflows.join(', ')}`);
  if (outflows.length) parts.push(`Out: ${outflows.join(', ')}`);
  return parts.length ? parts.join(' · ') : '—';
}

// Influences are the mirror of Dependents — "what this affects" rather than
// "what this depends on" (the same precedents/dependents split spreadsheet
// tools like Excel draw). This inverts the Dependents graph every row
// already has: if B lists A as a Dependent, A lists B as an Influence.
// buildRows unions in one more edge on top of this — a flow always
// influences the stock(s) its pipe touches, which has no equation
// reference to invert in the first place.
function invertDependentsToInfluences(rows) {
  const influencesByName = new Map(rows.map(r => [r.name, new Set()]));
  for (const row of rows) {
    for (const depName of row.dependents) {
      if (!influencesByName.has(depName)) influencesByName.set(depName, new Set());
      influencesByName.get(depName).add(row.name);
    }
  }
  return influencesByName;
}

function buildRows(model) {
  const index = buildVariableIndex(model);
  const rows = [];
  for (const cfg of KIND_CONFIG) {
    for (const item of model[cfg.key] || []) {
      const text = formulaText(item, cfg);
      const dependents = cfg.eqField ? computeFormulaInputs(index, item.id, text) : [];
      const { inflows, outflows } = cfg.key === 'stocks'
        ? computeStockFlows(model, item.id)
        : { inflows: [], outflows: [] };
      rows.push({
        id: item.id,
        key: cfg.key,
        colorKey: cfg.colorKey,
        name: item.name || '',
        typeLabel: TYPE_LABEL[cfg.key],
        dependents,
        inflows,
        outflows,
        formulaText: text,
        editable: cfg.eqField ? true : !hasSubscripts(item),
        units: item.units,
        description: item.description,
        // min/max aren't shown as columns in this desktop table (only in
        // Define's forms) but are exported by the CSV button below —
        // they're simply undefined on stocks/flows/auxiliaries, which
        // have no such fields at all.
        min: item.min,
        max: item.max,
      });
    }
  }
  const influencesByName = invertDependentsToInfluences(rows);
  // A flow always influences the stock(s) its pipe touches, even if that
  // stock's initialEquation never names the flow — this edge is added
  // directly (flow -> stock), not through the equation-graph inversion
  // above, since there's no equation reference to invert in the first
  // place. Set-based, so it can't double-count a flow whose own equation
  // already happens to name its connected stock.
  for (const item of model.flows || []) {
    const set = influencesByName.get(item.name) || new Set();
    influencesByName.set(item.name, set);
    if (item.sourceStockId) {
      const stock = (model.stocks || []).find(s => s.id === item.sourceStockId);
      if (stock?.name) set.add(stock.name);
    }
    if (item.destStockId) {
      const stock = (model.stocks || []).find(s => s.id === item.destStockId);
      if (stock?.name) set.add(stock.name);
    }
  }
  for (const row of rows) {
    row.influences = [...(influencesByName.get(row.name) || [])].sort((a, b) => a.localeCompare(b));
  }
  return rows;
}

function sortValue(row, key) {
  if (key === 'dependents') return row.dependents.join(', ');
  if (key === 'influences') return row.influences.join(', ');
  if (key === 'flows') return [...row.inflows, ...row.outflows].join(', ');
  if (key === 'formula') return row.formulaText;
  if (key === 'units') return row.units || '';
  if (key === 'description') return row.description || '';
  return row.name;
}

// Column order — the Name column comes first and is frozen (sticky) so it
// stays visible while the rest of the table scrolls horizontally. Each row
// carries its type badge (Stock/Flow/Auxiliary/Constant) inline in that
// same sticky Name column, next to the variable name — the group headers also
// label the type, but the per-row badge rides along with the frozen column so
// it never scrolls out of view on long rows.
const COLUMNS = [
  { key: 'name', label: 'Name' },
  { key: 'formula', label: 'Formula / Initial' },
  { key: 'units', label: 'Units' },
  { key: 'description', label: 'Description' },
  { key: 'flows', label: 'Inflows / Outflows', title: 'Flows piped into/out of this Stock' },
  { key: 'influences', label: 'Influences (Outputs)', title: 'What this affects — by equation or by flow connection' },
  { key: 'dependents', label: 'Dependents (Inputs)', title: 'What this equation references' },
];

// Starting widths for the resizable columns (px). Kept in component state so
// a user's drag adjustments survive re-renders, but aren't persisted to the
// model. table-layout:fixed only honors <col> widths as literal pixel
// values when the <table> itself has an explicit pixel width — with
// width:auto (what this used to be, on the theory that "the leftover space
// gets distributed so the table fills the viewport") the browser instead
// stretches the table to its container and scales every column
// PROPORTIONALLY to fill it, discarding the literal px values entirely. In
// practice that meant dragging a column wider visibly shrank every other
// column to compensate, diluting (often to the point of imperceptible) the
// very drag that just happened — the resize grip appeared to do nothing.
// The table's width is now set explicitly to the sum of colWidths (see
// render below) so a resize changes exactly the dragged column and nothing
// else; the tradeoff is the table can now render narrower than a wide
// panel (blank space to the right) instead of always stretching to fill
// it — the same tradeoff every resizable-column table (spreadsheets,
// AG-Grid, etc.) makes, and the only way literal widths and working resize
// coexist.
// Mobile gets narrower defaults so the table fits small viewports and only
// requires a light horizontal scroll; the resize grip is also hidden there
// because it would intercept touch scrolls on the header row.
const DEFAULT_COL_WIDTHS = { name: 260, formula: 300, units: 90, description: 240, flows: 180, influences: 240, dependents: 240 };
const MOBILE_COL_WIDTHS = { name: 170, formula: 260, units: 70, description: 180, flows: 130, influences: 160, dependents: 160 };
const MIN_COL_WIDTH = 80;
const MAX_COL_WIDTH = 900;
function getDefaultWidths(isMobile) { return isMobile ? { ...MOBILE_COL_WIDTHS } : { ...DEFAULT_COL_WIDTHS }; }

// The Formula/Value cell — plain text until clicked, then swaps in the
// exact same editing surface Define uses for that field: EquationEditor
// (with its live parse validation, autocomplete, insert menus) for
// stocks/flows/auxiliaries, a plain number input for constants.
//
// Editing is staged, Excel-style — nothing touches the model until it's
// committed, so a partially-typed formula can't rewrite causal links or
// spray validator warnings on every keystroke. The "=" prefix is Formula
// Mode, a visual cue that the cell is staged (and a signal for the table's
// autocomplete that the text is being edited); it's stripped again on commit.
//   Enter      commit and close
//   Tab        commit and move to the next editable cell
//   Shift+Tab  commit and move to the previous editable cell
//   Escape     discard the staged text and close
//   F2         (from a focused cell) start editing
// Clicking away behaves like Escape — the draft is discarded, never applied.
// Constants stay live-committing (there's no formula to stage), but inherit
// the same Tab-move / Escape-close behaviour.
function FormulaCell({ row, model, onChange, isEditing, onStartEdit, onStopEdit, onMove }) {
  const { C: d } = useTheme();
  const wrapRef = useRef(null);
  const [staged, setStaged] = useState('');
  // Constants have no formula field at all — they live-commit `.value` on
  // every keystroke via their own <input onChange> below, never through
  // `staged`. `field` is null for them on purpose, so commitRef/
  // commitAndMoveRef (below) know there's nothing to stage-and-write.
  const field = row.key === 'stocks' ? 'initialEquation' : row.key === 'constants' ? null : 'equation';
  // A constant's raw, exactly-as-typed input text — see the input's own
  // comment below for why this can't just be row.formulaText (a
  // String(model value) round-trip).
  const [constantText, setConstantText] = useState('');

  // The document-level listeners below are registered once per edit session;
  // refs keep them calling the latest staged/model/row values.
  const stopRef = useRef(onStopEdit);
  stopRef.current = onStopEdit;
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const commitRef = useRef(() => {});
  commitRef.current = () => {
    if (field) {
      const text = (staged || '').replace(/^=/, '');
      if (text !== row.formulaText) {
        onChange(updateVariableField(model, row.key, row.id, { [field]: text }));
      }
    }
    stopRef.current();
  };
  const commitAndMoveRef = useRef(() => {});
  commitAndMoveRef.current = (dir) => {
    // A constant's `staged` text is frozen at whatever it was when editing
    // started (see the isEditing effect below) — its live `.value` commits
    // bypass `staged` entirely. Writing it back here would always look
    // "changed" relative to the now-current row.formulaText and inject a
    // stale, spurious `equation` field onto an object that's never supposed
    // to have one. Constants just move; there's nothing staged to commit.
    if (field) {
      const text = (staged || '').replace(/^=/, '');
      if (text !== row.formulaText) {
        onChange(updateVariableField(model, row.key, row.id, { [field]: text }));
      }
    }
    moveRef.current(dir);
  };

  // Entering edit mode restarts the session from the committed value — the
  // "=" prefix marks it as Formula Mode. (A stop→start cycle on the same row
  // must not resurrect a stale draft from the previous session.)
  useEffect(() => {
    if (!isEditing) return;
    if (row.key === 'constants') setConstantText(row.formulaText);
    else setStaged('=' + row.formulaText);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditing]);

  useEffect(() => {
    if (!isEditing) return;
    function onDocClick(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) stopRef.current();
    }
    function onDocKeyDown(e) {
      if (e.key === 'Escape') {
        stopRef.current();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        commitAndMoveRef.current(e.shiftKey ? -1 : 1);
      } else if (e.key === 'Enter' && row.key !== 'constants') {
        e.preventDefault();
        e.stopPropagation();
        commitRef.current();
      }
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onDocKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onDocKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditing]);

  if (!row.editable) {
    return <span title="Edit per-element values in Define" style={{ color: d.textMuted }}>{row.formulaText || '—'}</span>;
  }

  if (!isEditing) {
    return (
      <span
        tabIndex={0}
        onClick={onStartEdit}
        onKeyDown={e => { if (e.key === 'F2') { e.preventDefault(); onStartEdit(); } }}
        title="Click to edit"
        style={{ cursor: 'text', display: 'block', color: row.formulaText ? d.text : d.textMuted }}
      >
        {row.formulaText || '—'}
      </span>
    );
  }

  if (row.key === 'constants') {
    return (
      <input
        ref={wrapRef} type="text" inputMode="decimal" autoFocus value={constantText}
        // type="text" + inputMode="decimal", not type="number": a native
        // number input sanitizes its OWN value the moment it's set
        // programmatically (which is exactly what happens on every
        // controlled-component re-render) to whatever the browser
        // considers a complete, valid floating-point number -- an
        // in-progress "-" or a trailing "." (both incomplete, both needed
        // mid-entry to reach a negative or non-integer value) get silently
        // discarded right back down to "", regardless of anything this
        // component does. Plain text has no such sanitization, so
        // constantText (kept local, not derived from row.formulaText /
        // String(model value) -- see its own declaration above) survives
        // every keystroke untouched; inputMode="decimal" still gets mobile
        // browsers to show a numeric-with-decimal-point keyboard. Still
        // live-commits on every keystroke (no formula to stage, see field
        // above) whenever the typed text is a complete finite number; an
        // in-progress "-", "3.", or "" is left displayed as-is and simply
        // not written to the model yet.
        onChange={e => {
          const text = e.target.value;
          setConstantText(text);
          const n = Number(text);
          if (text.trim() !== '' && Number.isFinite(n)) {
            onChange(updateVariableField(model, row.key, row.id, { value: n }));
          }
        }}
        onKeyDown={e => { if (e.key === 'Enter') onStopEdit(); }}
        style={{ width: '100%', boxSizing: 'border-box', padding: '6px 8px', border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.base }}
      />
    );
  }

  const context = row.key === 'stocks' ? 'stock-initial' : row.key === 'flows' ? 'flow' : 'auxiliary';
  return (
    <div ref={wrapRef} style={{ minWidth: 280 }}>
      <EquationEditor
        value={staged}
        onChange={setStaged}
        variableNames={getVariableNames(model, context, row.id)}
        model={model}
        placeholder="Enter equation…"
        autoFocus
      />
    </div>
  );
}

// The Name cell — plain text until clicked (or F2 from a focused cell),
// same entry-point convention as FormulaCell just below, but a plain
// single-line text input rather than a staged equation editor: there's no
// "Formula Mode" prefix to strip, and unlike a formula, a half-typed name
// is safe to commit as-is (renameVariableEverywhere just updates one
// string), so this commits on blur rather than discarding the draft the
// way FormulaCell's click-away does.
//   Enter    commit and close
//   Escape   discard the draft and revert to the committed name
//   blur     commit (clicking/tabbing away is not treated as cancel)
//   F2       (from a focused cell) start editing
// An empty name is rejected (updateVariableField's rename path silently
// no-ops on one) — reverts to the last committed name with an inline error,
// same guard MobileCard's commitName already uses. A name that collides
// with another existing variable is rejected the same way — see
// variableUsage.js's isNameTaken/renameVariableEverywhere for why a
// colliding rename must never be written through silently.
function NameCell({ row, model, onChange, isEditing, onStartEdit, onStopEdit }) {
  const { C: d } = useTheme();
  const [draft, setDraft] = useState(row.name);
  const [error, setError] = useState(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (isEditing) { setDraft(row.name); setError(null); }
  }, [isEditing]); // eslint-disable-line react-hooks/exhaustive-deps

  function commit() {
    if (draft.trim() === '') {
      setError(`Name can't be empty — reverted to "${row.name}".`);
      setDraft(row.name);
      return;
    }
    if (draft !== row.name && isNameTaken(model, draft, row.id)) {
      setError(`"${draft}" is already used by another variable — reverted to "${row.name}".`);
      setDraft(row.name);
      return;
    }
    setError(null);
    if (draft !== row.name) onChange(updateVariableField(model, row.key, row.id, { name: draft }));
    onStopEdit();
  }

  function cancel() {
    setError(null);
    setDraft(row.name);
    onStopEdit();
  }

  if (!isEditing) {
    return (
      <span
        tabIndex={0}
        onClick={onStartEdit}
        onKeyDown={e => { if (e.key === 'F2') { e.preventDefault(); onStartEdit(); } }}
        title="Click to rename"
        style={{ cursor: 'text', overflow: 'hidden', textOverflow: 'ellipsis', flex: 1 }}
      >
        {row.name}
      </span>
    );
  }

  return (
    <span style={{ flex: 1, minWidth: 0 }}>
      <input
        ref={inputRef} type="text" autoFocus value={draft} aria-label="Name" aria-invalid={error ? true : undefined}
        onChange={e => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); commit(); }
          else if (e.key === 'Escape') { e.preventDefault(); cancel(); }
        }}
        style={{ width: '100%', boxSizing: 'border-box', padding: '3px 6px', border: `1px solid ${error ? d.danger : d.accent}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm, fontWeight: t.fontWeight.medium }}
      />
      {error && (
        <div style={{ position: 'absolute', marginTop: 2, fontSize: t.fontSize.xs, color: d.danger, background: d.surface, padding: '2px 6px', borderRadius: t.radius.sm, boxShadow: t.shadow.sm, whiteSpace: 'nowrap', zIndex: t.zIndex.dropdown }}>
          {error}
        </div>
      )}
    </span>
  );
}

// The Units / Description cells — same click-or-F2-to-edit entry
// convention as NameCell above, but with none of its rename plumbing: an
// empty value is legal (these are optional annotations, not identifiers),
// there's no collision to check, and the commit is a plain single-field
// patch through updateVariableField — the same path MobileCard's own
// Units/Description inputs already use. Reads the CURRENT value straight
// from the model (not the row snapshot) the same way MobileCard does, so
// the display can never lag a just-committed edit. `multiline` swaps the
// input for a small textarea (Description): Enter inserts a newline
// there, so commit is blur-only in that mode; Escape always reverts.
function TextCell({ row, field, label, model, onChange, multiline = false }) {
  const { C: d } = useTheme();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const value = model[row.key]?.find(i => i.id === row.id)?.[field] || '';

  function start() { setDraft(value); setEditing(true); }
  function commit() {
    if (draft !== value) onChange(updateVariableField(model, row.key, row.id, { [field]: draft }));
    setEditing(false);
  }
  function cancel() { setEditing(false); }

  if (!editing) {
    return (
      <span
        tabIndex={0}
        onClick={start}
        onKeyDown={e => { if (e.key === 'F2') { e.preventDefault(); start(); } }}
        title="Click to edit"
        aria-label={`${label} for ${row.name}`}
        style={{ cursor: 'text', display: 'block', minHeight: 18, color: d.textMuted, fontSize: t.fontSize.xs }}
      >{value || '—'}</span>
    );
  }

  const inputStyle = {
    width: '100%', boxSizing: 'border-box', padding: '3px 6px',
    border: `1px solid ${d.accent}`, borderRadius: t.radius.sm,
    background: d.inputBg, color: d.text, fontSize: t.fontSize.xs,
  };
  if (multiline) {
    return (
      <textarea
        autoFocus rows={2} value={draft} aria-label={`${label} for ${row.name}`}
        onChange={e => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); cancel(); } }}
        style={{ ...inputStyle, resize: 'vertical' }}
      />
    );
  }
  return (
    <input
      type="text" autoFocus value={draft} aria-label={`${label} for ${row.name}`}
      onChange={e => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={e => {
        if (e.key === 'Enter') { e.preventDefault(); commit(); }
        else if (e.key === 'Escape') { e.preventDefault(); cancel(); }
      }}
      style={inputStyle}
    />
  );
}

// A single collapsible card for the mobile view. Header shows type, name,
// and formula/value at a glance; expanding reveals editable fields plus the
// static inputs/outputs/evidence metadata.
function MobileCard({ row, model, onChange, expanded, onToggle, editingId, setEditingId, onMove, onDelete, onFocus, onFocusDefine }) {
  const { C: d } = useTheme();
  const color = d[row.colorKey]?.border || d.textMuted;
  const isEditing = editingId === row.id;
  const [draftName, setDraftName] = useState(row.name);
  const [nameFocused, setNameFocused] = useState(false);
  const [nameError, setNameError] = useState(null);

  function updateField(patch) {
    onChange(updateVariableField(model, row.key, row.id, patch));
  }

  function commitName() {
    setNameFocused(false);
    if (draftName.trim() === '') {
      // updateVariableField routes a name patch through renameVariableEverywhere,
      // which silently no-ops on an empty name — without this check the field
      // just reverts to row.name with zero indication anything was rejected.
      setNameError(`Name can't be empty — reverted to "${row.name}".`);
      setDraftName(row.name);
      return;
    }
    if (draftName !== row.name && isNameTaken(model, draftName, row.id)) {
      // Same no-op-on-collision guard — see variableUsage.js's isNameTaken/
      // renameVariableEverywhere for why this must be rejected up front
      // rather than silently written through.
      setNameError(`"${draftName}" is already used by another variable — reverted to "${row.name}".`);
      setDraftName(row.name);
      return;
    }
    setNameError(null);
    if (draftName !== row.name) updateField({ name: draftName });
  }

  const header = (
    <button
      onClick={onToggle}
      aria-label={expanded ? `Collapse ${row.name}` : `Expand ${row.name}`}
      aria-expanded={expanded}
      style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: t.space.sm,
        padding: `${t.space.md} ${t.space.lg}`, background: d.surface,
        border: 'none', borderBottom: expanded ? `1px solid ${d.border}` : 'none',
        cursor: 'pointer', textAlign: 'left',
      }}
    >
      <span style={{
        flexShrink: 0, fontSize: '10px', fontWeight: t.fontWeight.bold,
        color, background: `${color}18`, border: `1px solid ${color}44`,
        borderRadius: t.radius.sm, padding: '2px 7px', letterSpacing: '0.05em', textTransform: 'uppercase',
      }}>{row.typeLabel}</span>
      <span style={{ flex: 1, minWidth: 0, fontWeight: t.fontWeight.semibold, color: d.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.name}</span>
      <span style={{ flexShrink: 1, maxWidth: '40%', color: d.textMuted, fontFamily: t.fontMono, fontSize: t.fontSize.xs, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {row.formulaText || '—'}
      </span>
      <span style={{ flexShrink: 0, fontSize: '10px', color: d.textMuted, width: 14, textAlign: 'center' }}>{expanded ? '▾' : '▸'}</span>
    </button>
  );

  if (!expanded) return header;

  const hasUnits = row.key === 'stocks' || row.key === 'flows' || row.key === 'auxiliaries' || row.key === 'constants';
  const hasDescription = true; // every kind, including constants, has a description field

  return (
    <div style={{ background: d.surface, borderBottom: `1px solid ${d.border}` }}>
      {header}
      <div style={{ padding: `${t.space.md} ${t.space.lg} ${t.space.lg}` }}>
        <MobileField label="Name">
          <input
            type="text" value={nameFocused ? draftName : row.name} aria-label="Name"
            aria-invalid={nameError ? true : undefined}
            onFocus={() => { setDraftName(row.name); setNameFocused(true); setNameError(null); }}
            onChange={e => setDraftName(e.target.value)}
            onBlur={commitName}
            onKeyDown={e => { if (e.key === 'Enter') commitName(); }}
            style={{ width: '100%', boxSizing: 'border-box', padding: '6px 8px', border: `1px solid ${nameError ? d.danger : d.inputBorder}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm }}
          />
          {nameError && (
            <div style={{ fontSize: t.fontSize.xs, color: d.danger, marginTop: 4 }}>
              {nameError}
            </div>
          )}
        </MobileField>

        <MobileField label={row.key === 'constants' ? 'Value' : 'Formula / Initial'}>
          <div aria-label={row.key === 'constants' ? 'Value' : 'Formula / Initial'}>
            <FormulaCell
              row={row} model={model} onChange={onChange}
              isEditing={isEditing}
              onStartEdit={() => setEditingId(row.id)}
              onStopEdit={() => setEditingId(null)}
              onMove={onMove}
            />
          </div>
        </MobileField>

        {hasUnits && (
          <MobileField label="Units">
            <input
              type="text" value={model[row.key]?.find(i => i.id === row.id)?.units || ''} aria-label="Units"
              onChange={e => updateField({ units: e.target.value })}
              style={{ width: '100%', boxSizing: 'border-box', padding: '6px 8px', border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm }}
            />
          </MobileField>
        )}

        {hasDescription && (
          <MobileField label="Description">
            <textarea
              value={model[row.key]?.find(i => i.id === row.id)?.description || ''} aria-label="Description"
              onChange={e => updateField({ description: e.target.value })}
              rows={3}
              style={{ width: '100%', boxSizing: 'border-box', padding: '6px 8px', border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm, background: d.inputBg, color: d.text, fontSize: t.fontSize.sm, resize: 'vertical' }}
            />
          </MobileField>
        )}

        <MobileField label="Inflows / Outflows">
          {row.key === 'stocks' && (row.inflows.length > 0 || row.outflows.length > 0) ? (
            <span style={{ fontSize: t.fontSize.xs, color: d.textMuted, fontFamily: t.fontMono }}>{formatStockFlows(row.inflows, row.outflows)}</span>
          ) : <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>—</span>}
        </MobileField>

        <MobileField label="Influences (Outputs)">
          {row.influences.length > 0 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: t.space.xs }}>
              {row.influences.map(name => <span key={name} style={{ fontSize: t.fontSize.xs, color: d.textMuted, fontFamily: t.fontMono, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: '2px 6px' }}>{name}</span>)}
            </div>
          ) : <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>—</span>}
        </MobileField>

        <MobileField label="Dependents (Inputs)">
          {row.dependents.length > 0 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: t.space.xs }}>
              {row.dependents.map(name => <span key={name} style={{ fontSize: t.fontSize.xs, color: d.textMuted, fontFamily: t.fontMono, background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.sm, padding: '2px 6px' }}>{name}</span>)}
            </div>
          ) : <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>—</span>}
        </MobileField>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: t.space.sm, marginTop: t.space.sm }}>
          {onFocus && (
            <button
              onClick={onFocus}
              aria-label={`Show ${row.name} on canvas`}
              style={{ padding: '6px 12px', display: 'flex', alignItems: 'center', gap: '5px', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, color: d.text, fontSize: '12px', cursor: 'pointer' }}
            ><IconSearch size={13} />Show on canvas</button>
          )}
          {onFocusDefine && (
            <button
              onClick={onFocusDefine}
              aria-label={`Edit ${row.name} in Define`}
              style={{ padding: '6px 12px', display: 'flex', alignItems: 'center', gap: '5px', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, color: d.text, fontSize: '12px', cursor: 'pointer' }}
            ><IconPencil size={13} />Edit in Define</button>
          )}
          <button
            onClick={onDelete}
            aria-label={`Delete ${row.name}`}
            style={{ padding: '6px 12px', display: 'flex', alignItems: 'center', gap: '5px', background: d.danger + '14', border: `1px solid ${d.danger}44`, borderRadius: t.radius.sm, color: d.danger, fontSize: '12px', cursor: 'pointer' }}
          ><IconTrash size={13} />Delete</button>
        </div>
      </div>
    </div>
  );
}

function MobileField({ label, children }) {
  const { C: d } = useTheme();
  return (
    <div style={{ marginBottom: t.space.md }}>
      <div style={{ fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted, marginBottom: t.space.xs, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</div>
      {children}
    </div>
  );
}

// Spreadsheet-style variable list — every stock/flow/auxiliary/constant,
// grouped into collapsible sections by Type, with the Formula/Value cell
// editable inline exactly like Define. This is Design's new default
// landing view; Draw (the canvas) stays a separate tab for structural/loop
// work. Commits go through updateVariableField, the exact same patch path
// Define's handleUpdate uses, so an edit here behaves identically (causal
// link sync included) to typing it into a Define card.
export default function TableTab({ model, onChange, onFocusVariable, onFocusVariableInDefine }) {
  const { C: d } = useTheme();
  const isMobile = useMediaQuery(`(max-width: ${t.breakpoints.mobile}px)`);
  const [nameFilter, setNameFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [sortKey, setSortKey] = useState('name');
  const [sortDir, setSortDir] = useState('asc');
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [editingId, setEditingId] = useState(null);
  const [editingNameId, setEditingNameId] = useState(null); // desktop table's Name cell — independent of editingId (Formula/Value)
  const [expandedId, setExpandedId] = useState(null);
  const [colWidths, setColWidths] = useState(() => getDefaultWidths(isMobile));
  const [hoverCol, setHoverCol] = useState(null); // column whose resize grip is hovered
  const [draggingCol, setDraggingCol] = useState(null); // column currently being resized
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null); // { ids, items, summary } | null
  const [importSummary, setImportSummary] = useState(null); // { ok, text } | null -- result of the last CSV import
  const [copied, setCopied] = useState(false); // brief "Copied!" confirmation after the clipboard button
  const dragRef = useRef(null); // active column-resize drag: { key, startX, startWidth, moved }
  const suppressSortRef = useRef(false); // set after a drag so the header click doesn't sort
  const addBtnRef = useRef(null);
  const importInputRef = useRef(null);

  const rows = useMemo(() => buildRows(model), [model]);
  // Sum of colWidths, given to <table>'s own width below — see the
  // DEFAULT_COL_WIDTHS comment for why table-layout:fixed needs this to
  // treat column widths as literal instead of proportionally redistributing
  // them (which is what silently made resize not work before this).
  const totalColWidth = useMemo(() => Object.values(colWidths).reduce((a, b) => a + b, 0), [colWidths]);

  // Re-apply default widths when the viewport crosses the mobile breakpoint
  // so a phone in portrait starts from the compact layout rather than
  // inheriting desktop-sized columns.
  useEffect(() => {
    setColWidths(getDefaultWidths(isMobile));
  }, [isMobile]);

  // Close the + Add dropdown when clicking outside of it.
  useEffect(() => {
    if (!addMenuOpen) return;
    function onClick(e) {
      if (addBtnRef.current && !addBtnRef.current.contains(e.target)) setAddMenuOpen(false);
    }
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [addMenuOpen]);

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

  // Fixed KIND_CONFIG order (Stocks, Flows, Auxiliaries, Constants) —
  // the type axis is the grouping structure itself, not a sortable column.
  // Groups with nothing left after filtering are dropped entirely rather
  // than shown empty.
  const groups = useMemo(() => {
    const byKey = new Map(KIND_CONFIG.map(cfg => [cfg.key, []]));
    for (const row of sorted) byKey.get(row.key).push(row);
    return KIND_CONFIG.map(cfg => ({ key: cfg.key, rows: byKey.get(cfg.key) })).filter(g => g.rows.length > 0);
  }, [sorted]);

  function handleSort(key) {
    if (suppressSortRef.current) return;
    if (key === sortKey) setSortDir(dir => (dir === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir('asc'); }
  }

  function toggleGroup(key) {
    setCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  // Tab / Shift+Tab navigation: move the edit session to the next (previous)
  // editable row, wrapping around the list spreadsheet-style. Non-editable
  // rows (subscripted constants, which can't be edited inline) are skipped.
  function moveEdit(dir) {
    const editable = rows.filter(r => r.editable);
    if (editable.length === 0) { setEditingId(null); return; }
    const idx = editable.findIndex(r => r.id === editingId);
    const next = editable[(idx + dir + editable.length) % editable.length];
    setEditingId(next ? next.id : null);
  }

  function addVariable(kind) {
    const listKey = VARIABLE_LIST_KEY[kind];
    const existing = model[listKey] || [];
    const n = existing.length;
    const id = uid(kind[0]);
    const variable = createVariable(kind, id, n);
    let updated = { ...model, [listKey]: [...existing, variable] };
    updated.graph = { ...(updated.graph || {}), nodes: { ...(updated.graph?.nodes || {}), [id]: autoPosition(kind, n) } };
    onChange(updated);
    setAddMenuOpen(false);
  }

  function tryDeleteVariable(row) {
    const { items, summary } = planVariableDelete(model, [row.id]);
    const hasAnything = items.length > 0 || Object.values(summary).some(n => n > 0);
    if (!hasAnything) { onChange(resolveNodesDelete(model, [row.id])); return; }
    setPendingDelete({ ids: [row.id], items, summary });
  }

  // Exports `sorted` (filtered by nameFilter/typeFilter and in the current
  // sort order), not the full `rows` — unlike the Results table's CSV
  // (always a full dump regardless of on-screen filters), this table's
  // filters are a "find what I'm looking at" search, so the export should
  // match what's currently on screen. "definitions" (not "table") in the
  // filename avoids confusion with the Run/Results tabs' own CSV export.
  function handleExportCsv() {
    const csv = buildDefinitionsCsv(sorted);
    const safeName = (model.name || 'model').replace(/[^a-z0-9]+/gi, '_').toLowerCase();
    downloadText(csv, `${safeName}_definitions.csv`, 'text/csv');
  }

  // Same csv/rows as the download button, just to the clipboard instead of
  // a file — for pasting straight into an already-open spreadsheet.
  // navigator.clipboard.writeText is unavailable in some contexts (e.g.
  // non-secure origins, jsdom without a stub) — falls back to a visible
  // failure message rather than throwing silently.
  function handleCopyCsv() {
    const csv = buildDefinitionsCsv(sorted);
    if (!navigator.clipboard?.writeText) { setImportSummary({ ok: false, text: 'Clipboard is unavailable in this browser.' }); return; }
    navigator.clipboard.writeText(csv).then(
      () => { setCopied(true); setTimeout(() => setCopied(false), 1500); },
      () => setImportSummary({ ok: false, text: 'Copy failed.' }),
    );
  }

  // Bulk create/update from a CSV file — see definitionsCsvImport.js's own
  // header comment for the exact matching/column rules (name-matched,
  // Inflows/Outflows/Influences/Dependents columns ignored, never renames).
  // Hidden file input + FileReader, triggered by the "Import CSV" button.
  function handleImportFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const text = ev.target?.result;
      if (typeof text !== 'string') { setImportSummary({ ok: false, text: 'Failed to read file.' }); return; }
      const result = importDefinitionsCsv(model, text);
      if (result.error) { setImportSummary({ ok: false, text: result.error }); return; }
      if (result.model !== model) onChange(result.model);
      const parts = [];
      if (result.created.length) parts.push(`${result.created.length} created`);
      if (result.updated.length) parts.push(`${result.updated.length} updated`);
      if (result.skipped.length) parts.push(`${result.skipped.length} skipped`);
      const reasons = result.skipped.length
        ? ' — ' + result.skipped.slice(0, 5).map(s => `row ${s.row}: ${s.reason}`).join('; ')
          + (result.skipped.length > 5 ? `; +${result.skipped.length - 5} more` : '')
        : '';
      setImportSummary({ ok: result.skipped.length === 0, text: (parts.length ? parts.join(', ') : 'Nothing to import.') + reasons });
    };
    reader.readAsText(file);
    e.target.value = ''; // lets re-selecting the exact same file re-trigger onChange
  }

  // Column resize — drag the grip at a header's right edge. Window-level
  // pointer listeners follow the pointer (mouse OR touch/pen) anywhere on the
  // page, so the drag doesn't drop when the cursor leaves the header row —
  // the same window-listener pattern the Variable Explorer resize uses.
  // Clamped so a column can't be collapsed entirely or stretched absurdly.
  //
  // onResizeMove/onResizeEnd are wrapped in useCallback with an empty dep
  // array so they keep the SAME function identity for the component's whole
  // lifetime (they only touch refs and state setters, both stable) — every
  // startResize call across every render adds exactly these two function
  // references as window listeners, and the unmount-cleanup effect below
  // (also fixed at mount) removes those same references. Without this, a
  // plain function declaration would be a new object every render; the
  // cleanup effect (deps: []) would only ever know about the first render's
  // versions, so unmounting mid-drag after any re-render (typing in the
  // filter box, sorting, editing a cell — all routine) would remove listeners
  // that don't match what's actually attached, leaking a live pointermove/
  // pointerup listener on window and leaving the resize cursor/no-select
  // style stuck until some unrelated pointerup fires anywhere in the app.
  const onResizeMove = useCallback((e) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (Math.abs(e.clientX - drag.startX) > 3) drag.moved = true;
    const next = Math.round(drag.startWidth + (e.clientX - drag.startX));
    setColWidths(prev => ({ ...prev, [drag.key]: Math.max(MIN_COL_WIDTH, Math.min(MAX_COL_WIDTH, next)) }));
  }, []);
  const onResizeEnd = useCallback(() => {
    const drag = dragRef.current;
    if (!drag) return;
    // If the grip moved more than a few pixels, suppress the header click
    // that fires after pointerup so the column doesn't also sort.
    if (drag.moved) {
      suppressSortRef.current = true;
      setTimeout(() => { suppressSortRef.current = false; }, 50);
    }
    dragRef.current = null;
    setDraggingCol(null);
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
    window.removeEventListener('pointermove', onResizeMove);
    window.removeEventListener('pointerup', onResizeEnd);
    window.removeEventListener('pointercancel', onResizeEnd);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function startResize(e, key) {
    e.preventDefault();
    e.stopPropagation(); // don't toggle that column's sort
    dragRef.current = { key, startX: e.clientX, startWidth: colWidths[key], moved: false };
    setDraggingCol(key);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    window.addEventListener('pointermove', onResizeMove);
    window.addEventListener('pointerup', onResizeEnd);
    window.addEventListener('pointercancel', onResizeEnd);
  }
  useEffect(() => () => {
    window.removeEventListener('pointermove', onResizeMove);
    window.removeEventListener('pointerup', onResizeEnd);
    window.removeEventListener('pointercancel', onResizeEnd);
    // Mid-drag unmount leaves body styles stuck too — always safe to clear.
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
  }, [onResizeMove, onResizeEnd]);

  const thStyle = {
    textAlign: 'left', padding: '8px 10px', borderBottom: `1px solid ${d.border}`,
    position: 'sticky', top: 0, zIndex: 2, background: d.surfaceAlt, color: d.text, fontWeight: t.fontWeight.semibold,
    fontSize: t.fontSize.xs, cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap',
  };
  // The Name column is frozen — it sticks to the left edge while the rest of
  // the table scrolls horizontally, and its header also stays pinned at the
  // top (the sticky corner cell), so it needs the highest z-index.
  const nameThStyle = { ...thStyle, left: 0, zIndex: 3, borderRight: `1px solid ${d.border}` };
  // Data cells wrap onto multiple lines rather than truncating -- safe
  // under this table's table-layout:fixed (each column has an explicit,
  // resizable <col style={{width}}>, set up in the <colgroup> below), so a
  // long name or a long comma-joined Inflows/Influences/Dependents list
  // just grows the row taller instead of bleeding into a neighbouring
  // cell or hiding information behind an ellipsis. wordBreak is a
  // defensive clip for an unbreakable long token (a name with no spaces),
  // same idiom the canvas nodes use for the same reason. The Formula
  // cell opts back into visible overflow while it's being edited so the
  // autocomplete dropdown isn't clipped.
  const tdStyle = {
    padding: '7px 10px', borderBottom: `1px solid ${d.border}22`, color: d.text, fontSize: t.fontSize.sm,
    verticalAlign: 'top', overflow: 'hidden', wordBreak: 'break-word',
  };
  const nameTdStyle = {
    ...tdStyle, position: 'sticky', left: 0, zIndex: 1, background: d.bg,
    borderRight: `1px solid ${d.border}`, fontWeight: t.fontWeight.medium,
  };
  const formulaTdStyle = (isEditing) => ({
    ...tdStyle, fontFamily: t.fontMono, fontSize: t.fontSize.xs, minWidth: 160,
    overflow: isEditing ? 'visible' : 'hidden',
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: d.bg }}>
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <div style={{ padding: t.space.md, borderBottom: `1px solid ${d.border}22`, flexShrink: 0 }}>
            <div style={{ fontSize: '18px', fontWeight: 700, color: d.text }}>Edit</div>
            <div style={{ fontSize: '12px', color: d.textMuted, marginTop: '2px' }}>{sorted.length} of {rows.length} variable{rows.length !== 1 ? 's' : ''}</div>
            <p style={{ margin: `${t.space.xs} 0 0`, fontSize: t.fontSize.xs, color: d.textMuted, lineHeight: 1.5, maxWidth: '640px' }}>
              Every Stock, Flow, Auxiliary, and Constant, grouped by type. Click a Name or Formula/Initial cell to edit it — Enter commits, Escape cancels, and Tab moves between Formula/Initial cells.
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: t.space.sm, flexWrap: 'wrap', flexShrink: 0 }}>
            <div ref={addBtnRef} style={{ position: 'relative' }}>
              <button
                onClick={() => setAddMenuOpen(o => !o)}
                aria-label="Add variable"
                aria-expanded={addMenuOpen}
                style={{ padding: '5px 12px', background: d.accent, color: d.accentText, border: 'none', borderRadius: t.radius.sm, fontSize: '12px', fontWeight: t.fontWeight.bold, cursor: 'pointer' }}
              >+ Add</button>
              {addMenuOpen && (
                <div style={{ position: 'absolute', top: '100%', left: 0, marginTop: 4, background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.md, boxShadow: t.shadow.md, zIndex: t.zIndex.dropdown, minWidth: 160 }}>
                  {ADD_KINDS.map(k => (
                    <button
                      key={k.key}
                      onClick={() => addVariable(k.kind)}
                      style={{ width: '100%', textAlign: 'left', padding: '8px 12px', background: 'none', border: 'none', borderBottom: `1px solid ${d.border}22`, color: d.text, fontSize: '12px', cursor: 'pointer' }}
                    >{k.label}</button>
                  ))}
                </div>
              )}
            </div>
            <input
              type="text" value={nameFilter}
              onChange={e => setNameFilter(e.target.value)}
              placeholder="Filter by name…"
              style={{ flex: 1, minWidth: 140, background: 'transparent', border: `1px solid ${d.border}`, borderRadius: 4, color: d.text, fontSize: '11px', padding: '5px 8px' }}
            />
            <select
              value={typeFilter} onChange={e => setTypeFilter(e.target.value)}
              style={{ background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: 4, color: d.text, fontSize: '11px', padding: '5px 8px' }}
            >
              <option value="all">All types</option>
              {KIND_CONFIG.map(cfg => <option key={cfg.key} value={cfg.key}>{TYPE_LABEL[cfg.key]}</option>)}
            </select>
            <button
              onClick={() => setCollapsed(new Set(KIND_CONFIG.map(cfg => cfg.key)))}
              style={{ padding: '4px 8px', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, color: d.textMuted, fontSize: '11px', cursor: 'pointer' }}
            >Collapse all</button>
            <button
              onClick={() => setCollapsed(new Set())}
              style={{ padding: '4px 8px', background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, color: d.textMuted, fontSize: '11px', cursor: 'pointer' }}
            >Expand all</button>
            {/* Same icon+label style as the Results table's own "Download
                CSV" button (ResultsTable.jsx) — a recognizable, already-
                learned affordance, deliberately distinct from the plain
                secondary Collapse/Expand buttons above so it doesn't read
                as another view-state toggle. Exports whatever's currently
                filtered/sorted (see handleExportCsv). */}
            <button
              onClick={handleExportCsv}
              style={{ padding: '5px 12px', display: 'flex', alignItems: 'center', gap: '5px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text }}
            ><IconDownload size={13} />Download CSV</button>
            <button
              onClick={handleCopyCsv}
              style={{ padding: '5px 12px', display: 'flex', alignItems: 'center', gap: '5px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text }}
            ><IconClipboard size={13} />{copied ? 'Copied!' : 'Copy CSV'}</button>
            {/* "Import CSV" button: a hidden file input triggered by this
                button, read via FileReader.
                See definitionsCsvImport.js for the create/update/skip rules
                (matched by Name, never renames, ignores the computed
                Inflows/Outflows/Influences/Dependents columns). */}
            <button
              onClick={() => importInputRef.current?.click()}
              style={{ padding: '5px 12px', display: 'flex', alignItems: 'center', gap: '5px', border: `1px solid ${d.border}`, borderRadius: t.radius.md, background: 'none', cursor: 'pointer', fontSize: t.fontSize.xs, color: d.text }}
            ><IconFile size={13} />Import CSV</button>
            <input
              ref={importInputRef} type="file" accept=".csv" style={{ display: 'none' }}
              onChange={handleImportFile}
            />
            {importSummary && (
              <span style={{ fontSize: t.fontSize.xs, color: importSummary.ok ? d.success : d.danger, flexBasis: '100%' }}>
                {importSummary.text}
              </span>
            )}
          </div>

          <div style={{ padding: `0 ${t.space.md} ${t.space.md}`, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            {rows.length === 0 ? (
              <div style={{ background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.lg, padding: '40px 24px', textAlign: 'center', color: d.textMuted, fontSize: '13px' }}>
                No variables yet — use the + Add button to create one.
              </div>
            ) : isMobile ? (
              <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', WebkitOverflowScrolling: 'touch' }}>
                {groups.length === 0 && (
                  <div style={{ padding: t.space.lg, textAlign: 'center', color: d.textMuted, fontSize: t.fontSize.sm }}>Nothing matches these filters.</div>
                )}
                {groups.map(group => {
                  const color = d[KIND_CONFIG.find(cfg => cfg.key === group.key).colorKey]?.border || d.textMuted;
                  const isCollapsed = collapsed.has(group.key);
                  return (
                    <div key={group.key} style={{ marginBottom: t.space.md, border: `1px solid ${d.border}`, borderRadius: t.radius.md, overflow: 'hidden', background: d.surface }}>
                      <button
                        onClick={() => toggleGroup(group.key)}
                        aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${TYPE_LABEL[group.key]} group`}
                        aria-expanded={!isCollapsed}
                        style={{
                          width: '100%', display: 'flex', alignItems: 'center', gap: t.space.sm,
                          padding: `${t.space.sm} ${t.space.md}`, background: d.surfaceAlt,
                          border: 'none', borderBottom: isCollapsed ? 'none' : `1px solid ${d.border}`,
                          cursor: 'pointer', textAlign: 'left',
                        }}
                      >
                        <span style={{ fontSize: '11px', color: d.textMuted, width: 10, display: 'inline-block' }}>{isCollapsed ? '▸' : '▾'}</span>
                        <span style={{ fontSize: '10px', fontWeight: 600, color, background: `${color}18`, border: `1px solid ${color}44`, borderRadius: 3, padding: '2px 7px', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                          {TYPE_LABEL[group.key]}
                        </span>
                        <span style={{ fontSize: '11px', color: d.textMuted, flex: 1 }}>{group.rows.length} item{group.rows.length !== 1 ? 's' : ''}</span>
                      </button>
                      {!isCollapsed && group.rows.map(row => (
                        <MobileCard
                          key={`${row.key}:${row.id}`}
                          row={row} model={model} onChange={onChange}
                          expanded={expandedId === row.id}
                          onToggle={() => setExpandedId(expandedId === row.id ? null : row.id)}
                          editingId={editingId} setEditingId={setEditingId}
                          onMove={moveEdit}
                          onDelete={() => tryDeleteVariable(row)}
                          onFocus={onFocusVariable ? () => onFocusVariable(row.id) : null}
                          onFocusDefine={onFocusVariableInDefine ? () => onFocusVariableInDefine(row.id) : null}
                        />
                      ))}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ flex: 1, minHeight: 0, overflow: 'auto', overflowX: 'auto', overflowY: 'auto', WebkitOverflowScrolling: 'touch', border: `1px solid ${d.border}`, borderRadius: t.radius.md }}>
                <table style={{ borderCollapse: 'collapse', tableLayout: 'fixed', width: `${totalColWidth}px` }}>
                  <colgroup>
                    {COLUMNS.map(col => (
                      <col key={col.key} style={{ width: colWidths[col.key] }} />
                    ))}
                  </colgroup>
                  <thead>
                    <tr>
                      {COLUMNS.map(col => (
                        <th
                          key={col.key}
                          style={{ ...(col.key === 'name' ? nameThStyle : thStyle), width: colWidths[col.key] }}
                          onClick={() => handleSort(col.key)}
                          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleSort(col.key); } }}
                          tabIndex={0}
                          aria-sort={sortKey === col.key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                          title={col.title}
                        >
                          <div style={{ position: 'relative', height: '100%' }}>
                            {col.label}{sortKey === col.key ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}
                            <span
                              onPointerDown={e => startResize(e, col.key)}
                              onClick={e => e.stopPropagation()}
                              onPointerEnter={() => setHoverCol(col.key)}
                              onPointerLeave={() => setHoverCol(h => (h === col.key ? null : h))}
                              style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: 16, cursor: 'col-resize', userSelect: 'none', touchAction: 'none' }}
                            >
                              <span style={{
                                position: 'absolute', top: 6, bottom: 6, left: '50%', width: 2, marginLeft: -1, borderRadius: 1,
                                background: draggingCol === col.key ? d.accent : (hoverCol === col.key ? d.textMuted : d.border),
                                transition: 'background 120ms ease',
                              }} />
                            </span>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {groups.length === 0 && (
                      <tr><td colSpan={COLUMNS.length} style={{ ...tdStyle, textAlign: 'center', color: d.textMuted }}>Nothing matches these filters.</td></tr>
                    )}
                    {groups.map(group => {
                      const color = d[KIND_CONFIG.find(cfg => cfg.key === group.key).colorKey]?.border || d.textMuted;
                      const isCollapsed = collapsed.has(group.key);
                      return (
                        <React.Fragment key={group.key}>
                          <tr>
                            <td colSpan={COLUMNS.length} style={{ padding: 0, background: d.surfaceAlt, borderBottom: `1px solid ${d.border}`, borderLeft: `3px solid ${color}` }}>
                              <button
                                onClick={() => toggleGroup(group.key)}
                                aria-expanded={!isCollapsed}
                                aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${TYPE_LABEL[group.key]} group`}
                                style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', font: 'inherit' }}
                              >
                                <span style={{ fontSize: '11px', color: d.textMuted, width: 10, display: 'inline-block' }}>{isCollapsed ? '▸' : '▾'}</span>
                                <span style={{ fontSize: '10px', fontWeight: 600, color, background: `${color}18`, border: `1px solid ${color}44`, borderRadius: 3, padding: '2px 7px', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                                  {TYPE_LABEL[group.key]}
                                </span>
                                <span style={{ fontSize: '11px', color: d.textMuted }}>{group.rows.length} item{group.rows.length !== 1 ? 's' : ''}</span>
                              </button>
                            </td>
                          </tr>
                          {!isCollapsed && group.rows.map(row => {
                            const rowColor = d[row.colorKey]?.border || d.textMuted;
                            return (
                              <tr key={`${row.key}:${row.id}`}>
                                <td style={{ ...nameTdStyle, borderLeft: `3px solid ${rowColor}`, display: 'flex', alignItems: 'center', gap: 8 }}>
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                                    <span style={{ flexShrink: 0, fontSize: '10px', fontWeight: 600, color: rowColor, background: `${rowColor}18`, border: `1px solid ${rowColor}44`, borderRadius: 3, padding: '2px 7px', letterSpacing: '0.05em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
                                      {row.typeLabel}
                                    </span>
                                    <NameCell
                                      row={row} model={model} onChange={onChange}
                                      isEditing={editingNameId === row.id}
                                      onStartEdit={() => setEditingNameId(row.id)}
                                      onStopEdit={() => setEditingNameId(null)}
                                    />
                                  </span>
                                  {/* Jump to this variable's node on the Draw canvas — same
                                      IconSearch affordance as VariableExplorer's own "Focus on
                                      canvas" button, and the same handleFocusVariable path
                                      ValidationPanel's "Go to" links use (ModelDetail.jsx).
                                      Prop-gated: absent when no canvas jump is available. */}
                                  {onFocusVariable && (
                                    <button
                                      aria-label={`Show ${row.name} on canvas`}
                                      title="Show on canvas"
                                      onClick={() => onFocusVariable(row.id)}
                                      style={{ flexShrink: 0, display: 'flex', background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, padding: '2px 4px', borderRadius: t.radius.sm }}
                                    ><IconSearch size={13} /></button>
                                  )}
                                  {/* Jump to this variable's own card in Define — same
                                      handleFocusVariableInDefine path ModelDetail.jsx wires up.
                                      IconPencil (not IconSearch, which is reserved for the
                                      canvas-jump meaning above) since this opens the variable's
                                      definition rather than locating it spatially. */}
                                  {onFocusVariableInDefine && (
                                    <button
                                      aria-label={`Edit ${row.name} in Define`}
                                      title="Edit in Define"
                                      onClick={() => onFocusVariableInDefine(row.id)}
                                      style={{ flexShrink: 0, display: 'flex', background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, padding: '2px 4px', borderRadius: t.radius.sm }}
                                    ><IconPencil size={13} /></button>
                                  )}
                                  <button
                                    aria-label={`Delete ${row.name}`}
                                    title="Delete"
                                    onClick={() => tryDeleteVariable(row)}
                                    style={{ flexShrink: 0, display: 'flex', background: 'none', border: 'none', cursor: 'pointer', color: d.textMuted, padding: '2px 4px', borderRadius: t.radius.sm }}
                                  ><IconTrash size={13} /></button>
                                </td>
                                <td style={formulaTdStyle(editingId === row.id)}>
                                  <FormulaCell
                                    row={row} model={model} onChange={onChange}
                                    isEditing={editingId === row.id}
                                    onStartEdit={() => setEditingId(row.id)}
                                    onStopEdit={() => setEditingId(null)}
                                    onMove={moveEdit}
                                  />
                                </td>
                                <td style={tdStyle}>
                                  <TextCell row={row} field="units" label="Units" model={model} onChange={onChange} />
                                </td>
                                <td style={tdStyle}>
                                  <TextCell row={row} field="description" label="Description" model={model} onChange={onChange} multiline />
                                </td>
                                <td style={{ ...tdStyle, color: d.textMuted, fontFamily: t.fontMono, fontSize: t.fontSize.xs }}>
                                  {row.key === 'stocks' ? formatStockFlows(row.inflows, row.outflows) : '—'}
                                </td>
                                <td style={{ ...tdStyle, color: d.textMuted, fontFamily: t.fontMono, fontSize: t.fontSize.xs }}>
                                  {row.influences.length > 0 ? row.influences.join(', ') : '—'}
                                </td>
                                <td style={{ ...tdStyle, color: d.textMuted, fontFamily: t.fontMono, fontSize: t.fontSize.xs }}>
                                  {row.dependents.length > 0 ? row.dependents.join(', ') : '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
      </div>

      {pendingDelete && (
        <ConfirmDeleteDialog
          items={pendingDelete.items}
          summary={pendingDelete.summary}
          onClose={() => setPendingDelete(null)}
          onConfirm={() => onChange(resolveNodesDelete(model, pendingDelete.ids))}
        />
      )}
    </div>
  );
}
