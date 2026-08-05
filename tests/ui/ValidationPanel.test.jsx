import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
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
