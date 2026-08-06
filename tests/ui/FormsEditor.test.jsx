import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import FormsEditor from '../../src/ui/editors/FormsEditor.jsx';

afterEach(cleanup);

// FormsEditor defaults to the 'stocks' tab (no focusTableFunctionId), and the
// Name field sits in the card's always-visible header row (not gated behind
// expanding the card) — see FormsEditor.jsx's renderCards. One stock keeps
// exactly one "Name"-labelled input on screen at a time.
function baseModel() {
  return {
    stocks: [{ id: 's1', name: 'reservoir', units: '', initialEquation: '100', nonNegative: false, description: '' }],
    flows: [{ id: 'f1', name: 'outflow', units: '', equation: 'reservoir * rate', sourceStockId: 's1', destStockId: null, biflow: false, description: '' }],
    auxiliaries: [{ id: 'a1', name: 'rate', units: '', equation: '0.1', description: '' }],
    constants: [],
    tableFunctions: [],
    subscriptRanges: [],
    sectors: [],
    causalLinks: [],
  };
}

describe('FormsEditor Name field', () => {
  test('typing a new name does not commit until blur/Enter (no live rename-on-keystroke)', () => {
    const calls = [];
    render(<FormsEditor model={baseModel()} onChange={m => calls.push(m)} />);
    const input = screen.getByLabelText('Name');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'r' } }); // intermediate keystroke, not committed
    expect(calls).toHaveLength(0); // draft updates locally without touching the model
    expect(input.value).toBe('r');
  });

  test('committing a name that collides with another existing variable is rejected with an inline error', () => {
    const calls = [];
    render(<FormsEditor model={baseModel()} onChange={m => calls.push(m)} />);
    const input = screen.getByLabelText('Name');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'rate' } }); // collides with the existing auxiliary 'rate'
    fireEvent.blur(input);
    expect(calls).toHaveLength(0);
    expect(screen.getByLabelText('Name').value).toBe('reservoir'); // reverted
    expect(screen.getByText(/already used by another variable/)).toBeTruthy();
  });

  test('committing a non-colliding rename propagates to referencing equations', () => {
    const calls = [];
    render(<FormsEditor model={baseModel()} onChange={m => calls.push(m)} />);
    const input = screen.getByLabelText('Name');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'tank' } });
    fireEvent.blur(input);
    expect(calls).toHaveLength(1);
    const updated = calls[0];
    expect(updated.stocks[0].name).toBe('tank');
    expect(updated.flows.find(f => f.id === 'f1').equation).toBe('tank * rate');
  });

  test('Escape reverts the draft without committing', () => {
    const calls = [];
    render(<FormsEditor model={baseModel()} onChange={m => calls.push(m)} />);
    const input = screen.getByLabelText('Name');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'tank' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(calls).toHaveLength(0);
    expect(screen.getByLabelText('Name').value).toBe('reservoir');
  });

  test('an empty name is rejected with an inline error', () => {
    const calls = [];
    render(<FormsEditor model={baseModel()} onChange={m => calls.push(m)} />);
    const input = screen.getByLabelText('Name');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(calls).toHaveLength(0);
    expect(screen.getByText(/Name can't be empty/)).toBeTruthy();
    expect(screen.getByLabelText('Name').value).toBe('reservoir');
  });
});
