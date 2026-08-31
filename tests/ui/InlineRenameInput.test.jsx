import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import InlineRenameInput from '../../src/ui/shared/InlineRenameInput.jsx';

afterEach(cleanup);

// Shared onBlur-commit rename field, extracted from HistoryPanel.jsx and
// VersionHistoryPanel.jsx's near-identical inputs — this covers the
// behavior both call sites relied on (unchanged) plus the new hover
// affordance those two never had (see the component's own header comment
// for why "editable-only-on-focus, invisible until then" was the actual
// reported gap, not a missing rename feature).
describe('InlineRenameInput', () => {
  test('renders the current value in a labeled textbox', () => {
    render(<InlineRenameInput value="My Run" onRename={vi.fn()} />);
    const input = screen.getByRole('textbox', { name: 'Rename My Run' });
    expect(input.value).toBe('My Run');
  });

  test('a custom ariaLabel overrides the default "Rename <value>"', () => {
    render(<InlineRenameInput value="My Run" ariaLabel="Rename this run" onRename={vi.fn()} />);
    expect(screen.getByRole('textbox', { name: 'Rename this run' })).toBeTruthy();
  });

  test('committing a changed, non-empty value on blur calls onRename with the trimmed text', () => {
    const onRename = vi.fn();
    render(<InlineRenameInput value="My Run" onRename={onRename} />);
    const input = screen.getByRole('textbox', { name: 'Rename My Run' });
    fireEvent.change(input, { target: { value: '  Renamed  ' } });
    fireEvent.blur(input);
    expect(onRename).toHaveBeenCalledWith('Renamed');
  });

  test('blurring with the value unchanged does not call onRename', () => {
    const onRename = vi.fn();
    render(<InlineRenameInput value="My Run" onRename={onRename} />);
    const input = screen.getByRole('textbox', { name: 'Rename My Run' });
    fireEvent.focus(input);
    fireEvent.blur(input);
    expect(onRename).not.toHaveBeenCalled();
  });

  test('blurring with an empty/whitespace-only value does not call onRename', () => {
    const onRename = vi.fn();
    render(<InlineRenameInput value="My Run" onRename={onRename} />);
    const input = screen.getByRole('textbox', { name: 'Rename My Run' });
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.blur(input);
    expect(onRename).not.toHaveBeenCalled();
  });

  test('the pencil affordance icon is present (even before hover) so it can be located by assistive/visual tooling', () => {
    // The icon itself is decorative (aria-hidden, no separate click
    // behavior — the input's own aria-label already names the field) and
    // fades in via opacity on hover/focus rather than mount/unmount, so
    // it's always in the DOM; this just guards it renders at all.
    const { container } = render(<InlineRenameInput value="My Run" onRename={vi.fn()} />);
    expect(container.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
  });
});
