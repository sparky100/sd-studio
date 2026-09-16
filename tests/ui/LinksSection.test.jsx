import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import LinksSection from '../../src/ui/visual-designer/panels/LinksSection.jsx';

// Content-only component (Step 4, design-panel-consolidation sprint) shared
// by ModelTab.jsx's Links section and the readOnly LoopsPanel.jsx — this
// file covers its own filter/sort/hover-delete/select logic directly,
// independent of whichever chrome wraps it.
//
// Each row's "X → Y" text is split across two independently-clickable
// spans (so a click can tell fromName from toName apart), which means
// Testing Library's getByText can't match the combined string as one node
// (its default text extraction only looks at an element's OWN direct text
// children, not nested elements' text — see LinksSection.jsx itself). The
// row's own `title` attribute carries the exact same "X → Y[...]" string
// and isn't affected by that, so tests below look rows up by title
// instead of by their (split) visible text.

afterEach(cleanup);

const causalLinks = [
  { id: 'cl1', polarity: '+', unbacked: false, fromId: 'a1', toId: 's1', fromName: 'births', toName: 'Population', fromKind: 'auxiliary', toKind: 'stock' },
  { id: 'cl2', polarity: '-', unbacked: true, fromId: 'a2', toId: 's1', fromName: 'deaths', toName: 'Population', fromKind: 'auxiliary', toKind: 'stock' },
];
const variables = [
  { id: 's1', name: 'Population' }, { id: 'a1', name: 'births' }, { id: 'a2', name: 'deaths' }, { id: 'a3', name: 'adoption rate' },
];

// Every link row's title starts with "<fromName> → <toName>" — order-checks
// below read titles off the container in DOM order rather than the (split)
// visible text.
function rowTitles(container) {
  return [...container.querySelectorAll('[title]')].map(el => el.title).filter(t => t.includes(' → '));
}

describe('LinksSection', () => {
  test('lists every link by name', () => {
    render(<LinksSection causalLinks={causalLinks} variables={variables} />);
    expect(screen.getByTitle('births → Population')).toBeTruthy();
    expect(screen.getByTitle('deaths → Population — no evidence or assumption backs this link yet')).toBeTruthy();
  });

  test('shows an empty state when there are no links', () => {
    render(<LinksSection causalLinks={[]} variables={variables} />);
    expect(screen.getByText(/No causal links yet/)).toBeTruthy();
  });

  test('the polarity badge carries an explanatory tooltip instead of a shared paragraph', () => {
    render(<LinksSection causalLinks={causalLinks} variables={variables} />);
    const badge = screen.getByText('+');
    expect(badge.title).toMatch(/increases.*decreases/i);
  });

  describe('delete control (hover/focus only)', () => {
    test('delete buttons are absent entirely when onDeleteLink is not provided', () => {
      render(<LinksSection causalLinks={causalLinks} variables={variables} />);
      expect(screen.queryByTitle(/Delete link/)).toBeNull();
    });

    test('present but invisible (opacity 0) until hovered or focused', () => {
      render(<LinksSection causalLinks={causalLinks} variables={variables} onDeleteLink={vi.fn()} />);
      const btn = screen.getByTitle('Delete link: births → Population');
      expect(btn.style.opacity).toBe('0');
      fireEvent.mouseEnter(btn.closest('div'));
      expect(btn.style.opacity).toBe('1');
      fireEvent.mouseLeave(btn.closest('div'));
      expect(btn.style.opacity).toBe('0');
    });

    test('clicking delete calls onDeleteLink with that link\'s id only', () => {
      const onDeleteLink = vi.fn();
      render(<LinksSection causalLinks={causalLinks} variables={variables} onDeleteLink={onDeleteLink} />);
      fireEvent.click(screen.getByTitle('Delete link: deaths → Population'));
      expect(onDeleteLink).toHaveBeenCalledTimes(1);
      expect(onDeleteLink).toHaveBeenCalledWith('cl2');
    });
  });

  describe('clicking a variable name', () => {
    test('clicking the "from" name selects it with its kind', () => {
      const onSelect = vi.fn();
      render(<LinksSection causalLinks={causalLinks} variables={variables} onSelect={onSelect} />);
      fireEvent.click(screen.getByText('births'));
      expect(onSelect).toHaveBeenCalledWith('a1', 'auxiliary');
    });

    test('clicking the "to" name selects IT, not the "from" one', () => {
      const onSelect = vi.fn();
      render(<LinksSection causalLinks={causalLinks} variables={variables} onSelect={onSelect} />);
      fireEvent.click(screen.getAllByText('Population')[0]);
      expect(onSelect).toHaveBeenCalledWith('s1', 'stock');
    });
  });

  describe('variable filter (type-ahead)', () => {
    test('typing shows matching suggestions', () => {
      render(<LinksSection causalLinks={causalLinks} variables={variables} />);
      fireEvent.change(screen.getByLabelText('Filter links by variable'), { target: { value: 'birth' } });
      expect(screen.getByRole('option', { name: 'births' })).toBeTruthy();
    });

    test('picking a suggestion filters the list to only links touching that variable (in and out)', () => {
      render(<LinksSection causalLinks={causalLinks} variables={variables} />);
      fireEvent.change(screen.getByLabelText('Filter links by variable'), { target: { value: 'births' } });
      fireEvent.mouseDown(screen.getByRole('option', { name: 'births' }));
      expect(screen.getByTitle('births → Population')).toBeTruthy();
      expect(screen.queryByTitle(/^deaths/)).toBeNull();
    });

    test('a variable with zero links shows the "no links touch this variable" empty state', () => {
      render(<LinksSection causalLinks={causalLinks} variables={variables} />);
      fireEvent.change(screen.getByLabelText('Filter links by variable'), { target: { value: 'adoption' } });
      fireEvent.mouseDown(screen.getByRole('option', { name: 'adoption rate' }));
      expect(screen.getByText(/No links touch this variable/)).toBeTruthy();
    });

    test('clearing the filter restores the full list', () => {
      render(<LinksSection causalLinks={causalLinks} variables={variables} />);
      fireEvent.change(screen.getByLabelText('Filter links by variable'), { target: { value: 'births' } });
      fireEvent.mouseDown(screen.getByRole('option', { name: 'births' }));
      expect(screen.queryByTitle(/^deaths/)).toBeNull();
      fireEvent.click(screen.getByLabelText('Clear variable filter'));
      expect(screen.getByTitle(/^deaths/)).toBeTruthy();
    });
  });

  describe('sort by polarity', () => {
    test('unchecked (default) keeps the model order', () => {
      const { container } = render(<LinksSection causalLinks={causalLinks} variables={variables} />);
      expect(rowTitles(container)[0]).toMatch(/^births/);
    });

    test('checking it groups + links before - links', () => {
      const mixed = [causalLinks[1], causalLinks[0]]; // - link first in model order
      const { container } = render(<LinksSection causalLinks={mixed} variables={variables} />);
      expect(rowTitles(container)[0]).toMatch(/^deaths/); // model order, unsorted
      fireEvent.click(screen.getByLabelText('Sort by polarity'));
      expect(rowTitles(container)[0]).toMatch(/^births/); // '+' link now first
    });
  });
});
