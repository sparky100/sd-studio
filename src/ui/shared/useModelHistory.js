import { useState, useCallback } from 'react';

const MAX_HISTORY = 50;

export function useModelHistory(initialModel) {
  const [history, setHistory] = useState([initialModel]);
  const [historyIdx, setHistoryIdx] = useState(0);
  // Bumped only by undo/redo (never by pushChange) — VisualDesigner's canvas
  // sync effect keys off this in addition to structureKey(model), because
  // structureKey deliberately excludes node x/y (so ordinary dragging isn't
  // fought by the sync effect). An undo/redo that only changes positions
  // (e.g. reverting an auto-layout or a drag) leaves structureKey unchanged,
  // so without this token the canvas would never re-render the reverted
  // positions even though model.graph.nodes did revert.
  const [restoreToken, setRestoreToken] = useState(0);

  const model = history[historyIdx];

  const pushChange = useCallback((updatedModel) => {
    setHistory(prev => {
      const truncated = prev.slice(0, historyIdx + 1);
      const next = [...truncated, updatedModel];
      return next.slice(-MAX_HISTORY);
    });
    setHistoryIdx(prev => Math.min(prev + 1, MAX_HISTORY - 1));
  }, [historyIdx]);

  const undo = useCallback(() => {
    setHistoryIdx(prev => Math.max(0, prev - 1));
    setRestoreToken(t => t + 1);
  }, []);

  const redo = useCallback(() => {
    setHistory(h => {
      setHistoryIdx(prev => Math.min(h.length - 1, prev + 1));
      return h;
    });
    setRestoreToken(t => t + 1);
  }, []);

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx < history.length - 1;

  return { model, pushChange, undo, redo, canUndo, canRedo, restoreToken };
}
