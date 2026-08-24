// @vitest-environment jsdom
import { describe, test, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useModelHistory } from '../../src/ui/shared/useModelHistory.js';

describe('useModelHistory', () => {
  test('push, undo, redo move through history as expected', () => {
    const { result } = renderHook(() => useModelHistory({ v: 0 }));
    act(() => result.current.pushChange({ v: 1 }));
    act(() => result.current.pushChange({ v: 2 }));
    expect(result.current.model).toEqual({ v: 2 });
    act(() => result.current.undo());
    expect(result.current.model).toEqual({ v: 1 });
    act(() => result.current.redo());
    expect(result.current.model).toEqual({ v: 2 });
  });

  // Regression: VisualDesigner's multi-select Duplicate can call onChange
  // (-> pushChange) more than once for a single user gesture — once per
  // ghost/sub-model container via duplicateNode, then again for the rest via
  // applyDuplicateSetPatch — all before React re-renders. pushChange used to
  // be a useCallback closing over a single `historyIdx` value, so two calls
  // in the same tick both truncated `history` against the SAME stale index:
  // the second call discarded the first call's freshly-pushed entry while
  // historyIdx was still bumped twice, leaving idx one past the end of the
  // array and `model` (history[idx]) silently undefined — which ModelDetail
  // reads as "no history yet" and falls back to the model as it was when the
  // page first loaded, discarding every edit in the session.
  test('two pushChange calls in the same tick both survive (no lost history entry)', () => {
    const { result } = renderHook(() => useModelHistory({ v: 0 }));
    act(() => {
      result.current.pushChange({ v: 1 });
      result.current.pushChange({ v: 2 });
    });
    expect(result.current.model).toEqual({ v: 2 });
    expect(result.current.canUndo).toBe(true);
    act(() => result.current.undo());
    expect(result.current.model).toEqual({ v: 1 });
    act(() => result.current.undo());
    expect(result.current.model).toEqual({ v: 0 });
  });

  test('three pushChange calls in the same tick all survive', () => {
    const { result } = renderHook(() => useModelHistory({ v: 0 }));
    act(() => {
      result.current.pushChange({ v: 1 });
      result.current.pushChange({ v: 2 });
      result.current.pushChange({ v: 3 });
    });
    expect(result.current.model).toEqual({ v: 3 });
    act(() => result.current.undo());
    act(() => result.current.undo());
    act(() => result.current.undo());
    expect(result.current.model).toEqual({ v: 0 });
    expect(result.current.canUndo).toBe(false);
  });

  test('a push after undo truncates the redo branch, same as a single push would', () => {
    const { result } = renderHook(() => useModelHistory({ v: 0 }));
    act(() => result.current.pushChange({ v: 1 }));
    act(() => result.current.pushChange({ v: 2 }));
    act(() => result.current.undo());
    expect(result.current.model).toEqual({ v: 1 });
    act(() => result.current.pushChange({ v: 9 }));
    expect(result.current.model).toEqual({ v: 9 });
    expect(result.current.canRedo).toBe(false);
    act(() => result.current.undo());
    expect(result.current.model).toEqual({ v: 1 });
  });
});

// 3B (UX-18): consecutive keystrokes into one text field coalesce into a
// single history entry — 50 keystrokes used to evict the structural change
// the user actually needed back.
describe('useModelHistory — text-edit coalescing (UX-18)', () => {
  const base = () => ({
    name: 'M',
    stocks: [{ id: 's1', name: 'Pop', initialEquation: '100' }],
    auxiliaries: [{ id: 'a1', name: 'rate', equation: '0.1' }],
  });

  function editAux(model, equation) {
    return { ...model, auxiliaries: [{ ...model.auxiliaries[0], equation }] };
  }

  test('rapid same-field keystrokes collapse to one entry: undo returns to the pre-typing state', () => {
    const m0 = base();
    const { result } = renderHook(() => useModelHistory(m0));
    act(() => result.current.pushChange(editAux(m0, '0.15')));
    act(() => result.current.pushChange(editAux(m0, '0.155')));
    act(() => result.current.pushChange(editAux(m0, '0.1555')));
    expect(result.current.model.auxiliaries[0].equation).toBe('0.1555');
    act(() => result.current.undo());
    expect(result.current.model).toEqual(m0); // one undo, not three
    expect(result.current.canUndo).toBe(false);
  });

  test('edits to DIFFERENT fields do not coalesce', () => {
    const m0 = base();
    const { result } = renderHook(() => useModelHistory(m0));
    const m1 = editAux(m0, '0.2');
    act(() => result.current.pushChange(m1));
    const m2 = { ...m1, auxiliaries: [{ ...m1.auxiliaries[0], name: 'growth' }] };
    act(() => result.current.pushChange(m2));
    act(() => result.current.undo());
    expect(result.current.model).toEqual(m1); // separate entries
  });

  test('structural changes (add an element) never coalesce', () => {
    const m0 = base();
    const { result } = renderHook(() => useModelHistory(m0));
    const m1 = { ...m0, auxiliaries: [...m0.auxiliaries, { id: 'a2', name: 'x', equation: '1' }] };
    act(() => result.current.pushChange(m1));
    const m2 = { ...m1, auxiliaries: [...m1.auxiliaries, { id: 'a3', name: 'y', equation: '2' }] };
    act(() => result.current.pushChange(m2));
    act(() => result.current.undo());
    expect(result.current.model).toEqual(m1);
  });

  test('a matching keystroke right after undo appends instead of eating the restored state', () => {
    const m0 = base();
    const { result } = renderHook(() => useModelHistory(m0));
    act(() => result.current.pushChange(editAux(m0, '0.2')));
    act(() => result.current.undo());
    act(() => result.current.pushChange(editAux(m0, '0.3')));
    act(() => result.current.undo());
    expect(result.current.model).toEqual(m0); // m0 survived
  });

  test('a pause longer than the coalescing window starts a fresh entry', () => {
    vi.useFakeTimers();
    try {
      const m0 = base();
      const { result } = renderHook(() => useModelHistory(m0));
      act(() => result.current.pushChange(editAux(m0, '0.2')));
      vi.advanceTimersByTime(2000); // > COALESCE_WINDOW_MS
      act(() => result.current.pushChange(editAux(m0, '0.25')));
      act(() => result.current.undo());
      expect(result.current.model.auxiliaries[0].equation).toBe('0.2'); // two entries
    } finally {
      vi.useRealTimers();
    }
  });

  test('a multi-field update on one element (e.g. a propagated rename touching name+equation) does not coalesce', () => {
    const m0 = base();
    const { result } = renderHook(() => useModelHistory(m0));
    const m1 = editAux(m0, '0.2');
    act(() => result.current.pushChange(m1));
    const m2 = { ...m1, auxiliaries: [{ ...m1.auxiliaries[0], name: 'renamed', equation: '0.2 * renamed' }] };
    act(() => result.current.pushChange(m2));
    act(() => result.current.undo());
    expect(result.current.model).toEqual(m1);
  });
});
