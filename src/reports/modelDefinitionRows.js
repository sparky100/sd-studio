// Pure function — flattens a model's stocks/flows/auxiliaries/constants
// into one row per variable, each carrying its formula/initial equation,
// physical flow topology (inflows/outflows), and equation-graph causal
// links (dependents/influences). Extracted out of TableTab.jsx (the
// desktop Table/Design view, whose "Download CSV" button already exports
// exactly this row shape via buildDefinitionsCsv, csvExport.js) — it never
// touched React or the DOM there either, it just happened to live in a
// .jsx file. Pulled out so a second caller (runAnalysisExport.js's JSON/
// Markdown run-analysis pack, which bundles a run's full model STRUCTURE
// alongside its parameter values and results) can reuse the same
// single-source-of-truth row builder instead of re-deriving this from
// scratch. No React, no DOM — same convention csvExport.js documents.

import { parseEquation, getReferencedVariables } from '../engine/equations.js';
import { buildVariableIndex } from '../ui/shared/equationCausalLinks.js';
import { hasSubscripts } from '../engine/subscriptUtils.js';
import { NODE_LABELS } from '../shared/nodeLabels.js';

// Type labels for group headers / type filters — derived from NODE_LABELS
// (single source of truth) rather than a hand-duplicated map.
export const TYPE_LABEL = {
  stocks: NODE_LABELS.stock.singular, flows: NODE_LABELS.flow.singular,
  auxiliaries: NODE_LABELS.auxiliary.singular, constants: NODE_LABELS.constant.singular,
};

// One config entry per variable kind buildRows lists — everything the row
// builder needs to read that kind without a switch per field. Order here
// is also the fixed group order TableTab.jsx renders sections in.
export const KIND_CONFIG = [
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

export function buildRows(model) {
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
        // Not a column: TableTab's sub-model filter strip needs each row's
        // membership to filter by, and BuildDefinitionsCsv's explicit field
        // list never picks this up, so it stays out of exports.
        subModelId: item.subModelId,
        // min/max aren't shown as columns in TableTab's desktop table (only
        // in Define's forms) but ARE exported by its CSV button, and by
        // runAnalysisExport.js's Model table — they're simply undefined on
        // stocks/flows/auxiliaries, which have no such fields at all.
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
