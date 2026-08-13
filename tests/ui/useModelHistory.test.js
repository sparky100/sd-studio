// @vitest-environment jsdom
import { describe, test, expect } from 'vitest';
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
