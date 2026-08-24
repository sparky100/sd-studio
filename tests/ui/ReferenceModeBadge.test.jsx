import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ReferenceModeBadge from '../../src/ui/visual-designer/nodes/ReferenceModeBadge.jsx';

afterEach(cleanup);

// Regression (UX-30 aria-label audit, surfaced alongside UX-28/UX-29): this
// badge was a clickable div with a `title` but no accessible name, role, or
// keyboard path at all — mouse-only, same class of gap as the polarity
// badge (UX-28), just never previously flagged as its own finding.
describe('ReferenceModeBadge — keyboard-operable and named (UX-30)', () => {
  test('exposes role=button, is tab-reachable, and has an accessible name', () => {
    render(<ReferenceModeBadge referenceMode={{ id: 'rm1' }} onSelect={() => {}} />);
    const badge = screen.getByRole('button', { name: 'View reference mode' });
    expect(badge.tabIndex).toBe(0);
  });

  test('click selects the reference mode', () => {
    const onSelect = vi.fn();
    render(<ReferenceModeBadge referenceMode={{ id: 'rm1' }} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onSelect).toHaveBeenCalledWith('rm1');
  });

  test('Enter/Space select the reference mode too', () => {
    const onSelect = vi.fn();
    render(<ReferenceModeBadge referenceMode={{ id: 'rm1' }} onSelect={onSelect} />);
    const badge = screen.getByRole('button');
    fireEvent.keyDown(badge, { key: 'Enter' });
    fireEvent.keyDown(badge, { key: ' ' });
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  test('renders nothing when there is no reference mode', () => {
    const { container } = render(<ReferenceModeBadge referenceMode={null} onSelect={() => {}} />);
    expect(container.firstChild).toBeNull();
  });
});
