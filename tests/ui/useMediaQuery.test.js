// @vitest-environment jsdom
// Needs a real `window`/matchMedia to exercise the hook (unlike the rest of
// tests/ui, which only test pure functions exported from UI modules).
import { describe, test, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useMediaQuery } from '../../src/ui/shared/useMediaQuery.js';

function mockMatchMedia(initialMatches) {
  const listeners = new Set();
  let matches = initialMatches;
  const mql = {
    get matches() { return matches; },
    addEventListener: (_, fn) => listeners.add(fn),
    removeEventListener: (_, fn) => listeners.delete(fn),
  };
  window.matchMedia = vi.fn(() => mql);
  return {
    fire(next) { matches = next; listeners.forEach(fn => fn()); },
  };
}

describe('useMediaQuery', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  test('reflects the initial match state', () => {
    mockMatchMedia(true);
    const { result } = renderHook(() => useMediaQuery('(max-width: 640px)'));
    expect(result.current).toBe(true);
  });

  test('updates when the underlying media query changes', () => {
    const control = mockMatchMedia(false);
    const { result } = renderHook(() => useMediaQuery('(max-width: 640px)'));
    expect(result.current).toBe(false);
    act(() => control.fire(true));
    expect(result.current).toBe(true);
  });
});
