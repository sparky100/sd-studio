import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import AssessmentCard from '../../src/ui/overview/AssessmentCard.jsx';

afterEach(cleanup);

function model(overrides = {}) {
  return {
    stocks: [{ id: 's', name: 'stock', units: 'units', initialEquation: '10', description: 'A stock.' }],
    flows: [{
      id: 'f', name: 'outflow', units: 'units/year', equation: 'stock * loss',
      sourceStockId: 's', destStockId: null, description: 'Drains it.',
    }],
    auxiliaries: [],
    constants: [{ id: 'c', name: 'loss', units: '1/year', value: 0.1, description: 'The loss fraction.' }],
    goals: [], causalLinks: [], backingLinks: [],
    experimentDefaults: { startTime: 0, stopTime: 10, dt: 0.5, timeUnit: 'years', outputVariables: ['s'] },
    ...overrides,
  };
}

describe('AssessmentCard', () => {
  test('shows the two verdicts that need no run', () => {
    render(<AssessmentCard model={model()} />);
    expect(screen.getByTestId('overview-assess-sound').textContent).toBe('holds up');
    expect(screen.getByTestId('overview-assess-readable').textContent).toBe('holds up');
    // The two that need a run are named as elsewhere, not claimed here.
    expect(screen.getByText(/Robust and Substantiated need a run/)).toBeTruthy();
  });

  test('a model that cannot run says problem', () => {
    const broken = model();
    broken.flows[0].equation = 'nope';
    render(<AssessmentCard model={broken} />);
    expect(screen.getByTestId('overview-assess-sound').textContent).toBe('problem');
  });

  test('Readable reflects a formula that nests too deep', () => {
    const deep = model({
      constants: [
        ...model().constants,
        ...['a', 'b', 'c', 'd', 'e', 'f'].map(n => ({ id: `x${n}`, name: n, units: 'units', value: 1, description: 'A constant.' })),
      ],
      auxiliaries: [{
        id: 'deep', name: 'deep', units: 'units', equation: '(a + b) * (c + d * (e + f))', description: 'A value.',
      }],
    });
    render(<AssessmentCard model={deep} />);
    expect(screen.getByTestId('overview-assess-readable').textContent).toBe('worth a look');
  });

  test('offers the way to the Run tab when it is given one', () => {
    const onNavigateToTab = vi.fn();
    render(<AssessmentCard model={model()} onNavigateToTab={onNavigateToTab} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Assess' }));
    expect(onNavigateToTab).toHaveBeenCalledWith('execute');
  });

  test('without a handler there is no button', () => {
    render(<AssessmentCard model={model()} />);
    expect(screen.queryByRole('button', { name: 'Open Assess' })).toBeNull();
  });
});
