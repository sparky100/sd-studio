import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ToolbarToggleButton from '../../src/ui/visual-designer/panels/ToolbarToggleButton.jsx';

afterEach(cleanup);

describe('ToolbarToggleButton', () => {
  test('reflects pressed state via aria-pressed', () => {
    const { rerender } = render(<ToolbarToggleButton pressed={false} onClick={() => {}} label="Causal links" />);
    expect(screen.getByRole('button').getAttribute('aria-pressed')).toBe('false');
    rerender(<ToolbarToggleButton pressed onClick={() => {}} label="Causal links" />);
    expect(screen.getByRole('button').getAttribute('aria-pressed')).toBe('true');
  });

  test('clicking calls onClick', () => {
    const onClick = vi.fn();
    render(<ToolbarToggleButton pressed={false} onClick={onClick} label="Causal links" />);
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('shows a badge when provided, omits it when null', () => {
    const { rerender } = render(<ToolbarToggleButton pressed={false} onClick={() => {}} label="Causal links" badge={5} />);
    expect(screen.getByText('5')).toBeTruthy();
    rerender(<ToolbarToggleButton pressed={false} onClick={() => {}} label="Causal links" badge={null} />);
    expect(screen.queryByText('5')).toBeNull();
  });

  test('title overrides label for the tooltip/aria-label, defaults to label otherwise', () => {
    const { rerender } = render(<ToolbarToggleButton pressed={false} onClick={() => {}} label="Loop labels" title="Loop labels (R/B) on canvas" />);
    expect(screen.getByLabelText('Loop labels (R/B) on canvas')).toBeTruthy();
    rerender(<ToolbarToggleButton pressed={false} onClick={() => {}} label="Causal links" />);
    expect(screen.getByLabelText('Causal links')).toBeTruthy();
  });
});
