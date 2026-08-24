import { useReducer, useCallback } from 'react';

const MAX_HISTORY = 50;

// 3B (UX-18): consecutive keystrokes into the same text field coalesce into
// ONE history entry within this window — a 50-entry cap otherwise meant ~50
// keystrokes evicted the structural change the user actually needed back
// (typing a 60-char description erased the whole prior session's undo
// depth). The window is deliberately shorter than the 2.5s autosave
// debounce: pausing long enough to autosave also starts a fresh undo entry.
const COALESCE_WINDOW_MS = 1500;

// Returns a stable signature string when `next` differs from `prev` by
// exactly one string/number field on one same-id element of one section
// array (an equation/name/value/description keystroke), or by one
// top-level string (model name/description) — else null. Anything
// structural (add/delete/reorder, multi-field updates like a propagated
// rename, graph/position changes) produces null and is never coalesced.
// Cheap by construction: callers build new models with spread, so
// untouched sections keep their array identity and the reference scan
// skips them without deep comparison.
function coalesceSignature(prev, next) {
  if (!prev || !next) return null;
  const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
  const changed = [...keys].filter(k => prev[k] !== next[k]);
  if (changed.length !== 1) return null;
  const k = changed[0];
  const a = prev[k], b = next[k];
  if (typeof b === 'string' && typeof a === 'string') return k; // top-level text field
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return null;
  let idx = -1;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      if (idx !== -1) return null; // more than one element changed
      idx = i;
    }
  }
  if (idx === -1) return null;
  const ea = a[idx], eb = b[idx];
  if (!ea || !eb || typeof ea !== 'object' || typeof eb !== 'object' || ea.id !== eb.id) return null;
  const fkeys = new Set([...Object.keys(ea), ...Object.keys(eb)]);
  const fchanged = [...fkeys].filter(f => ea[f] !== eb[f]);
  if (fchanged.length !== 1) return null;
  const f = fchanged[0];
  if (typeof eb[f] !== 'string' && typeof eb[f] !== 'number') return null;
  return `${k}.${eb.id}.${f}`;
}

// history/idx/restoreToken live in ONE reducer state, updated atomically per
// action. This matters because a single user gesture can call pushChange
// more than once before React re-renders (e.g. VisualDesigner's multi-select
// Duplicate, which duplicates ghosts/sub-model containers one onChange at a
// time and then batches the rest into a second onChange). Two plain
// useState updaters — setHistory keyed off a separately-closed-over
// historyIdx — would both read the SAME stale historyIdx in that case: the
// second call's `prev.slice(0, historyIdx + 1)` truncates away the first
// call's freshly-pushed entry even though historyIdx itself gets bumped
// twice, leaving idx pointing one past the end of the array and `model`
// silently undefined (see ModelDetail.jsx's `historyHook.model || rawModel`
// fallback — that used to mean "session's edits vanish, revert to the
// as-loaded model"). Routing every push/undo/redo through dispatch means
// each action reducer runs against the latest state in sequence, however
// many fire in the same tick.
function historyReducer(state, action) {
  switch (action.type) {
    case 'push': {
      // 3B (UX-18): a keystroke that matches the previous push's signature
      // within the window REPLACES the top entry instead of appending —
      // the first keystroke of a burst still appends (so undo returns to
      // the pre-typing state), and only while sitting at the top of the
      // stack (never right after an undo/redo, which clears the signature
      // below — replacing there would eat the state the user just
      // restored).
      const sig = coalesceSignature(state.history[state.idx], action.model);
      const atTop = state.idx === state.history.length - 1;
      if (sig && atTop && sig === state.lastPushSig && (action.at - state.lastPushAt) < COALESCE_WINDOW_MS) {
        const next = state.history.slice();
        next[state.idx] = action.model;
        return { ...state, history: next, lastPushAt: action.at };
      }
      const truncated = state.history.slice(0, state.idx + 1);
      const next = [...truncated, action.model].slice(-MAX_HISTORY);
      return { ...state, history: next, idx: next.length - 1, lastPushSig: sig, lastPushAt: action.at };
    }
    case 'undo':
      return { ...state, idx: Math.max(0, state.idx - 1), restoreToken: state.restoreToken + 1, lastPushSig: null };
    case 'redo':
      return { ...state, idx: Math.min(state.history.length - 1, state.idx + 1), restoreToken: state.restoreToken + 1, lastPushSig: null };
    default:
      return state;
  }
}

export function useModelHistory(initialModel) {
  const [state, dispatch] = useReducer(historyReducer, initialModel, m => ({
    history: [m], idx: 0,
    // Bumped only by undo/redo (never by pushChange) — VisualDesigner's canvas
    // sync effect keys off this in addition to structureKey(model), because
    // structureKey deliberately excludes node x/y (so ordinary dragging isn't
    // fought by the sync effect). An undo/redo that only changes positions
    // (e.g. reverting an auto-layout or a drag) leaves structureKey unchanged,
    // so without this token the canvas would never re-render the reverted
    // positions even though model.graph.nodes did revert.
    restoreToken: 0,
    lastPushSig: null, lastPushAt: 0, // 3B (UX-18): coalescing bookkeeping — see historyReducer's push case
  }));

  const model = state.history[state.idx];

  const pushChange = useCallback((updatedModel) => dispatch({ type: 'push', model: updatedModel, at: Date.now() }), []);
  const undo = useCallback(() => dispatch({ type: 'undo' }), []);
  const redo = useCallback(() => dispatch({ type: 'redo' }), []);

  const canUndo = state.idx > 0;
  const canRedo = state.idx < state.history.length - 1;

  return { model, pushChange, undo, redo, canUndo, canRedo, restoreToken: state.restoreToken };
}
