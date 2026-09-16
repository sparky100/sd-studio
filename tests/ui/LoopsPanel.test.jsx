import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, cleanup, screen } from '@testing-library/react';
import LoopsPanel from '../../src/ui/visual-designer/panels/LoopsPanel.jsx';

// Step 4 (design-panel-consolidation sprint) trimmed this down to a
// READONLY-ONLY floating wrapper: Design mode's own Links/Loops/Patterns
// content lives in RightPanel's Model tab instead (ModelTab.jsx, built
// from the same LinksSection/LoopsSection/PatternsSection this file
// delegates to — see those files' own test coverage for the row-level
// filter/sort/hover/expand/grouping logic; this file only covers what's
// specific to this wrapper: gating, resize, and that it renders each
// section's header + delegates its content).

// jsdom has no PointerEvent constructor — dispatch a native MouseEvent with
// the pointer event's type instead, same helper VisualDesignerResize.test.jsx
// uses for the Explorer/Inspector resize handles this panel's own resize
// mirrors.
function firePointer(el, type, init) {
  fireEvent(el, new window.MouseEvent(type, { bubbles: true, cancelable: true, composed: true, ...init }));
}

afterEach(() => {
  cleanup();
  try { localStorage.clear(); } catch { /* ignore */ }
});

const model = { stocks: [], flows: [] };
const allLoops = [
  { id: 'R1', label: 'R1', nodeIds: ['s1', 'a1'], stableId: 'stable-r1', type: 'R' },
  { id: 'B1', label: 'B1', nodeIds: ['s2', 'a2'], stableId: 'stable-b1', type: 'B' },
];
const causalLinks = [
  { id: 'cl1', polarity: '+', unbacked: false, fromId: 'a1', toId: 's1', fromName: 'births', toName: 'Population', fromKind: 'auxiliary', toKind: 'stock' },
];
const nameOf = id => ({ s1: 'Population', a1: 'births', s2: 'Inventory', a2: 'adjustment' }[id] || id);

const baseProps = { allLoops: [], causalLinks: [], model, nameOf, showCausalLinks: true, archetypeHints: [] };

describe('LoopsPanel (readOnly floating wrapper)', () => {
  test('renders nothing when showCausalLinks is off, regardless of content', () => {
    const { container } = render(<LoopsPanel {...baseProps} allLoops={allLoops} causalLinks={causalLinks} showCausalLinks={false} />);
    expect(container.firstChild).toBeNull();
  });

  test('renders nothing when there is nothing to show at all, even with the overlay on', () => {
    const { container } = render(<LoopsPanel {...baseProps} />);
    expect(container.firstChild).toBeNull();
  });

  test('renders a "Links" header + LinksSection content when there are causal links', () => {
    render(<LoopsPanel {...baseProps} causalLinks={causalLinks} />);
    expect(screen.getByText('Links')).toBeTruthy();
    expect(screen.getByTitle('births → Population')).toBeTruthy();
  });

  test('renders a "Loops" header + LoopsSection content when there are loops', () => {
    render(<LoopsPanel {...baseProps} allLoops={allLoops} />);
    expect(screen.getByText('Loops')).toBeTruthy();
    expect(screen.getByText('R1 · 2 variables')).toBeTruthy();
  });

  test('renders PatternsSection when there are archetype hints', () => {
    render(<LoopsPanel {...baseProps} allLoops={allLoops} archetypeHints={[{ archetypeName: 'Limits to Growth', hint: 'x', loopIds: ['R1'] }]} />);
    expect(screen.getByText('Patterns (1)')).toBeTruthy();
  });

  test('the Links header collapses/expands its rows, keeping the header', () => {
    render(<LoopsPanel {...baseProps} causalLinks={causalLinks} />);
    expect(screen.getByTitle('births → Population')).toBeTruthy();
    fireEvent.click(screen.getByText('Links'));
    expect(screen.queryByTitle('births → Population')).toBeNull();
    expect(screen.getByText('Links')).toBeTruthy();
    fireEvent.click(screen.getByText('Links'));
    expect(screen.getByTitle('births → Population')).toBeTruthy();
  });

  test('the Loops header collapses/expands its rows, keeping the header', () => {
    render(<LoopsPanel {...baseProps} allLoops={allLoops} />);
    expect(screen.getByText('R1 · 2 variables')).toBeTruthy();
    fireEvent.click(screen.getByText('Loops'));
    expect(screen.queryByText('R1 · 2 variables')).toBeNull();
    fireEvent.click(screen.getByText('Loops'));
    expect(screen.getByText('R1 · 2 variables')).toBeTruthy();
  });

  test('delete buttons are absent when onDeleteLink is not provided (read-only)', () => {
    render(<LoopsPanel {...baseProps} causalLinks={causalLinks} />);
    expect(screen.queryByTitle(/Delete link/)).toBeNull();
  });

  test('delete buttons appear when onDeleteLink IS provided', () => {
    render(<LoopsPanel {...baseProps} causalLinks={causalLinks} onDeleteLink={vi.fn()} />);
    expect(screen.getByTitle('Delete link: births → Population')).toBeTruthy();
  });

  describe('resize handle', () => {
    test('defaults to the old fixed 200px width when nothing is saved', () => {
      render(<LoopsPanel {...baseProps} causalLinks={causalLinks} />);
      const handle = screen.getByRole('separator', { name: /resize causal links panel/i });
      expect(parseInt(handle.parentElement.style.width, 10)).toBe(200);
    });

    test('is keyboard-focusable with separator semantics', () => {
      render(<LoopsPanel {...baseProps} causalLinks={causalLinks} />);
      const handle = screen.getByRole('separator', { name: /resize causal links panel/i });
      expect(handle.tabIndex).toBe(0);
      expect(handle.getAttribute('aria-orientation')).toBe('vertical');
    });

    test('ArrowLeft grows the panel (docked right, so growing is leftward), ArrowRight shrinks it', () => {
      localStorage.setItem('sd.loopsPanelWidth', '300');
      render(<LoopsPanel {...baseProps} causalLinks={causalLinks} />);
      const handle = screen.getByRole('separator', { name: /resize causal links panel/i });
      const before = parseInt(handle.parentElement.style.width, 10);
      fireEvent.keyDown(handle, { key: 'ArrowLeft' });
      expect(parseInt(handle.parentElement.style.width, 10)).toBe(before + 20);
      fireEvent.keyDown(handle, { key: 'ArrowRight' });
      fireEvent.keyDown(handle, { key: 'ArrowRight' });
      expect(parseInt(handle.parentElement.style.width, 10)).toBe(before - 20);
    });

    test('dragging the handle (pointer events) resizes the panel and persists to localStorage', () => {
      render(<LoopsPanel {...baseProps} causalLinks={causalLinks} />);
      const handle = screen.getByRole('separator', { name: /resize causal links panel/i });
      const before = parseInt(handle.parentElement.style.width, 10);
      firePointer(handle, 'pointerdown', { clientX: 200 });
      firePointer(handle, 'pointermove', { clientX: 140 }); // moving LEFT grows it (handle is on the left edge)
      expect(parseInt(handle.parentElement.style.width, 10)).toBe(before + 60);
      firePointer(handle, 'pointerup', { clientX: 140 });
      expect(localStorage.getItem('sd.loopsPanelWidth')).toBe(String(before + 60));
    });

    test('width is clamped to WIDTH_MAX (480) even when dragged far past it', () => {
      render(<LoopsPanel {...baseProps} causalLinks={causalLinks} />);
      const handle = screen.getByRole('separator', { name: /resize causal links panel/i });
      firePointer(handle, 'pointerdown', { clientX: 500 });
      firePointer(handle, 'pointermove', { clientX: -1000 }); // way past the max
      expect(parseInt(handle.parentElement.style.width, 10)).toBe(480);
      firePointer(handle, 'pointerup', { clientX: -1000 });
    });

    test('a valid saved width within range is honored on mount', () => {
      localStorage.setItem('sd.loopsPanelWidth', '350');
      render(<LoopsPanel {...baseProps} causalLinks={causalLinks} />);
      const handle = screen.getByRole('separator', { name: /resize causal links panel/i });
      expect(parseInt(handle.parentElement.style.width, 10)).toBe(350);
    });

    test('an out-of-range or corrupt saved width falls back to the default (200px)', () => {
      localStorage.setItem('sd.loopsPanelWidth', '9999');
      render(<LoopsPanel {...baseProps} causalLinks={causalLinks} />);
      const handle = screen.getByRole('separator', { name: /resize causal links panel/i });
      expect(parseInt(handle.parentElement.style.width, 10)).toBe(200);
    });

    test('resize listeners removed on unmount are the exact same ones that were added, even after a re-render (regression)', () => {
      const addSpy = vi.spyOn(window, 'addEventListener');
      const removeSpy = vi.spyOn(window, 'removeEventListener');
      const { unmount, rerender } = render(<LoopsPanel {...baseProps} causalLinks={causalLinks} />);
      const handle = screen.getByRole('separator', { name: /resize causal links panel/i });

      rerender(<LoopsPanel {...baseProps} causalLinks={causalLinks} />); // re-render before the drag starts
      firePointer(handle, 'pointerdown', { clientX: 100 }); // registers window listeners

      const addedMove = addSpy.mock.calls.find(c => c[0] === 'pointermove')?.[1];
      expect(addedMove).toBeTruthy();

      unmount(); // mid-drag unmount

      const removedMove = removeSpy.mock.calls.filter(c => c[0] === 'pointermove').map(c => c[1]);
      expect(removedMove).toContain(addedMove);

      addSpy.mockRestore();
      removeSpy.mockRestore();
    });
  });
});
