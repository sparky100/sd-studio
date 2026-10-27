import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ModelHealthBanner from '../../src/ui/shared/ModelHealthBanner.jsx';

afterEach(cleanup);

describe('ModelHealthBanner — execution blockers only', () => {
  test('renders nothing for a clean model or non-blocking warnings', () => {
    const { container, rerender } = render(<ModelHealthBanner />);
    expect(container.firstChild).toBeNull();
    rerender(<ModelHealthBanner warnings={["Evidence 'source': has no title.", "Stock 's': no units defined."]} />);
    expect(container.firstChild).toBeNull();
  });

  test('keeps errors visible, actionable and non-dismissible even alongside warnings', () => {
    const review = vi.fn();
    render(<ModelHealthBanner errors={['bad equation']} warnings={['advice']} dismissible onReviewHealth={review} />);
    const banner = screen.getByRole('button', { name: '1 error — model cannot run — review in Model panel' });
    expect(banner.tabIndex).toBe(0);
    expect(screen.queryByLabelText('Dismiss warnings')).toBeNull();
    fireEvent.click(banner);
    expect(review).toHaveBeenCalledTimes(1);
  });

  test('supports keyboard navigation to blocker details', () => {
    const review = vi.fn();
    render(<ModelHealthBanner errors={['bad equation', 'missing reference']} onReviewHealth={review} />);
    const banner = screen.getByRole('button', { name: /2 errors — model cannot run/ });
    fireEvent.keyDown(banner, { key: 'Enter' });
    fireEvent.keyDown(banner, { key: ' ' });
    expect(review).toHaveBeenCalledTimes(2);
  });

  test('shows a blocker as soon as errors appear and removes it when they are fixed', () => {
    const { container, rerender } = render(<ModelHealthBanner warnings={['advice']} />);
    rerender(<ModelHealthBanner errors={['bad equation']} />);
    expect(screen.getByText(/model cannot run/)).toBeTruthy();
    rerender(<ModelHealthBanner warnings={['advice']} />);
    expect(container.firstChild).toBeNull();
  });
});
