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

function setupWithModel() {
  const onChange = vi.fn();
  const model = {
    stocks: [{ id: 's1', name: 'Population' }],
    flows: [{ id: 'f1', name: 'births' }],
    auxiliaries: [{ id: 'a1', name: 'growth_rate' }],
    constants: [{ id: 'c1', name: 'birth_rate' }],
  };
  render(
    <EquationEditor
      value=""
      onChange={onChange}
      variableNames={new Set(['Population', 'births', 'growth_rate', 'birth_rate'])}
      model={model}
      ownerId="f1"
      ownerKind="flow"
    />,
  );
  return { onChange, model };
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

describe('EquationEditor pattern templates', () => {
  test('Insert Pattern menu is hidden when no model context is provided', () => {
    setup();
    expect(screen.queryByText('Insert Pattern ▾')).toBeNull();
  });

  test('Insert Pattern menu shows applicable patterns when model context is provided', () => {
    setupWithModel();
    fireEvent.click(screen.getByText('Insert Pattern ▾'));
    expect(screen.getByText('Proportional growth/decay')).toBeTruthy();
  });

  test('selecting a pattern opens a slot form and inserting emits the equation', () => {
    const { onChange } = setupWithModel();
    fireEvent.click(screen.getByText('Insert Pattern ▾'));
    fireEvent.click(screen.getByText('Proportional growth/decay'));
    expect(screen.getByText('Rate')).toBeTruthy();
    expect(screen.getByText('Quantity')).toBeTruthy();
    fireEvent.click(screen.getByText('Insert'));
    expect(onChange).toHaveBeenCalled();
    const emitted = onChange.mock.calls[0][0];
    expect(emitted).toContain('birth_rate');
    expect(emitted).toContain('Population');
  });

  test('shows a warning when replacing an existing equation', () => {
    const onChange = vi.fn();
    const model = {
      stocks: [{ id: 's1', name: 'Population' }],
      flows: [{ id: 'f1', name: 'births' }],
      constants: [{ id: 'c1', name: 'birth_rate' }],
    };
    render(
      <EquationEditor
        value="5"
        onChange={onChange}
        variableNames={new Set(['Population', 'birth_rate'])}
        model={model}
        ownerId="f1"
        ownerKind="flow"
      />,
    );
    fireEvent.click(screen.getByText('Insert Pattern ▾'));
    fireEvent.click(screen.getByText('Proportional growth/decay'));
    expect(screen.getByText(/This will replace the current equation/)).toBeTruthy();
  });
});

describe('EquationEditor height follows its width', () => {
  test('a long formula grows to two lines when the box gets narrower', () => {
    const observers = [];
    const OrigRO = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      constructor(cb) { this.cb = cb; observers.push(this); }
      observe() {}
      disconnect() {}
    };
    try {
      render(<EquationEditor value="MAX(0, (desired_capacity / jobs_per_team - active_teams) / recruitment_time)" onChange={() => {}} variableNames={new Set()} />);
      const input = screen.getByPlaceholderText('Enter equation…');
      // First layout: wide, one line.
      expect(input.style.height).toBe('34px');
      // The panel narrows, so the text now needs two lines.
      Object.defineProperty(input, 'clientWidth', { configurable: true, value: 300 });
      Object.defineProperty(input, 'scrollHeight', { configurable: true, value: 56 });
      observers.forEach((o) => o.cb([]));
      expect(input.style.height).toBe('56px');
    } finally {
      globalThis.ResizeObserver = OrigRO;
    }
  });
});
