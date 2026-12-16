import { createContext, useContext } from 'react';

// One code per loop (R2, B4) wherever a loop appears: the canvas chips, the
// Model panel's Loops list, the Loop Inspector, the dependency view and Run →
// Dominance. The canvas numbers loops in structural detection order
// (engine/loops.js), and that is the code a modeller sees on the diagram, so
// it wins. Other surfaces number loops their own way (the dominance analysis
// of a segmented model relabels its grouped loops in rank order; the full
// loop analysis numbers what it finds), which used to make "B4" mean two
// different loops on one screen. A loop the structural search did not list
// (a full-analysis loop past its cap) gets the next free number of its type,
// so it can never take a structural loop's code.

const stripUncertain = label => String(label || '').replace(/\?$/, '');
const numberOf = label => {
  const match = /^[RB](\d+)$/.exec(stripUncertain(label));
  return match ? Number(match[1]) : 0;
};

// stableId -> code. `structural` is detectLoops' loops (their labels are the
// canvas's); `others` any further loops, in the order they should be
// numbered (rank order for a ranking).
export function buildLoopCodes(structural = [], others = []) {
  const codes = new Map();
  const next = { R: 0, B: 0 };
  for (const loop of structural) {
    if (!loop?.stableId || codes.has(loop.stableId)) continue;
    const code = stripUncertain(loop.label) || null;
    if (!code) continue;
    codes.set(loop.stableId, code);
    const type = code[0];
    if (type in next) next[type] = Math.max(next[type], numberOf(code));
  }
  for (const loop of others) {
    if (!loop?.stableId || codes.has(loop.stableId)) continue;
    const type = loop.type === 'B' ? 'B' : loop.type === 'R' ? 'R' : null;
    if (!type) continue;
    codes.set(loop.stableId, `${type}${++next[type]}`);
  }
  return codes;
}

// The loop with its canonical code as `label` (an uncertain loop keeps its
// "?"). The same object when nothing changes, so memoised lists stay stable.
export function withLoopCode(loop, codes) {
  const code = loop?.stableId ? codes?.get(loop.stableId) : null;
  if (!code) return loop;
  const uncertain = /\?$/.test(loop.label || '');
  const label = uncertain ? `${code}?` : code;
  return loop.label === label ? loop : { ...loop, label };
}

// A dominance result whose loops carry the canvas's codes as their labels.
// Ids are untouched: intervals and shares refer to loops by id. On a
// segmented model each element's copy of a loop (shown when copies are not
// grouped) takes its Design loop's code, as the grouped row does.
const designIdOf = loop => loop?.baseStableId || loop?.stableId;
export function relabelDominance(dom, structural = []) {
  if (!dom?.loops?.length) return dom;
  const codes = buildLoopCodes(structural, dom.loops.map(loop => ({ type: loop.type, stableId: designIdOf(loop) })));
  let changed = false;
  const loops = dom.loops.map(loop => {
    const code = codes.get(designIdOf(loop));
    const next = code ? withLoopCode(loop, new Map([[loop.stableId, code]])) : loop;
    if (next !== loop) changed = true;
    return next;
  });
  return changed ? { ...dom, loops } : dom;
}

// The one display format: the name first, the code beside it
// ("Great elf exodus · B4"). No name: the code alone. No code: the name.
export const LOOP_CODE_SEPARATOR = ' · ';
export function loopNameWithCode(name, code) {
  const n = typeof name === 'string' ? name.trim() : '';
  const c = code ? String(code) : '';
  if (n && c && n !== c) return `${n}${LOOP_CODE_SEPARATOR}${c}`;
  return n || c;
}

// A numbered code ("B4", "R2?"), or null for a loop with no number.
export function loopCodeOf(loop) {
  return /^[RB]\d+\??$/.test(loop?.label || '') ? loop.label : null;
}

// Provided by VisualDesigner: stableId -> code for the canvas on screen, so
// its panels show the same codes as its chips. null outside a canvas.
export const LoopCodesContext = createContext(null);
export function useLoopCodes() {
  return useContext(LoopCodesContext);
}
