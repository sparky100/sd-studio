// 4C (FN-14): runtime causal tracing — "what drives this variable's
// current value" (drivers, backward) and "what does this variable feed
// into" (uses, forward), one hop at a time. Pure — no React/DOM/Supabase;
// the UI's causes-strip re-roots by calling findDrivers/findUses again on
// a new id, so this only ever needs to resolve ONE hop, not walk a tree.
//
// A stock's drivers are its in/outflows (the pipe edges — a stock's VALUE
// changes only via flows, its equation is a one-time initial condition,
// not a runtime dependency the way a flow/auxiliary's equation is). A
// flow/auxiliary's drivers are whatever its equation references —
// including TIME/DATE and table functions, both ANNOTATED (kind: 'time' /
// 'tableFunction') rather than silently dropped, since "this depends on
// simulation time" or "this depends on a lookup table" are real, useful
// answers even though neither has a chartable time series of its own. A
// constant has no drivers (nothing in the model determines its value).

import { parseEquation, getReferencedVariables } from './equations.js';

// Every stock/flow/auxiliary/constant plus every table function, indexed
// both by id and by name — driver/use resolution needs both directions
// (an equation references by name; a caller re-roots by id).
function buildIndex(model) {
  const byId = new Map();
  const byName = new Map();
  const add = (list, kind) => {
    for (const v of list || []) {
      const entry = { id: v.id, name: v.name, kind, variable: v };
      byId.set(v.id, entry);
      byName.set(v.name, entry);
    }
  };
  add(model.stocks, 'stock');
  add(model.flows, 'flow');
  add(model.auxiliaries, 'auxiliary');
  add(model.constants, 'constant');
  add(model.tableFunctions, 'tableFunction');
  return { byId, byName };
}

function driverEntry(index, name) {
  if (name === 'TIME' || name === 'DATE') return { id: name, name, kind: 'time' };
  const entry = index.byName.get(name);
  if (!entry) return null; // dangling reference — equation parses (allNames included it) but nothing resolves; skip rather than fabricate
  return { id: entry.id, name: entry.name, kind: entry.kind };
}

function referencedNames(equationText, index) {
  if (!equationText || !equationText.trim()) return null;
  const allNames = new Set([...index.byName.keys(), 'TIME', 'DATE']);
  const result = parseEquation(equationText, allNames);
  return result.ok ? getReferencedVariables(result.ast) : null;
}

// Immediate drivers of `variableId` — one hop back. [] for an unknown id, a
// constant/table function, or an equation that fails to parse (same
// "never crash on bad model state" contract as validator.js's own
// parse-error handling — this is a read-only exploration tool, not
// something that should throw mid-investigation over one bad equation
// elsewhere in the model).
export function findDrivers(model, variableId) {
  const index = buildIndex(model);
  const self = index.byId.get(variableId);
  if (!self) return [];

  if (self.kind === 'stock') {
    const drivers = [];
    for (const f of model.flows || []) {
      if (f.sourceStockId === variableId || f.destStockId === variableId) {
        drivers.push({ id: f.id, name: f.name, kind: 'flow' });
      }
    }
    return drivers;
  }

  if (self.kind === 'constant' || self.kind === 'tableFunction') return [];

  const names = referencedNames(self.variable.equation, index);
  if (!names) return [];

  const seen = new Set();
  const drivers = [];
  for (const name of names) {
    const entry = driverEntry(index, name);
    if (!entry || entry.id === variableId || seen.has(entry.id)) continue;
    seen.add(entry.id);
    drivers.push(entry);
  }
  return drivers;
}

// Immediate uses of `variableId` — one hop forward, the reverse of
// findDrivers. Only equation-referencing uses count (mirrors findDrivers'
// own "what actually determines a runtime value" scope) — a table
// function's input variable, a causal link, a reference mode, or a goal
// referencing this variable are a DIFFERENT kind of relationship
// (variableUsage.js's findVariableReferences already covers those,
// deliberately not folded in here: tracing "what does raising X change"
// means equations, not annotation-layer bookkeeping).
export function findUses(model, variableId) {
  const index = buildIndex(model);
  const self = index.byId.get(variableId);
  if (!self) return [];

  const uses = [];
  for (const kind of ['flow', 'auxiliary']) {
    for (const v of model[kind === 'flow' ? 'flows' : 'auxiliaries'] || []) {
      const names = referencedNames(v.equation, index);
      if (names && names.has(self.name)) uses.push({ id: v.id, name: v.name, kind });
    }
  }
  // A stock is "used by" any flow that moves material into/out of it — the
  // reverse of findDrivers' stock case. (A non-stock's flows/dest-stock
  // relationship isn't a "use" the same way — a flow doesn't "use" an aux
  // via plumbing, only via its equation, already covered by the loop above.)
  if (self.kind === 'stock') {
    for (const f of model.flows || []) {
      if ((f.sourceStockId === variableId || f.destStockId === variableId) && !uses.some(u => u.id === f.id)) {
        uses.push({ id: f.id, name: f.name, kind: 'flow' });
      }
    }
  }
  return uses;
}
