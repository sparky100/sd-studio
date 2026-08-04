import { describe, test, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import EquationEditor from '../../src/ui/shared/EquationEditor.jsx';

afterEach(() => { vi.clearAllMocks(); });

function setup() {
  const onChange = vi.fn();
  const variableNames = new Set(['Population', 'Growth Rate', 'rate_1']);
  render(<EquationEditor value="" onChange={onChange} variableNames={variableNames} />);
  return { onChange };
}

describe('EquationEditor autocomplete', () => {
  test('inserting a bare identifier variable does not quote it', () => {
    const { onChange } = setup();
    const input = screen.getByPlaceholderText('Enter equation…');
    fireEvent.change(input, { target: { value: 'Pop', selectionStart: 3 } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('Population');
  });

  test('inserting a variable with spaces auto-quotes it so the equation stays valid', () => {
    const { onChange } = setup();
    const input = screen.getByPlaceholderText('Enter equation…');
    fireEvent.change(input, { target: { value: 'Grow', selectionStart: 4 } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('"Growth Rate"');
  });

  test('inserting a variable via the Insert Variable menu auto-quotes spaced names', () => {
    const { onChange } = setup();
    fireEvent.click(screen.getByText('Insert Variable ▾'));
    fireEvent.click(screen.getByText('Growth Rate'));
    expect(onChange).toHaveBeenCalledWith('"Growth Rate"');
  });
});
