import { describe, test, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { useGlobalFocusRing } from '../../src/ui/App.jsx';

afterEach(() => {
  cleanup();
  document.getElementById('sd-focus-ring')?.remove();
});

function Probe({ accent }) {
  useGlobalFocusRing(accent);
  return null;
}

// Regression (UX-32): every text input/textarea/select in this app sets
// `outline: 'none'` inline (no app stylesheet to fall back on), so a
// keyboard user tabbing through any form saw no focus indicator at all.
// App.jsx now injects one global `:focus-visible` rule instead — this
// covers the injection itself; the ~15 inline `outline:'none'` sites were
// removed directly (verified by the acceptance grep in the PR) so this
// rule isn't immediately overridden by an inline style of the same
// specificity-beating kind.
describe('useGlobalFocusRing (UX-32)', () => {
  test('injects a single <style id="sd-focus-ring"> targeting focus-visible on form controls and [tabindex]', () => {
    render(<Probe accent="#3498DB" />);
    const styleEl = document.getElementById('sd-focus-ring');
    expect(styleEl).toBeTruthy();
    expect(styleEl.tagName).toBe('STYLE');
    expect(styleEl.textContent).toContain('input:focus-visible');
    expect(styleEl.textContent).toContain('textarea:focus-visible');
    expect(styleEl.textContent).toContain('select:focus-visible');
    expect(styleEl.textContent).toContain('[tabindex]:focus-visible');
    expect(styleEl.textContent).toContain('outline: 2px solid #3498DB');
  });

  test('reuses the same style element (does not stack duplicates) and updates when the accent changes', () => {
    const { rerender } = render(<Probe accent="#3498DB" />);
    expect(document.querySelectorAll('#sd-focus-ring')).toHaveLength(1);

    rerender(<Probe accent="#E74C3C" />);
    expect(document.querySelectorAll('#sd-focus-ring')).toHaveLength(1);
    expect(document.getElementById('sd-focus-ring').textContent).toContain('outline: 2px solid #E74C3C');
  });
});
