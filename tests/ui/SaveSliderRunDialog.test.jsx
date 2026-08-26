import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import SaveSliderRunDialog from '../../src/ui/execute/SaveSliderRunDialog.jsx';

afterEach(cleanup);

describe('SaveSliderRunDialog', () => {
  test('renders with defaultName prefilled', () => {
    render(<SaveSliderRunDialog defaultName="growth_rate = 0.15" onConfirm={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByLabelText('Preview name').value).toBe('growth_rate = 0.15');
  });

  test('typing changes the value', () => {
    render(<SaveSliderRunDialog defaultName="growth_rate = 0.15" onConfirm={vi.fn()} onClose={vi.fn()} />);
    const input = screen.getByLabelText('Preview name');
    fireEvent.change(input, { target: { value: 'Aggressive expansion' } });
    expect(input.value).toBe('Aggressive expansion');
  });

  test('clicking Save calls onConfirm with the current name, then onClose', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<SaveSliderRunDialog defaultName="growth_rate = 0.15" onConfirm={onConfirm} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText('Preview name'), { target: { value: 'Aggressive expansion' } });
    fireEvent.click(screen.getByText('Save'));
    expect(onConfirm).toHaveBeenCalledWith('Aggressive expansion');
    expect(onClose).toHaveBeenCalled();
  });

  test('clicking Cancel calls only onClose', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<SaveSliderRunDialog defaultName="growth_rate = 0.15" onConfirm={onConfirm} onClose={onClose} />);
    fireEvent.click(screen.getByText('Cancel'));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  test('pressing Enter in the input submits', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<SaveSliderRunDialog defaultName="growth_rate = 0.15" onConfirm={onConfirm} onClose={onClose} />);
    const input = screen.getByLabelText('Preview name');
    fireEvent.change(input, { target: { value: 'Aggressive expansion' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onConfirm).toHaveBeenCalledWith('Aggressive expansion');
    expect(onClose).toHaveBeenCalled();
  });

  test('a blank name after trimming falls back to defaultName, not an empty string', () => {
    const onConfirm = vi.fn();
    render(<SaveSliderRunDialog defaultName="growth_rate = 0.15" onConfirm={onConfirm} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Preview name'), { target: { value: '   ' } });
    fireEvent.click(screen.getByText('Save'));
    expect(onConfirm).toHaveBeenCalledWith('growth_rate = 0.15');
  });
});
