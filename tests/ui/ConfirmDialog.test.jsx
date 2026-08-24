import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ConfirmDialog from '../../src/ui/shared/ConfirmDialog.jsx';

afterEach(cleanup);

// UX-26: shared shell so every window.confirm/window.alert call site can
// get the same themed, keyboard-accessible dialog instead of the native
// browser one — this covers the shell mechanics themselves;
// ConfirmDeleteDialog.test.jsx covers the one existing specialized
// consumer, unaffected by this extraction.
describe('ConfirmDialog (UX-26)', () => {
  test('renders title, body, and both buttons by default', () => {
    render(<ConfirmDialog title="Delete this model?" onClose={() => {}} onConfirm={() => {}}>Are you sure?</ConfirmDialog>);
    expect(screen.getByText('Delete this model?')).toBeTruthy();
    expect(screen.getByText('Are you sure?')).toBeTruthy();
    expect(screen.getByText('Cancel')).toBeTruthy();
    expect(screen.getByText('Confirm')).toBeTruthy();
  });

  test('Cancel calls onClose without calling onConfirm', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<ConfirmDialog title="t" onClose={onClose} onConfirm={onConfirm}>body</ConfirmDialog>);
    fireEvent.click(screen.getByText('Cancel'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  test('the confirm button runs onConfirm then onClose, and a second rapid click is a no-op', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<ConfirmDialog title="t" confirmLabel="Delete" onClose={onClose} onConfirm={onConfirm}>body</ConfirmDialog>);
    const btn = screen.getByText('Delete');
    fireEvent.click(btn);
    fireEvent.click(btn); // double-click guard
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('Escape closes the dialog', () => {
    const onClose = vi.fn();
    render(<ConfirmDialog title="t" onClose={onClose} onConfirm={() => {}}>body</ConfirmDialog>);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('clicking the backdrop closes the dialog', () => {
    const onClose = vi.fn();
    render(<ConfirmDialog title="t" onClose={onClose} onConfirm={() => {}}>body</ConfirmDialog>);
    fireEvent.click(screen.getByRole('presentation'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('cancelLabel={null} renders a single acknowledgement button (alert mode) — no onConfirm needed', () => {
    const onClose = vi.fn();
    render(<ConfirmDialog title="Heads up" cancelLabel={null} confirmLabel="OK" onClose={onClose}>Something went wrong.</ConfirmDialog>);
    expect(screen.queryByText('Cancel')).toBeNull();
    const btn = screen.getByText('OK');
    fireEvent.click(btn);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('danger styles the confirm button destructively', () => {
    render(<ConfirmDialog title="t" danger confirmLabel="Delete" onClose={() => {}} onConfirm={() => {}}>body</ConfirmDialog>);
    const btn = screen.getByText('Delete');
    // Rendered via useTheme()'s fallback (dark palette) outside a provider.
    expect(btn.style.background).toBe('rgb(248, 81, 73)'); // dark palette's danger token
  });
});
