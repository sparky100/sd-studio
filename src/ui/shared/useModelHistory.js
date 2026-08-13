import { useReducer, useCallback } from 'react';

const MAX_HISTORY = 50;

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
      const truncated = state.history.slice(0, state.idx + 1);
      const next = [...truncated, action.model].slice(-MAX_HISTORY);
      return { ...state, history: next, idx: next.length - 1 };
    }
    case 'undo':
      return { ...state, idx: Math.max(0, state.idx - 1), restoreToken: state.restoreToken + 1 };
    case 'redo':
      return { ...state, idx: Math.min(state.history.length - 1, state.idx + 1), restoreToken: state.restoreToken + 1 };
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
  }));

  const model = state.history[state.idx];

  const pushChange = useCallback((updatedModel) => dispatch({ type: 'push', model: updatedModel }), []);
  const undo = useCallback(() => dispatch({ type: 'undo' }), []);
  const redo = useCallback(() => dispatch({ type: 'redo' }), []);

  const canUndo = state.idx > 0;
  const canRedo = state.idx < state.history.length - 1;

  return { model, pushChange, undo, redo, canUndo, canRedo, restoreToken: state.restoreToken };
}
