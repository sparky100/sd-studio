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

    test('an unbacked link shows the same "no evidence" tooltip the canvas edge uses', () => {
      render(<LoopsPanel {...baseProps} causalLinks={causalLinks} onDeleteLink={vi.fn()} />);
      const row = screen.getByText('deaths → Population').closest('div');
      expect(row.title).toBe('No evidence or assumption backs this link yet');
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
});
