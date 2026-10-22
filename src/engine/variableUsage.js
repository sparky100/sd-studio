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

// Every equation text a variable owns: its main equation (a stock's initial
// equation) and each per-element override in `exceptEquations` (a
// subscripted variable can give one element its own equation). Renames and
// delete checks must see all of them — an override that still names the
// old variable breaks the model exactly as the main equation would.
function equationTexts(v, eqField) {
  return [v[eqField], ...Object.values(v.exceptEquations || {})];
}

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
      if (equationTexts(v, eqField).some(text => findIdentifierSpans(text, target.name).length > 0)) {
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

// Splits a variable's references into the two groups the delete flow cares
// about (see ConfirmDeleteDialog):
//   breaking — equation references. Deleting the variable leaves those
//              equations with an undefined identifier the validator flags
//              (E2/E3). There is no safe automatic fix, so the UI must warn
//              and get explicit consent before deleting.
//   cascade  — everything else findVariableReferences reports (causal link,
//              reference mode, goal, table-function input). These are all
//              recoverable or meaningless without the variable, so
//              resolveNodesDelete removes/nulls them as part of the delete.
export function classifyVariableReferences(model, variableId) {
  const refs = findVariableReferences(model, variableId);
  return {
    breaking: refs.filter(r => r.via === 'equation'),
    cascade: refs.filter(r => r.via !== 'equation'),
  };
}

// What else deleting `ids` will remove, beyond the variable rows themselves
// (resolveNodesDelete is the source of truth for that cascade — this must
// mirror it): causal links touching them, reference modes and goals pointing
// at them, table functions whose input they feed (nulled, not deleted),
// flows piped to a deleted stock (their sourceStockId/destStockId gets
// nulled, disconnecting the pipe), backing links whose target is the
// variable OR one of the removed links / reference modes, and ghost
// placements of the variable.
export function cascadeSummary(model, ids) {
  const idSet = new Set(ids);
  const removedLinkIds = (model.causalLinks || []).filter(l => idSet.has(l.fromId) || idSet.has(l.toId)).map(l => l.id);
  const removedRmIds = (model.referenceModes || []).filter(rm => idSet.has(rm.variableId)).map(rm => rm.id);
  const doomedTargets = new Set([...ids, ...removedLinkIds, ...removedRmIds]);
  // A flow plumbed to a deleted stock (drag-and-drop, no equation text
  // naming the stock) has no `findVariableReferences` entry at all — it's
  // not an equation, causal link, reference mode, goal, or table-function
  // input. Left out of this summary, `hasAnything` in the caller would be
  // false and the delete would fire with no confirmation of any kind, even
  // though resolveNodesDelete is about to null the pipe out from under it.
  // A flow being deleted itself (id in idSet) doesn't count here — that's
  // a removal, not a disconnection.
  const disconnectedFlowIds = new Set(
    (model.flows || [])
      .filter(f => !idSet.has(f.id) && (idSet.has(f.sourceStockId) || idSet.has(f.destStockId)))
      .map(f => f.id)
  );
  return {
    causalLinks: removedLinkIds.length,
    referenceModes: removedRmIds.length,
    goals: (model.goals || []).filter(g => idSet.has(g.variableId)).length,
    tableFunctions: (model.tableFunctions || []).filter(tf => idSet.has(tf.inputVariableId)).length,
    flows: disconnectedFlowIds.size,
    backingLinks: (model.backingLinks || []).filter(bl => doomedTargets.has(bl.targetId)).length,
    ghosts: (model.graph?.ghosts || []).filter(g => idSet.has(g.variableId)).length,
    tests: (model.tests || []).filter(t => idSet.has(t.variableId)).length,
  };
}

// The full pre-delete picture the UI dialogs need for one or more ids:
//   items    — variables with equation references, each carrying its
//              `breaking` list (clickable in the dialog);
//   summary  — the cascadeSummary counts of everything else that goes.
// Ghost placements and annotations are not variables, so findVariable skips
// them naturally.
export function planVariableDelete(model, ids) {
  const items = [];
  for (const id of ids) {
    const target = findVariable(model, id);
    if (!target) continue;
    const { breaking } = classifyVariableReferences(model, id);
    if (breaking.length > 0) items.push({ id, kind: target.kind, name: target.name, breaking });
  }
  return { items, summary: cascadeSummary(model, ids) };
}

// How many variables (of any kind) currently have this name — nothing in
// the model enforces uniqueness, so this can be more than one (e.g. after
// duplicating a variable and manually retyping its name to match another).
function countVariablesNamed(model, name) {
  let n = 0;
  for (const kind of Object.keys(LIST_KEY)) {
    for (const v of model[LIST_KEY[kind]] || []) if (v.name === name) n++;
  }
  return n;
}

// Whether `name` already belongs to a DIFFERENT existing variable —
// case-sensitive, exact match, exactly how equations.js resolves
// identifiers elsewhere (findIdentifierSpans/scope[node.name] never
// normalize case, and countVariablesNamed above already uses plain ===),
// so "Rate" and "rate" are treated as distinct variables here too.
// `excludeVariableId` lets a caller ask "is this name free for variable X
// to take" without a false positive against X's own current record. UI
// rename entry points (FormsEditor's CardNameField, TableTab's NameCell/
// MobileCard) call this BEFORE committing so a colliding rename never
// reaches renameVariableEverywhere in the first place — the same
// pre-check-then-reject convention those components already use for an
// empty name.
export function isNameTaken(model, name, excludeVariableId) {
  for (const kind of Object.keys(LIST_KEY)) {
    for (const v of model[LIST_KEY[kind]] || []) {
      if (v.id !== excludeVariableId && v.name === name) return true;
    }
  }
  return false;
}

// Renames `variableId` to `newName` everywhere: its own record, plus every
// equation (stocks/flows/auxiliaries) that references its OLD name —
// including inside a LOOKUP(...) call if it's a table function. Id-based
// references (tableFunction.inputVariableId, causalLinks, referenceModes,
// goals) need no change — they track the id, never the name. A no-op
// (returns `model` unchanged, same reference) if variableId doesn't
// resolve, newName is empty/identical to the current name, or newName
// already belongs to a different existing variable.
//
// That last case is not just a nicety: writing a rename through when the
// new name collides with a different variable would silently create two
// variables sharing a name (validator.js's W21 only catches this after the
// fact), and the very next rename attempt on EITHER of them would then trip
// the "OLD name ambiguous" guard just below and permanently freeze
// propagation for it — referencing equations silently keep pointing at the
// wrong (colliding) variable until some later, unrelated edit (e.g.
// deleting the collider) turns the stale reference into a genuinely
// unknown identifier and the equation errors out. Refusing the collision
// outright, before it's ever written, is what actually closes that hole —
// callers should pre-check via isNameTaken above so the UI can show an
// inline error instead of a silent no-op.
//
// If the OLD name is ambiguous — shared by another variable too — text-match
// propagation is skipped entirely: renameIdentifierInEquation can't tell
// which of the same-named variables an equation meant to reference, so
// rewriting every match would risk silently redirecting a different
// variable's (Y's) equations onto this one (X) just because they happened
// to share a name before the rename. The variable's own record is still
// renamed; only the blind rewrite of other equations is withheld.
export function renameVariableEverywhere(model, variableId, newName) {
  const target = findVariable(model, variableId);
  if (!target || !newName || newName === target.name) return model;
  if (isNameTaken(model, newName, variableId)) return model;
  const oldName = target.name;

  let updated = {
    ...model,
    [LIST_KEY[target.kind]]: (model[LIST_KEY[target.kind]] || []).map(v => v.id === variableId ? { ...v, name: newName } : v),
  };

  if (countVariablesNamed(model, oldName) > 1) return updated;

  for (const kind of ['stock', 'flow', 'auxiliary']) {
    const eqField = EQUATION_FIELD[kind];
    updated = {
      ...updated,
      [LIST_KEY[kind]]: (updated[LIST_KEY[kind]] || []).map(v => ({
        ...v,
        [eqField]: renameIdentifierInEquation(v[eqField], oldName, newName),
        // The per-element overrides too. Only rewritten when present, so a
        // variable without overrides keeps no `exceptEquations` key.
        ...(v.exceptEquations
          ? { exceptEquations: Object.fromEntries(Object.entries(v.exceptEquations).map(([el, text]) => [el, renameIdentifierInEquation(text, oldName, newName)])) }
          : {}),
      })),
    };
  }

  return updated;
}
