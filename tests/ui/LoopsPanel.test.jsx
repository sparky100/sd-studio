import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, cleanup, screen } from '@testing-library/react';
import LoopsPanel from '../../src/ui/visual-designer/panels/LoopsPanel.jsx';

afterEach(cleanup);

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
});
