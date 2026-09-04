import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, cleanup, screen } from '@testing-library/react';
import LoopsPanel from '../../src/ui/visual-designer/panels/LoopsPanel.jsx';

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

const baseProps = {
  allLoops: [
    { id: 'R1', label: 'R1', nodeIds: ['s1', 'a1', 's1'], stableId: 'stable-r1', type: 'R' },
    { id: 'B1', label: 'B1', nodeIds: ['s2', 'a2', 's2'], stableId: 'stable-b1', type: 'B' },
  ],
  causalLinkCount: 3,
  showCausalLinks: true,
  onToggleShowCausalLinks: vi.fn(),
  onHoverLoop: vi.fn(),
  onSelectLoop: vi.fn(),
  selectedLoopId: null,
  collapsed: false,
  onCollapsedChange: vi.fn(),
  archetypeHints: [],
  onHoverPattern: vi.fn(),
};

const nameOf = id => ({ s1: 'Population', a1: 'births', s2: 'Inventory', a2: 'adjustment' }[id] || id);

describe('LoopsPanel', () => {
  test('renders descriptive loop paths when nameOf is provided', () => {
    render(<LoopsPanel {...baseProps} nameOf={nameOf} />);
    expect(screen.getByText('R: Population → births → Population')).toBeTruthy();
    expect(screen.getByText('B: Inventory → adjustment → Inventory')).toBeTruthy();
  });

  test('falls back to bare node ids when nameOf is absent', () => {
    render(<LoopsPanel {...baseProps} />);
    expect(screen.getByText('R: s1 → a1 → s1')).toBeTruthy();
    expect(screen.getByText('B: s2 → a2 → s2')).toBeTruthy();
  });

  test('truncated loop path shows full path in tooltip', () => {
    render(<LoopsPanel {...baseProps} nameOf={nameOf} />);
    const loopRow = screen.getByText('R: Population → births → Population');
    expect(loopRow.title).toBe('R: Population → births → Population');
  });

  test('clicking a loop calls onSelectLoop with stableId', () => {
    render(<LoopsPanel {...baseProps} nameOf={nameOf} />);
    fireEvent.click(screen.getByText('R: Population → births → Population'));
    expect(baseProps.onSelectLoop).toHaveBeenCalledWith('stable-r1');
  });

  test('hovering a loop calls onHoverLoop with loop id', () => {
    render(<LoopsPanel {...baseProps} nameOf={nameOf} />);
    const row = screen.getByText('R: Population → births → Population');
    fireEvent.mouseEnter(row);
    expect(baseProps.onHoverLoop).toHaveBeenCalledWith('R1');
    fireEvent.mouseLeave(row);
    expect(baseProps.onHoverLoop).toHaveBeenCalledWith(null);
  });

  test('returns null when there are no loops and no causal links', () => {
    const { container } = render(<LoopsPanel {...baseProps} allLoops={[]} causalLinkCount={0} />);
    expect(container.firstChild).toBeNull();
  });

  test('patterns section explains itself when expanded', () => {
    render(<LoopsPanel {...baseProps} archetypeHints={[{ archetypeName: 'Limits to Growth', hint: 'A reinforcing and a balancing loop share a variable — does a growth constraint kick in here?', loopIds: ['R1', 'B1'] }]} />);
    fireEvent.click(screen.getByText(/^Patterns \(1\)$/));
    expect(screen.getByText(/known system archetypes/)).toBeTruthy();
    expect(screen.getByText('Limits to Growth')).toBeTruthy();
  });

  // User report: "can we include the code used in the patterns discussion
  // as well as the text description" — each pattern card now also shows
  // the actual chain of every loop it references (loopIds, keyed by
  // stableId — matching src/engine/archetypes.js's real output shape, not
  // the loop's own display `id`), not just its "R1"/"B1" label.
  describe('Patterns show each referenced loop\'s own chain', () => {
    const hints = [{ archetypeName: 'Limits to Growth', hint: 'share a variable', loopIds: ['stable-r1', 'stable-b1'] }];

    test('renders both loops\' chains inside the pattern card', () => {
      render(<LoopsPanel {...baseProps} nameOf={nameOf} archetypeHints={hints} />);
      fireEvent.click(screen.getByText(/^Patterns \(1\)$/));
      // getAllByText -- the Loops list above renders these exact same strings too.
      expect(screen.getAllByText('R: Population → births → Population').length).toBeGreaterThan(1);
      expect(screen.getAllByText('B: Inventory → adjustment → Inventory').length).toBeGreaterThan(1);
    });

    test('clicking a pattern card calls onSelectPattern with its loopIds', () => {
      const onSelectPattern = vi.fn();
      render(<LoopsPanel {...baseProps} nameOf={nameOf} archetypeHints={hints} onSelectPattern={onSelectPattern} />);
      fireEvent.click(screen.getByText(/^Patterns \(1\)$/));
      fireEvent.click(screen.getByText('Limits to Growth'));
      expect(onSelectPattern).toHaveBeenCalledWith(['stable-r1', 'stable-b1']);
    });

    test('a selected pattern (selectedPatternLoopIds) gets an emphasized (fully opaque) border, unselected a faint one', () => {
      const { rerender } = render(<LoopsPanel {...baseProps} nameOf={nameOf} archetypeHints={hints} onSelectPattern={vi.fn()} />);
      fireEvent.click(screen.getByText(/^Patterns \(1\)$/));
      const card = screen.getByText('Limits to Growth').parentElement;
      expect(card.style.border).toContain('rgba'); // unselected -- faded

      rerender(<LoopsPanel {...baseProps} nameOf={nameOf} archetypeHints={hints} onSelectPattern={vi.fn()} selectedPatternLoopIds={['stable-r1', 'stable-b1']} />);
      expect(card.style.border).not.toContain('rgba'); // selected -- fully opaque
    });

    test('a loop id not present in allLoops is skipped, not crashed on', () => {
      const withMissing = [{ archetypeName: 'Limits to Growth', hint: 'share a variable', loopIds: ['stable-r1', 'nonexistent'] }];
      expect(() => {
        render(<LoopsPanel {...baseProps} nameOf={nameOf} archetypeHints={withMissing} />);
        fireEvent.click(screen.getByText(/^Patterns \(1\)$/));
      }).not.toThrow();
    });
  });

  describe('individual causal links list', () => {
    const causalLinks = [
      { id: 'cl1', polarity: '+', unbacked: false, fromName: 'births', toName: 'Population' },
      { id: 'cl2', polarity: '-', unbacked: true, fromName: 'deaths', toName: 'Population' },
    ];

    test('lists every individual link, not just loops', () => {
      render(<LoopsPanel {...baseProps} nameOf={nameOf} causalLinks={causalLinks} onDeleteLink={vi.fn()} />);
      expect(screen.getByText('Links')).toBeTruthy();
      expect(screen.getByText('births → Population')).toBeTruthy();
      expect(screen.getByText('deaths → Population')).toBeTruthy();
    });

    test('an unbacked link\'s tooltip includes both the full name and the "no evidence" note', () => {
      render(<LoopsPanel {...baseProps} causalLinks={causalLinks} onDeleteLink={vi.fn()} />);
      const row = screen.getByText('deaths → Population').closest('div');
      expect(row.title).toBe('deaths → Population — no evidence or assumption backs this link yet');
    });

    // A backed link previously had no tooltip at all — the only fallback
    // for a name still truncated even at the panel's max resized width was
    // a loop chip's own `title` (unbacked links only). Every row now always
    // shows its full name on hover, matching the loop chips below.
    test('a backed link also shows its full name in the tooltip (not just unbacked ones)', () => {
      render(<LoopsPanel {...baseProps} causalLinks={causalLinks} onDeleteLink={vi.fn()} />);
      const row = screen.getByText('births → Population').closest('div');
      expect(row.title).toBe('births → Population');
    });

    test('clicking a link\'s delete button calls onDeleteLink with that link\'s id, not the others', () => {
      const onDeleteLink = vi.fn();
      render(<LoopsPanel {...baseProps} causalLinks={causalLinks} onDeleteLink={onDeleteLink} />);
      fireEvent.click(screen.getByTitle('Delete link: deaths → Population'));
      expect(onDeleteLink).toHaveBeenCalledTimes(1);
      expect(onDeleteLink).toHaveBeenCalledWith('cl2');
    });

    test('delete buttons are absent when onDeleteLink is not provided (read-only)', () => {
      render(<LoopsPanel {...baseProps} causalLinks={causalLinks} />);
      expect(screen.getByText('births → Population')).toBeTruthy(); // list still shows
      expect(screen.queryByTitle(/Delete link/)).toBeNull();
    });

    test('the Links list is absent entirely when there are no causal links', () => {
      render(<LoopsPanel {...baseProps} causalLinks={[]} onDeleteLink={vi.fn()} />);
      expect(screen.queryByText('Links')).toBeNull();
    });

    test('the Links list is hidden while showCausalLinks is off, same as Loops', () => {
      render(<LoopsPanel {...baseProps} showCausalLinks={false} causalLinks={causalLinks} onDeleteLink={vi.fn()} />);
      expect(screen.queryByText('Links')).toBeNull();
      expect(screen.queryByText('births → Population')).toBeNull();
    });
  });

  // 2G4 (ADR-031/UX-05): the opt-in canvas R/B chip overlay's own toggle.
  describe('Loop labels (R/B) on canvas checkbox', () => {
    test('renders, reflecting showLoopLabels, when there is at least one loop', () => {
      render(<LoopsPanel {...baseProps} showLoopLabels={false} onToggleShowLoopLabels={vi.fn()} />);
      const checkbox = screen.getByLabelText('Loop labels (R/B) on canvas');
      expect(checkbox.checked).toBe(false);
    });

    test('toggling it calls onToggleShowLoopLabels with the new value', () => {
      const onToggleShowLoopLabels = vi.fn();
      render(<LoopsPanel {...baseProps} showLoopLabels={false} onToggleShowLoopLabels={onToggleShowLoopLabels} />);
      fireEvent.click(screen.getByLabelText('Loop labels (R/B) on canvas'));
      expect(onToggleShowLoopLabels).toHaveBeenCalledWith(true);
    });

    test('is absent when there are no loops, even with a handler provided', () => {
      render(<LoopsPanel {...baseProps} allLoops={[]} showLoopLabels={false} onToggleShowLoopLabels={vi.fn()} />);
      expect(screen.queryByLabelText('Loop labels (R/B) on canvas')).toBeNull();
    });

    test('is absent when no handler is provided (read-only-equivalent caller)', () => {
      render(<LoopsPanel {...baseProps} showLoopLabels={false} />);
      expect(screen.queryByLabelText('Loop labels (R/B) on canvas')).toBeNull();
    });

    test('stays independent of the causal-links checkbox -- visible even while showCausalLinks is off', () => {
      render(<LoopsPanel {...baseProps} showCausalLinks={false} showLoopLabels={false} onToggleShowLoopLabels={vi.fn()} />);
      expect(screen.getByLabelText('Loop labels (R/B) on canvas')).toBeTruthy();
    });
  });

  describe('Links and Loops collapse like Patterns', () => {
    const causalLinks = [
      { id: 'cl1', polarity: '+', unbacked: false, fromName: 'births', toName: 'Population' },
    ];

    test('clicking the Links header hides its rows but keeps the header', () => {
      render(<LoopsPanel {...baseProps} nameOf={nameOf} causalLinks={causalLinks} onDeleteLink={vi.fn()} />);
      expect(screen.getByText('births → Population')).toBeTruthy();
      fireEvent.click(screen.getByText('Links'));
      expect(screen.queryByText('births → Population')).toBeNull();
      expect(screen.getByText('Links')).toBeTruthy(); // header stays
      fireEvent.click(screen.getByText('Links'));
      expect(screen.getByText('births → Population')).toBeTruthy(); // re-expands
    });

    test('clicking the Loops header hides its rows but keeps the header', () => {
      render(<LoopsPanel {...baseProps} nameOf={nameOf} />);
      expect(screen.getByText('R: Population → births → Population')).toBeTruthy();
      fireEvent.click(screen.getByText('Loops'));
      expect(screen.queryByText('R: Population → births → Population')).toBeNull();
      expect(screen.getByText('Loops')).toBeTruthy(); // header stays
      fireEvent.click(screen.getByText('Loops'));
      expect(screen.getByText('R: Population → births → Population')).toBeTruthy(); // re-expands
    });
  });

  // Horizontal resize (user report: "the causal links cuts off text - can i
  // strecth the dialog horozontally"). Mirrors VisualDesignerResize.test.jsx's
  // Inspector-panel coverage exactly — this panel's handle sits on its own
  // LEFT edge (docked right), same as Inspector's, so it shares that panel's
  // drag direction and keyboard mapping.
  describe('resize handle', () => {
    test('defaults to the old fixed 200px width when nothing is saved', () => {
      render(<LoopsPanel {...baseProps} nameOf={nameOf} />);
      const handle = screen.getByRole('separator', { name: /resize causal links panel/i });
      expect(parseInt(handle.parentElement.style.width, 10)).toBe(200);
    });

    test('is keyboard-focusable with separator semantics', () => {
      render(<LoopsPanel {...baseProps} nameOf={nameOf} />);
      const handle = screen.getByRole('separator', { name: /resize causal links panel/i });
      expect(handle.tabIndex).toBe(0);
      expect(handle.getAttribute('aria-orientation')).toBe('vertical');
    });

    test('ArrowLeft grows the panel (docked right, so growing is leftward), ArrowRight shrinks it', () => {
      // Starts from a saved mid-range width (not the WIDTH_MIN default) so
      // the shrink half of this test has headroom and doesn't itself get
      // clamped, same as the grow-then-shrink pattern below.
      localStorage.setItem('sd.loopsPanelWidth', '300');
      render(<LoopsPanel {...baseProps} nameOf={nameOf} />);
      const handle = screen.getByRole('separator', { name: /resize causal links panel/i });
      const before = parseInt(handle.parentElement.style.width, 10);
      fireEvent.keyDown(handle, { key: 'ArrowLeft' });
      expect(parseInt(handle.parentElement.style.width, 10)).toBe(before + 20);
      fireEvent.keyDown(handle, { key: 'ArrowRight' });
      fireEvent.keyDown(handle, { key: 'ArrowRight' });
      expect(parseInt(handle.parentElement.style.width, 10)).toBe(before - 20);
    });

    test('dragging the handle (pointer events) resizes the panel and persists to localStorage', () => {
      render(<LoopsPanel {...baseProps} nameOf={nameOf} />);
      const handle = screen.getByRole('separator', { name: /resize causal links panel/i });
      const before = parseInt(handle.parentElement.style.width, 10);
      firePointer(handle, 'pointerdown', { clientX: 200 });
      firePointer(handle, 'pointermove', { clientX: 140 }); // moving LEFT grows it (handle is on the left edge)
      expect(parseInt(handle.parentElement.style.width, 10)).toBe(before + 60);
      firePointer(handle, 'pointerup', { clientX: 140 });
      expect(localStorage.getItem('sd.loopsPanelWidth')).toBe(String(before + 60));
    });

    test('width is clamped to WIDTH_MAX (480) even when dragged far past it', () => {
      render(<LoopsPanel {...baseProps} nameOf={nameOf} />);
      const handle = screen.getByRole('separator', { name: /resize causal links panel/i });
      firePointer(handle, 'pointerdown', { clientX: 500 });
      firePointer(handle, 'pointermove', { clientX: -1000 }); // way past the max
      expect(parseInt(handle.parentElement.style.width, 10)).toBe(480);
      firePointer(handle, 'pointerup', { clientX: -1000 });
    });

    test('a valid saved width within range is honored on mount', () => {
      localStorage.setItem('sd.loopsPanelWidth', '350');
      render(<LoopsPanel {...baseProps} nameOf={nameOf} />);
      const handle = screen.getByRole('separator', { name: /resize causal links panel/i });
      expect(parseInt(handle.parentElement.style.width, 10)).toBe(350);
    });

    test('an out-of-range or corrupt saved width falls back to the default (200px)', () => {
      localStorage.setItem('sd.loopsPanelWidth', '9999');
      render(<LoopsPanel {...baseProps} nameOf={nameOf} />);
      const handle = screen.getByRole('separator', { name: /resize causal links panel/i });
      expect(parseInt(handle.parentElement.style.width, 10)).toBe(200);
    });

    test('resize listeners removed on unmount are the exact same ones that were added, even after a re-render (regression)', () => {
      // Same regression class as VisualDesignerResize.test.jsx's Explorer
      // coverage: a plain (non-memoized) resize handler is a new function
      // every render, so a mount-time cleanup effect would only ever know
      // about the FIRST render's version, leaking a live window listener if
      // the component unmounts mid-drag after any re-render.
      const addSpy = vi.spyOn(window, 'addEventListener');
      const removeSpy = vi.spyOn(window, 'removeEventListener');
      const { unmount, rerender } = render(<LoopsPanel {...baseProps} nameOf={nameOf} />);
      const handle = screen.getByRole('separator', { name: /resize causal links panel/i });

      rerender(<LoopsPanel {...baseProps} nameOf={nameOf} />); // re-render before the drag starts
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
