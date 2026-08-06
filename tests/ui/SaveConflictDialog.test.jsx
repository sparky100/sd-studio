import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import SaveConflictDialog from '../../src/ui/shared/SaveConflictDialog.jsx';

afterEach(cleanup);

function renderDialog(overrides = {}) {
  const props = {
    theirName: 'Population Model',
    theirUpdatedAt: '2026-08-06T12:00:00Z',
    busy: false,
    error: '',
    onKeepMine: vi.fn(),
    onTakeTheirs: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  render(<SaveConflictDialog {...props} />);
  return props;
}

describe('SaveConflictDialog', () => {
  test('renders both resolution choices', () => {
    renderDialog();
    expect(screen.getByRole('button', { name: /Discard my changes/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Keep my changes/ })).toBeTruthy();
  });

  test('"Keep my changes" fires onKeepMine, not onTakeTheirs', () => {
    const props = renderDialog();
    fireEvent.click(screen.getByRole('button', { name: /Keep my changes/ }));
    expect(props.onKeepMine).toHaveBeenCalledTimes(1);
    expect(props.onTakeTheirs).not.toHaveBeenCalled();
  });

  test('"Discard my changes" fires onTakeTheirs, not onKeepMine', () => {
    const props = renderDialog();
    fireEvent.click(screen.getByRole('button', { name: /Discard my changes/ }));
    expect(props.onTakeTheirs).toHaveBeenCalledTimes(1);
    expect(props.onKeepMine).not.toHaveBeenCalled();
  });

  test('a double click on the same button fires its action only once', () => {
    const props = renderDialog();
    const btn = screen.getByRole('button', { name: /Keep my changes/ });
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(props.onKeepMine).toHaveBeenCalledTimes(1);
  });

  test('busy disables both action buttons', () => {
    renderDialog({ busy: true });
    expect(screen.getByRole('button', { name: /Discard my changes/ }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: /Keep my changes/ }).disabled).toBe(true);
  });

  test('busy hides the close (✕) button so a save-in-flight can\'t be dismissed mid-flight', () => {
    renderDialog({ busy: true });
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
  });

  test('an error message renders with role="alert"', () => {
    renderDialog({ error: 'Failed to save the backup version — nothing was overwritten.' });
    expect(screen.getByRole('alert').textContent).toMatch(/nothing was overwritten/);
  });

  test('Escape calls onClose when not busy', () => {
    const props = renderDialog();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  test('Escape does nothing while busy', () => {
    const props = renderDialog({ busy: true });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(props.onClose).not.toHaveBeenCalled();
  });

  test('after a failed attempt (error set), the buttons can be clicked again', () => {
    const props = renderDialog({ error: 'Save failed, try again.' });
    fireEvent.click(screen.getByRole('button', { name: /Keep my changes/ }));
    expect(props.onKeepMine).toHaveBeenCalledTimes(1);
  });
});
