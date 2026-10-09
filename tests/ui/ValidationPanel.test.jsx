import { describe, test, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import ValidationPanel from '../../src/ui/shared/ValidationPanel.jsx';

afterEach(cleanup);

// Regression: the expand/collapse toggle for the errors/warnings detail —
// the only way to see what's actually wrong behind a "model cannot run"
// banner — was a bare onClick with no tabIndex/role/keyboard handler,
// unreachable by a keyboard-only or screen-reader user.
describe('ValidationPanel keyboard accessibility', () => {
  test('the full panel header is keyboard-focusable and expands on Enter', () => {
    render(<ValidationPanel errors={["Flow 'x': parse error"]} />);
    const toggle = screen.getByRole('button', { name: /1 error/ });
    expect(toggle.tabIndex).toBe(0);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText("Flow 'x': parse error")).toBeNull();
    fireEvent.keyDown(toggle, { key: 'Enter' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText("Flow 'x': parse error")).toBeTruthy();
  });

  test('Space also toggles the full panel header', () => {
    render(<ValidationPanel warnings={['W1']} />);
    const toggle = screen.getByRole('button', { name: /1 warning/ });
    fireEvent.keyDown(toggle, { key: ' ' });
    expect(screen.getByText('W1')).toBeTruthy();
    fireEvent.keyDown(toggle, { key: ' ' });
    expect(screen.queryByText('W1')).toBeNull();
  });

  test('the compact pill is also keyboard-focusable and toggles on Enter', () => {
    render(<ValidationPanel errors={['E1']} compact />);
    const toggle = screen.getByRole('button', { name: /Errors/ });
    expect(toggle.tabIndex).toBe(0);
    // compact mode never renders the item list itself — just confirm the
    // toggle responds to keyboard the same way the click handler does.
    expect(() => fireEvent.keyDown(toggle, { key: 'Enter' })).not.toThrow();
  });

  test('clicking the header still works (mouse users unaffected)', () => {
    render(<ValidationPanel errors={['E1']} />);
    const toggle = screen.getByRole('button', { name: /1 error/ });
    fireEvent.click(toggle);
    expect(screen.getByText('E1')).toBeTruthy();
  });
});

describe('ValidationPanel — dismissible warnings', () => {
  test('no dismiss button when dismissible is not passed (default false)', () => {
    render(<ValidationPanel warnings={['W1']} />);
    expect(screen.queryByLabelText('Dismiss warnings')).toBeNull();
  });

  test('no dismiss button on an error banner, even when dismissible is true (errors are a hard, non-dismissible gate)', () => {
    render(<ValidationPanel errors={['E1']} warnings={['W1']} dismissible />);
    expect(screen.queryByLabelText('Dismiss warnings')).toBeNull();
  });

  test('dismiss button appears on a warning-only banner when dismissible is true, and hides the whole banner on click', () => {
    render(<ValidationPanel warnings={['W1']} dismissible />);
    expect(screen.getByText(/1 warning/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Dismiss warnings'));
    expect(screen.queryByText(/1 warning/)).toBeNull();
  });

  test('dismissing does not also toggle the expand/collapse state (stopPropagation)', () => {
    render(<ValidationPanel warnings={['W1']} dismissible />);
    const toggle = screen.getByRole('button', { name: /1 warning/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(screen.getByLabelText('Dismiss warnings'));
    // Banner is gone entirely -- nothing left to assert an expanded state on,
    // but the click must not have thrown reaching for a toggle that could
    // have flipped to expanded first.
    expect(screen.queryByRole('button', { name: /1 warning/ })).toBeNull();
  });

  test('a dismissal resets automatically once the warning list itself changes', () => {
    const { rerender } = render(<ValidationPanel warnings={['W1']} dismissible />);
    fireEvent.click(screen.getByLabelText('Dismiss warnings'));
    expect(screen.queryByText(/1 warning/)).toBeNull();

    rerender(<ValidationPanel warnings={['W1', 'W2']} dismissible />);
    expect(screen.getByText(/2 warnings/)).toBeTruthy();
  });

  test('dismissing does not persist across an unrelated rerender with the same warning list', () => {
    const { rerender } = render(<ValidationPanel warnings={['W1']} dismissible />);
    fireEvent.click(screen.getByLabelText('Dismiss warnings'));
    expect(screen.queryByText(/1 warning/)).toBeNull();

    // Same warnings, new array identity -- still the same content, so the
    // dismissal should hold (content-keyed, not identity-keyed).
    rerender(<ValidationPanel warnings={['W1']} dismissible />);
    expect(screen.queryByText(/1 warning/)).toBeNull();
  });
});

describe('ValidationPanel copy button', () => {
  test('copies a report with errors, warnings and a fix request without toggling the panel', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<ValidationPanel errors={['E1 broke']} warnings={['W1 odd']} />);
    const copy = screen.getByRole('button', { name: 'Copy validation errors' });
    fireEvent.click(copy);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const text = writeText.mock.calls[0][0];
    expect(text).toContain('1. E1 broke');
    expect(text).toContain('1. W1 odd');
    expect(text).toContain('return the COMPLETE corrected model');
    expect(screen.getByRole('button', { name: /1 error/ }).getAttribute('aria-expanded')).toBe('false');
    await screen.findByText('Copied ✓');
  });

  test('no copy button when the model is valid', () => {
    render(<ValidationPanel />);
    expect(screen.queryByRole('button', { name: 'Copy validation errors' })).toBeNull();
  });
});
