import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import GoalsPanel from '../../src/ui/execute/GoalsPanel.jsx';

afterEach(cleanup);

const model = {
  name: 'Segments',
  stocks: [{ id: 's1', name: 'Customers', units: 'people', subscripts: ['r1'] }],
  flows: [],
  auxiliaries: [],
  constants: [],
  subscriptRanges: [{ id: 'r1', name: 'Region', elements: ['East', 'West'] }],
  goals: [
    { id: 'g1', label: 'Customers', variableId: 's1', element: 'East', metric: 'stock final value', operator: '>=', target: 100 },
  ],
};

describe('GoalsPanel — a goal on one element', () => {
  test('shows the element picker for a subscripted variable', () => {
    render(<GoalsPanel model={model} onChange={() => {}} goalsEval={[]} />);
    const picker = screen.getByLabelText('Element for Customers');
    expect(picker.value).toBe('East');
    expect(screen.getByRole('option', { name: 'West' })).toBeTruthy();
  });

  test('changing the element updates the goal', () => {
    const onChange = vi.fn();
    render(<GoalsPanel model={model} onChange={onChange} goalsEval={[]} />);
    fireEvent.change(screen.getByLabelText('Element for Customers'), { target: { value: 'West' } });
    expect(onChange.mock.calls[0][0].goals[0].element).toBe('West');
  });

  test('choosing a subscripted variable starts a summary goal on its first element', () => {
    const onChange = vi.fn();
    const noVariable = { ...model, goals: [{ ...model.goals[0], variableId: null, element: null }] };
    render(<GoalsPanel model={noVariable} onChange={onChange} goalsEval={[]} />);
    fireEvent.change(screen.getByLabelText('Variable for Customers'), { target: { value: 's1' } });
    expect(onChange.mock.calls[0][0].goals[0]).toMatchObject({ variableId: 's1', element: 'East' });
  });

  test('an assertion may keep all elements', () => {
    const onChange = vi.fn();
    const assertion = { ...model, goals: [{ ...model.goals[0], metric: 'always', element: null }] };
    render(<GoalsPanel model={assertion} onChange={onChange} goalsEval={[]} />);
    const picker = screen.getByLabelText('Element for Customers');
    expect(picker.value).toBe('');
    expect(screen.getByRole('option', { name: 'All elements' })).toBeTruthy();
    fireEvent.change(picker, { target: { value: 'West' } });
    expect(onChange.mock.calls[0][0].goals[0].element).toBe('West');
  });
});
