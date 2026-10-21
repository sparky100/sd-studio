import { describe, test, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import ModelTestsPanel from '../../src/ui/execute/ModelTestsPanel.jsx';

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const result = {
  timeAxis: [0, 1, 2, 3],
  timeSeries: { s1: [10, 20, 30, 40] },
  finalState: { s1: 40 },
  meta: {},
  warnings: [],
};

const model = {
  name: 'Test model',
  stocks: [{ id: 's1', name: 'Capacity', units: 'GW' }],
  flows: [],
  auxiliaries: [],
  constants: [],
  tests: [
    { id: 't1', label: 'Capacity at 2050', variableId: 's1', metric: 'final', expected: 40, tolerance: 1, toleranceMode: 'percent' },
  ],
};

describe('ModelTestsPanel', () => {
  test('reports a passing test', () => {
    render(<ModelTestsPanel model={model} onChange={() => {}} result={result} />);
    expect(screen.getByText('Capacity at 2050')).toBeTruthy();
    expect(screen.getByText(/expected 40/)).toBeTruthy();
    expect(screen.getByText(/got 40/)).toBeTruthy();
  });

  test('reports a failing test, with the deviation', () => {
    render(<ModelTestsPanel model={{ ...model, tests: [{ ...model.tests[0], expected: 50, tolerance: 5 }] }} onChange={() => {}} result={result} />);
    expect(screen.getByText(/got 40/)).toBeTruthy();
    expect(screen.getByText(/(-20.0%)/)).toBeTruthy();
  });

  test('summarises how many passed', () => {
    render(<ModelTestsPanel model={model} onChange={() => {}} result={result} />);
    expect(screen.getByText('1 of 1 passed')).toBeTruthy();
  });

  test('says so when there is no run to check against', () => {
    render(<ModelTestsPanel model={model} onChange={() => {}} result={null} />);
    expect(screen.getByText(/Run the model to check its tests/)).toBeTruthy();
  });

  test('records the current run’s value as a new test', async () => {
    const onChange = vi.fn();
    render(<ModelTestsPanel model={{ ...model, tests: [] }} onChange={onChange} result={result} />);
    fireEvent.change(screen.getByLabelText('Variable to record a test for'), { target: { value: 's1' } });
    fireEvent.click(screen.getByText(/Record this run/));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const [updated] = onChange.mock.calls[0];
    expect(updated.tests).toHaveLength(1);
    expect(updated.tests[0].expected).toBe(40);
    expect(updated.tests[0].variableId).toBe('s1');
  });

  test('a recorded test can be edited and removed', () => {
    const onChange = vi.fn();
    render(<ModelTestsPanel model={model} onChange={onChange} result={result} />);
    const expectedInput = screen.getByTitle('The expected value');
    fireEvent.change(expectedInput, { target: { value: '45' } });
    expect(onChange.mock.calls[0][0].tests[0].expected).toBe(45);
    onChange.mockClear();
    fireEvent.click(screen.getByTitle('Remove this test'));
    expect(onChange.mock.calls[0][0].tests).toHaveLength(0);
  });

  // The goal assertions are the same kind of verdict from a different
  // source: the author's intent, rather than a recorded fact.
  test('shows the goal assertions alongside the tests', () => {
    render(<ModelTestsPanel
      model={{
        ...model,
        goals: [{ id: 'g1', label: 'Capacity never negative', variableId: 's1', metric: 'never', operator: '<', target: 0 }],
      }}
      onChange={() => {}}
      result={result}
    />);
    expect(screen.getByText('Goal assertions')).toBeTruthy();
    expect(screen.getByText('Capacity never negative')).toBeTruthy();
  });
});
