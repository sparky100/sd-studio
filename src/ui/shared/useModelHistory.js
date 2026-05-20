import { useState, useCallback } from 'react';

const MAX_HISTORY = 50;

export function useModelHistory(initialModel) {
  const [history, setHistory] = useState([initialModel]);
  const [historyIdx, setHistoryIdx] = useState(0);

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
  }, []);

  const redo = useCallback(() => {
    setHistory(h => {
      setHistoryIdx(prev => Math.min(h.length - 1, prev + 1));
      return h;
    });
  }, []);

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx < history.length - 1;

  return { model, pushChange, undo, redo, canUndo, canRedo };
}
