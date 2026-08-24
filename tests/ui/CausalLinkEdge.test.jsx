import { describe, test, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';

// CausalLinkEdge.jsx never actually mounts a `.react-flow__edge` DOM node
// under this repo's jsdom test setup — VisualDesignerLaneLayout.test.jsx's
// own comment documents why: jsdom has no layout engine, so ResizeObserver
// never fires, React Flow's node registration never completes, and both
// edge components early-return null on `!sourceNode || !targetNode`. So,
// same as that file's approach for the pure edgeCrossesLane predicate, this
// tests CausalLinkEdge in isolation — mocking @xyflow/react's
// useInternalNode (bypassing the ResizeObserver dependency) and
// EdgeLabelRenderer (a portal that needs a live ReactFlow store to find its
// target) down to a plain children pass-through.
vi.mock('@xyflow/react', () => ({
  EdgeLabelRenderer: ({ children }) => children,
  useInternalNode: id => ({
    id,
    type: id === 'n1' ? 'stock' : 'auxiliary',
    measured: { width: 80, height: 50 },
    internals: { positionAbsolute: { x: id === 'n1' ? 0 : 200, y: 0 } },
    data: {},
  }),
}));

const { default: CausalLinkEdge } = await import('../../src/ui/visual-designer/edges/CausalLinkEdge.jsx');

afterEach(cleanup);

function renderEdge(dataOverrides = {}) {
  const onTogglePolarity = vi.fn();
  render(
    <CausalLinkEdge
      id="cl1" source="n1" target="n2"
      data={{ polarity: '+', onTogglePolarity, ...dataOverrides }}
    />,
  );
  return { onTogglePolarity };
}

// Regression (UX-28): the polarity badge used to be a plain clickable `div`
// — no role, no tabIndex, no key handler — so a keyboard-only or switch
// user could neither see nor change causal-link polarity, core model
// semantics.
describe('CausalLinkEdge — polarity badge is keyboard-operable (UX-28)', () => {
  test('badge exposes role=button, is tab-reachable, and names its current polarity', () => {
    renderEdge();
    const badge = screen.getByRole('button', { name: 'Causal link polarity +' });
    expect(badge.tabIndex).toBe(0);
  });

  test('Enter toggles polarity, same as a click', () => {
    const { onTogglePolarity } = renderEdge();
    fireEvent.keyDown(screen.getByRole('button', { name: /Causal link polarity/ }), { key: 'Enter' });
    expect(onTogglePolarity).toHaveBeenCalledWith('cl1', '-');
  });

  test('Space toggles polarity, same as a click', () => {
    const { onTogglePolarity } = renderEdge();
    fireEvent.keyDown(screen.getByRole('button', { name: /Causal link polarity/ }), { key: ' ' });
    expect(onTogglePolarity).toHaveBeenCalledWith('cl1', '-');
  });

  test('an unrelated key does not toggle polarity', () => {
    const { onTogglePolarity } = renderEdge();
    fireEvent.keyDown(screen.getByRole('button', { name: /Causal link polarity/ }), { key: 'Tab' });
    expect(onTogglePolarity).not.toHaveBeenCalled();
  });

  test('toggling from "-" flips back to "+"', () => {
    const { onTogglePolarity } = renderEdge({ polarity: '-' });
    fireEvent.click(screen.getByRole('button', { name: 'Causal link polarity -' }));
    expect(onTogglePolarity).toHaveBeenCalledWith('cl1', '+');
  });

  test('a toggle flashes a transient "Polarity → −" confirmation, which clears itself', () => {
    vi.useFakeTimers();
    try {
      renderEdge();
      fireEvent.click(screen.getByRole('button', { name: /Causal link polarity/ }));
      expect(screen.getByRole('status').textContent).toBe('Polarity → −');
      act(() => { vi.advanceTimersByTime(2000); });
      expect(screen.queryByRole('status')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
