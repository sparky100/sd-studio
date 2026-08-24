// Bulk create/update for the Table (Design) view's variables, the inverse
// of buildDefinitionsCsv (src/reports/csvExport.js). Pure model logic, no
// React/DOM — TableTab.jsx owns the file-picker UI and calls this once with
// the file's raw text.
//
// Column headers are matched by name (case-insensitive, trimmed), not
// position, so a user can reorder or drop columns in a spreadsheet before
// re-importing. Inflows/Outflows/Influences/Dependents are deliberately NOT
// mapped to anything — they're computed from equations and stock/flow pipe
// connections elsewhere in the model, never something a bulk edit can set
// directly, so those columns (if present, e.g. from re-importing an
// unmodified export) are silently ignored rather than rejected.
//
// A row's Name is the ONLY match key against existing variables — this
// intentionally does not support renaming an existing variable via import
// (there's no stable id column in the export to key off instead); rename by
// editing the Name cell directly, same as any other Table edit.
import { parseCsvTable } from '../shared/csvParse.js';
import { VARIABLE_LIST_KEY, createVariable } from '../shared/variableFactory.js';
import { updateVariableField } from './variableFieldUpdate.js';

// Keep in sync with TableTab.jsx's own TYPE_LABEL — duplicated rather than
// imported to avoid a circular import (TableTab.jsx imports this module),
// matching how VARIABLE_LIST_KEY-shaped small tables already appear more
// than once in this codebase (variableFactory.js, variableFieldUpdate.js,
// variableUsage.js, csvExport.js) rather than being centralized.
//
// 'amount'/'calculation'/'fixed value' are read-only synonyms for
// 'stock'/'auxiliary'/'constant' — a CSV exported before the terminology
// revert (nodeLabels.js: Stock/Auxiliary/Constant, previously
// Amount/Calculation/Fixed value) must still import cleanly. New exports
// only ever write the canonical labels (TableTab.jsx's TYPE_LABEL); the
// synonyms exist purely for reading old files, never for writing new ones.
const KIND_BY_TYPE_LABEL = {
  stock: 'stock', amount: 'stock',
  flow: 'flow',
  auxiliary: 'auxiliary', calculation: 'auxiliary',
  constant: 'constant', 'fixed value': 'constant',
};
const TYPE_LABEL_FOR_KIND = { stock: 'Stock', flow: 'Flow', auxiliary: 'Auxiliary', constant: 'Constant' };
const KIND_LISTS = [['stock', 'stocks'], ['flow', 'flows'], ['auxiliary', 'auxiliaries'], ['constant', 'constants']];

const HEADER_ALIASES = {
  name: 'name', type: 'type',
  'formula / initial': 'formula', formula: 'formula', initial: 'formula',
  units: 'units', description: 'description', min: 'min', max: 'max',
};

let _idCounter = 0;
function uid(prefix) { return `${prefix}_${Date.now()}_${(_idCounter++).toString(36)}`; }

function buildColumnIndex(headerRow) {
  const cols = {};
  headerRow.forEach((cell, i) => {
    const key = HEADER_ALIASES[String(cell).trim().toLowerCase()];
    if (key && cols[key] === undefined) cols[key] = i;
  });
  return cols;
}

function findVariableByName(model, name) {
  for (const [kind, listKey] of KIND_LISTS) {
    const item = (model[listKey] || []).find(v => v.name === name);
    if (item) return { kind, id: item.id, listKey };
  }
  return null;
}

// Builds the patch object for updateVariableField from whichever columns
// were actually present in the header — a column that's absent leaves that
// field untouched (so deleting the Description column before re-importing
// doesn't blank out every existing description); a column that IS present
// applies its value even if the cell itself is blank (an explicit clear).
function buildPatch(kind, fields) {
  const patch = {};
  if (fields.formula !== undefined) {
    if (kind === 'constant') {
      // Subscripted constants show a "N element(s)" summary in this same
      // cell on export (see TableTab.jsx's formulaText) rather than a
      // number, and aren't inline-editable in this table either way — a
      // non-numeric Formula cell is left alone rather than clobbering the
      // constant's value with NaN/0.
      if (fields.formula !== '') {
        const num = Number(fields.formula);
        if (Number.isFinite(num)) patch.value = num;
      }
    } else {
      patch[kind === 'stock' ? 'initialEquation' : 'equation'] = fields.formula;
    }
  }
  if (fields.units !== undefined) patch.units = fields.units;
  if (fields.description !== undefined) patch.description = fields.description;
  if (kind === 'constant') {
    if (fields.min !== undefined) patch.min = fields.min === '' ? null : (Number.isFinite(Number(fields.min)) ? Number(fields.min) : null);
    if (fields.max !== undefined) patch.max = fields.max === '' ? null : (Number.isFinite(Number(fields.max)) ? Number(fields.max) : null);
  }
  return patch;
}

// Returns { model, created: string[], updated: string[], skipped: {row, reason}[], error: string|null }.
// `model` is the new model when anything changed, or the exact same
// reference back when nothing did (empty file, header-only file, or every
// row skipped) — callers can use reference equality to decide whether an
// onChange is even worth firing.
export function importDefinitionsCsv(model, text) {
  const table = parseCsvTable(text);
  if (table.length === 0) return { model, created: [], updated: [], skipped: [], error: null };

  const cols = buildColumnIndex(table[0]);
  if (cols.name === undefined) {
    return { model, created: [], updated: [], skipped: [], error: 'No "Name" column found in the header row.' };
  }

  let nextModel = model;
  const created = [], updated = [], skipped = [];

  for (let r = 1; r < table.length; r++) {
    const cells = table[r];
    const name = (cells[cols.name] ?? '').trim();
    if (!name) { skipped.push({ row: r + 1, reason: 'Blank name.' }); continue; }

    const fields = {
      formula: cols.formula !== undefined ? cells[cols.formula] : undefined,
      units: cols.units !== undefined ? cells[cols.units] : undefined,
      description: cols.description !== undefined ? cells[cols.description] : undefined,
      min: cols.min !== undefined ? cells[cols.min] : undefined,
      max: cols.max !== undefined ? cells[cols.max] : undefined,
    };
    const typeCell = cols.type !== undefined ? (cells[cols.type] ?? '').trim().toLowerCase() : '';
    const kindFromType = KIND_BY_TYPE_LABEL[typeCell];

    const existing = findVariableByName(nextModel, name);
    if (existing) {
      if (kindFromType && kindFromType !== existing.kind) {
        skipped.push({ row: r + 1, reason: `"${name}" already exists as a different type (${TYPE_LABEL_FOR_KIND[existing.kind]}).` });
        continue;
      }
      const patch = buildPatch(existing.kind, fields);
      if (Object.keys(patch).length > 0) nextModel = updateVariableField(nextModel, existing.listKey, existing.id, patch);
      updated.push(name);
    } else {
      if (!kindFromType) {
        skipped.push({ row: r + 1, reason: `Unrecognized or missing Type for new variable "${name}".` });
        continue;
      }
      const listKey = VARIABLE_LIST_KEY[kindFromType];
      const id = uid(kindFromType[0]);
      // Overriding .name directly (not via updateVariableField's patch,
      // which treats a name in the patch as a rename) -- there's nothing to
      // rename yet, this is the row's initial name, and findVariableByName
      // above already confirmed no other variable currently holds it.
      const variable = { ...createVariable(kindFromType, id, (nextModel[listKey] || []).length), name };
      nextModel = { ...nextModel, [listKey]: [...(nextModel[listKey] || []), variable] };
      const patch = buildPatch(kindFromType, fields);
      if (Object.keys(patch).length > 0) nextModel = updateVariableField(nextModel, listKey, id, patch);
      created.push(name);
    }
  }

  return { model: nextModel, created, updated, skipped, error: null };
}
