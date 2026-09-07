import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ModelHealthBanner from '../../src/ui/shared/ModelHealthBanner.jsx';

// Step 5 (design-panel-consolidation sprint): single-line replacement for
// ValidationPanel's own header+expandable-list treatment, used only for
// ModelDetail.jsx's cross-tab banner. ValidationPanel itself (and its
// other consumers) are untouched — see that file's own test coverage.

afterEach(cleanup);

describe('ModelHealthBanner', () => {
  test('renders nothing when there are no errors or warnings', () => {
    const { container } = render(<ModelHealthBanner errors={[]} warnings={[]} />);
    expect(container.firstChild).toBeNull();
  });

  test('warning copy: single line, no expander, count included', () => {
    render(<ModelHealthBanner errors={[]} warnings={['a', 'b']} />);
    expect(screen.getByText('2 warnings before this model can run — review in Model panel')).toBeTruthy();
    // No expandable list of the individual messages any more.
    expect(screen.queryByText('a')).toBeNull();
    expect(screen.queryByText('b')).toBeNull();
  });

  test('singular warning copy', () => {
    render(<ModelHealthBanner errors={[]} warnings={['a']} />);
    expect(screen.getByText('1 warning before this model can run — review in Model panel')).toBeTruthy();
  });

  test('error copy takes priority over warnings, and is never dismissible', () => {
    render(<ModelHealthBanner errors={['bad eqn']} warnings={['a']} dismissible />);
    expect(screen.getByText('1 error — model cannot run — review in Model panel')).toBeTruthy();
    expect(screen.queryByLabelText('Dismiss warnings')).toBeNull();
  });

  test('clicking the banner calls onReviewHealth', () => {
    const onReviewHealth = vi.fn();
    render(<ModelHealthBanner errors={[]} warnings={['a']} onReviewHealth={onReviewHealth} />);
    fireEvent.click(screen.getByRole('button', { name: /review in Model panel/ }));
    expect(onReviewHealth).toHaveBeenCalledTimes(1);
  });

  test('Enter/Space on the banner also call onReviewHealth (keyboard access)', () => {
    const onReviewHealth = vi.fn();
    render(<ModelHealthBanner errors={[]} warnings={['a']} onReviewHealth={onReviewHealth} />);
    const banner = screen.getByRole('button', { name: /review in Model panel/ });
    fireEvent.keyDown(banner, { key: 'Enter' });
    fireEvent.keyDown(banner, { key: ' ' });
    expect(onReviewHealth).toHaveBeenCalledTimes(2);
  });

  test('is keyboard-focusable (tabIndex 0)', () => {
    render(<ModelHealthBanner errors={[]} warnings={['a']} />);
    expect(screen.getByRole('button', { name: /review in Model panel/ }).tabIndex).toBe(0);
  });

  describe('dismiss (warnings only, never errors)', () => {
    test('dismissible + warning: X hides the banner', () => {
      render(<ModelHealthBanner errors={[]} warnings={['a']} dismissible />);
      fireEvent.click(screen.getByLabelText('Dismiss warnings'));
      expect(screen.queryByText(/review in Model panel/)).toBeNull();
    });

    test('dismissing does not also trigger onReviewHealth (stopPropagation)', () => {
      const onReviewHealth = vi.fn();
      render(<ModelHealthBanner errors={[]} warnings={['a']} dismissible onReviewHealth={onReviewHealth} />);
      fireEvent.click(screen.getByLabelText('Dismiss warnings'));
      expect(onReviewHealth).not.toHaveBeenCalled();
    });

    test('dismissal resets when the warning list changes', () => {
      const { rerender } = render(<ModelHealthBanner errors={[]} warnings={['a']} dismissible />);
      fireEvent.click(screen.getByLabelText('Dismiss warnings'));
      expect(screen.queryByText(/review in Model panel/)).toBeNull();
      rerender(<ModelHealthBanner errors={[]} warnings={['a', 'b']} dismissible />);
      expect(screen.getByText(/review in Model panel/)).toBeTruthy();
    });

    test('not dismissible when dismissible=false (default)', () => {
      render(<ModelHealthBanner errors={[]} warnings={['a']} />);
      expect(screen.queryByLabelText('Dismiss warnings')).toBeNull();
    });
  });
});
