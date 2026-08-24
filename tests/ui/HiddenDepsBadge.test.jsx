import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import HiddenDepsBadge from '../../src/ui/visual-designer/nodes/HiddenDepsBadge.jsx';

afterEach(cleanup);

// Regression (UX-30 aria-label audit): same gap class as ReferenceModeBadge
// — a clickable div with only a `title`, no accessible name, role, or
// keyboard path.
describe('HiddenDepsBadge — keyboard-operable and named (UX-30)', () => {
  const deps = [{ id: 'a1', name: 'birth_rate' }, { id: 'a2', name: 'death_rate' }];

  test('exposes role=button, is tab-reachable, and names the hidden dependencies', () => {
    render(<HiddenDepsBadge hiddenDeps={deps} onFocus={() => {}} />);
    const badge = screen.getByRole('button', { name: 'Fed by 2 hidden variables: birth_rate, death_rate' });
    expect(badge.tabIndex).toBe(0);
  });

  test('click focuses the hidden dependencies', () => {
    const onFocus = vi.fn();
    render(<HiddenDepsBadge hiddenDeps={deps} onFocus={onFocus} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onFocus).toHaveBeenCalledTimes(1);
  });

  test('Enter/Space focus the hidden dependencies too', () => {
    const onFocus = vi.fn();
    render(<HiddenDepsBadge hiddenDeps={deps} onFocus={onFocus} />);
    const badge = screen.getByRole('button');
    fireEvent.keyDown(badge, { key: 'Enter' });
    fireEvent.keyDown(badge, { key: ' ' });
    expect(onFocus).toHaveBeenCalledTimes(2);
  });

  test('renders nothing when there are no hidden dependencies', () => {
    const { container } = render(<HiddenDepsBadge hiddenDeps={[]} onFocus={() => {}} />);
    expect(container.firstChild).toBeNull();
  });
});
