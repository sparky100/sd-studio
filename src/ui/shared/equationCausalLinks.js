// Keeps causal-link arrows on the canvas in sync with what equations
// actually reference — mirrors the Stella/Insight Maker pattern where the
// diagram and the equation can't silently drift apart. See the "how do
// other apps show relationships" discussion this was born from.
//
// One-directional by design: committing an equation ADDS any missing links
// for variables it references. It never REMOVES a link just because a
// reference disappeared — a link can validly exist ahead of the formula
// (sketching a causal-loop diagram before writing equations is normal SD
// practice), so deletion stays an explicit user action on the canvas.

import { parseEquation, getReferencedVariables } from '../../engine/equations.js';

let _idCounter = 0;
function uid() { return `cl_${Date.now()}_${_idCounter++}`; }

export function buildVariableIndex(model) {
  const index = new Map();
  const add = (arr, type) => (arr || []).forEach(v => { if (v.name) index.set(v.name, { id: v.id, type }); });
  add(model.stocks, 'stock');
  add(model.flows, 'flow');
  add(model.auxiliaries, 'auxiliary');
  add(model.constants, 'constant');
  add(model.tableFunctions, 'tableFunction');
  return index;
}

export function syncCausalLinksForEquation(model, ownerId, equationText) {
  const existing = model.causalLinks || [];
  if (!equationText || !equationText.trim()) return existing;

  const index = buildVariableIndex(model);
  const allNames = new Set([...index.keys(), 'TIME']);
  const result = parseEquation(equationText, allNames);
  if (!result.ok) return existing;

  // A flow's SOURCE stock is exempt — detectLoops() (loops.js) already adds
  // an auto-edge sourceStock->flow for every piped flow, in the same
  // direction a causal link would use, so skipping it here loses nothing.
  // The DEST stock is NOT exempt: its auto-edge runs flow->dest (mass
  // accumulating), the opposite direction from "dest's level feeds back
  // into this flow's rate" — e.g. an SIR "infection" flow's equation
  // referencing its own destination stock "infected" (beta*S*I) is exactly
  // the classic reinforcing loop, and skipping that link would make it
  // undetectable and invisible on the canvas.
  const ownerFlow = (model.flows || []).find(f => f.id === ownerId);
  const pipedSourceId = ownerFlow ? ownerFlow.sourceStockId : null;

  const referenced = getReferencedVariables(result.ast);
  const existingPairs = new Set(existing.map(l => `${l.fromId}->${l.toId}`));
  const newLinks = [];
  for (const name of referenced) {
    if (name === 'TIME') continue;
    const entry = index.get(name);
    if (!entry || entry.id === ownerId || entry.id === pipedSourceId) continue;
    const key = `${entry.id}->${ownerId}`;
    if (existingPairs.has(key)) continue;
    existingPairs.add(key);
    newLinks.push({ id: uid(), fromId: entry.id, toId: ownerId, polarity: '+' });
  }
  return newLinks.length ? [...existing, ...newLinks] : existing;
}
