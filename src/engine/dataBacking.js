// DATA(series) reads an evidence record, so the variable that reads it is
// backed by that record (ADR-047 §2). This adds the missing backing links so
// evidence coverage counts the use. Additive and idempotent: it never removes
// a link, and never touches one the author attached by hand.

import { parseEquation } from './equations.js';

// Series names an equation reads, in order, without duplicates.
export function dataSeriesNamesIn(equationText) {
  if (typeof equationText !== 'string' || !/DATA\s*\(/i.test(equationText)) return [];
  // Every identifier counts as a known name: only DATA's own argument matters here.
  const parsed = parseEquation(equationText, new Set(equationText.match(/[A-Za-z_][A-Za-z0-9_]*/g) || []));
  const ast = parsed.ok ? parsed.ast : null;
  if (!ast) return [];
  const found = [];
  (function walk(n) {
    if (!n) return;
    if (n.type === 'Call' && n.name === 'DATA' && n.args[0]?.type === 'Var' && !found.includes(n.args[0].name)) found.push(n.args[0].name);
    if (n.left) walk(n.left);
    if (n.right) walk(n.right);
    if (n.operand) walk(n.operand);
    if (n.args) n.args.forEach(walk);
  })(ast);
  return found;
}

const TARGET_TYPE = { stocks: 'stock', flows: 'flow', auxiliaries: 'variable', constants: 'variable' };

let counter = 0;
const linkId = () => `bl_data_${Date.now().toString(36)}_${counter++}`;

// Returns the model's backingLinks plus a link from each record that holds a
// series named in `equationText` to `ownerId`'s variable, if one is missing.
export function syncDataBackingLinks(model, ownerId, equationText) {
  const existing = model.backingLinks || [];
  const names = dataSeriesNamesIn(equationText);
  if (names.length === 0) return existing;
  let targetType = null;
  for (const [key, type] of Object.entries(TARGET_TYPE)) {
    if ((model[key] || []).some(v => v.id === ownerId)) { targetType = type; break; }
  }
  if (!targetType) return existing;
  const added = [];
  for (const name of names) {
    const rec = (model.evidence || []).find(e => e.seriesName === name);
    if (!rec) continue;
    const has = [...existing, ...added].some(b => b.recordType === 'evidence' && b.recordId === rec.id && b.targetId === ownerId && !b.element);
    if (!has) added.push({ id: linkId(), recordType: 'evidence', recordId: rec.id, targetType, targetId: ownerId });
  }
  return added.length ? [...existing, ...added] : existing;
}

// Every equation in the model, for models that arrive already written
// (templates, imports, the MCP).
export function backfillDataBackingLinks(model) {
  let working = model;
  const each = (list, field) => (list || []).forEach(v => {
    working = { ...working, backingLinks: syncDataBackingLinks(working, v.id, v[field]) };
  });
  each(model.stocks, 'initialEquation');
  each(model.flows, 'equation');
  each(model.auxiliaries, 'equation');
  return working.backingLinks || [];
}
