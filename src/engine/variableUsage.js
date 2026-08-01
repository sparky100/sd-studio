// Where a variable is actually used elsewhere in the model, and safe
// rename propagation for it.
//
// Equations reference other variables by NAME, not id (see equations.js) —
// unlike an id-based reference, a rename silently orphans every equation
// that used the old name unless something rewrites them too, and a delete
// does the same unless the caller refuses it while references remain. This
// module is what the UI (VisualDesigner.jsx, FormsEditor.jsx) calls before
// allowing either.
//
// findVariableReferences only covers reference kinds that actually break
// something if left dangling: an equation (including inside a LOOKUP(...)
// call, which is just another identifier token in that same text — see
// equations.js's evalNode 'Call'/LOOKUP case), a table function's input
// variable, a causal link, a reference mode, or a goal. Experiment
// output-variable selections and scenario/sensitivity overrides are
// deliberately NOT covered — a stale id there degrades gracefully to
// "silently ignored" (see integrator.js's outputSet/collectSnapshot
// handling), not a broken reference.

import { findIdentifierSpans, renameIdentifierInEquation } from './equations.js';

const EQUATION_FIELD = { stock: 'initialEquation', flow: 'equation', auxiliary: 'equation' };
const LIST_KEY = { stock: 'stocks', flow: 'flows', auxiliary: 'auxiliaries', constant: 'constants', tableFunction: 'tableFunctions' };

function findVariable(model, id) {
  for (const kind of Object.keys(LIST_KEY)) {
    const found = (model[LIST_KEY[kind]] || []).find(v => v.id === id);
    if (found) return { kind, ...found };
  }
  return null;
}

// Every place `variableId` is used elsewhere in the model — excludes the
// variable's own record. Each entry: { kind, id, name, via }, where `kind`/
// `id` identify the referencing item (its own model id — a causal link's,
// a goal's, etc., not the target's) and `via` is the reference mechanism:
// 'equation' | 'tableFunctionInput' | 'causalLink' | 'referenceMode' |
// 'goal'.
export function findVariableReferences(model, variableId) {
  const target = findVariable(model, variableId);
  if (!target) return [];
  const refs = [];

  for (const kind of ['stock', 'flow', 'auxiliary']) {
    const eqField = EQUATION_FIELD[kind];
    for (const v of model[LIST_KEY[kind]] || []) {
      if (v.id === variableId) continue;
      if (findIdentifierSpans(v[eqField], target.name).length > 0) {
        refs.push({ kind, id: v.id, name: v.name, via: 'equation' });
      }
    }
  }

  for (const tf of model.tableFunctions || []) {
    if (tf.inputVariableId === variableId) refs.push({ kind: 'tableFunction', id: tf.id, name: tf.name, via: 'tableFunctionInput' });
  }

  for (const l of model.causalLinks || []) {
    if (l.fromId === variableId || l.toId === variableId) {
      const otherId = l.fromId === variableId ? l.toId : l.fromId;
      const other = findVariable(model, otherId);
      refs.push({ kind: 'causalLink', id: l.id, name: other ? other.name : otherId, via: 'causalLink' });
    }
  }

  for (const rm of model.referenceModes || []) {
    if (rm.variableId === variableId) refs.push({ kind: 'referenceMode', id: rm.id, name: rm.description || '(untitled reference mode)', via: 'referenceMode' });
  }

  for (const g of model.goals || []) {
    if (g.variableId === variableId) refs.push({ kind: 'goal', id: g.id, name: g.label || '(untitled goal)', via: 'goal' });
  }

  return refs;
}

// Renames `variableId` to `newName` everywhere: its own record, plus every
// equation (stocks/flows/auxiliaries) that references its OLD name —
// including inside a LOOKUP(...) call if it's a table function. Id-based
// references (tableFunction.inputVariableId, causalLinks, referenceModes,
// goals) need no change — they track the id, never the name. A no-op
// (returns `model` unchanged, same reference) if variableId doesn't
// resolve or newName is empty/identical to the current name.
export function renameVariableEverywhere(model, variableId, newName) {
  const target = findVariable(model, variableId);
  if (!target || !newName || newName === target.name) return model;
  const oldName = target.name;

  let updated = {
    ...model,
    [LIST_KEY[target.kind]]: (model[LIST_KEY[target.kind]] || []).map(v => v.id === variableId ? { ...v, name: newName } : v),
  };

  for (const kind of ['stock', 'flow', 'auxiliary']) {
    const eqField = EQUATION_FIELD[kind];
    updated = {
      ...updated,
      [LIST_KEY[kind]]: (updated[LIST_KEY[kind]] || []).map(v => ({ ...v, [eqField]: renameIdentifierInEquation(v[eqField], oldName, newName) })),
    };
  }

  return updated;
}
