import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import PatternsSection from '../../src/ui/visual-designer/panels/PatternsSection.jsx';

afterEach(cleanup);

describe('PatternsSection', () => {
  test('renders nothing when there are no archetype hints', () => {
    const { container } = render(<PatternsSection archetypeHints={[]} />);
    expect(container.firstChild).toBeNull();
  });

  test('collapsed by default, expands to explain itself and list hints', () => {
    render(<PatternsSection archetypeHints={[{ archetypeName: 'Limits to Growth', hint: 'A growth constraint kicks in.', loopIds: ['R1', 'B1'] }]} />);
    expect(screen.queryByText(/known system archetypes/)).toBeNull();
    fireEvent.click(screen.getByText('Patterns (1)'));
    expect(screen.getByText(/known system archetypes/)).toBeTruthy();
    expect(screen.getByText('Limits to Growth')).toBeTruthy();
  });

  test('hovering a hint calls onHoverPattern with its loopIds, then null on leave', () => {
    const onHoverPattern = vi.fn();
    render(<PatternsSection archetypeHints={[{ archetypeName: 'Limits to Growth', hint: 'x', loopIds: ['R1', 'B1'] }]} onHoverPattern={onHoverPattern} />);
    fireEvent.click(screen.getByText('Patterns (1)'));
    const row = screen.getByText('Limits to Growth').closest('div');
    fireEvent.mouseEnter(row);
    expect(onHoverPattern).toHaveBeenCalledWith(['R1', 'B1']);
    fireEvent.mouseLeave(row);
    expect(onHoverPattern).toHaveBeenCalledWith(null);
  });
});
