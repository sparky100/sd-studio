import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { simulationSignature } from '../../src/engine/modelTests.js';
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
  test('shows the existing verdicts together, with unchecked results left neutral', () => {
    render(<AssessmentCard model={model()} />);
    expect(screen.getByTestId('overview-assess-sound').textContent).toBe('holds up');
    expect(screen.getByTestId('overview-assess-readable').textContent).toBe('holds up');
    expect(screen.getByTestId('overview-assess-robust').textContent).toBe('not checked');
    expect(screen.getByTestId('overview-step-status').textContent).toBe('Not assessed');
    expect(screen.getByRole('region', { name: 'Model Assessment' })).toBeTruthy();
    expect(screen.getByText('Modelling approach — Loop or Excel?')).toBeTruthy();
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

  test('navigates directly to Assess when given a handler', () => {
    const onNavigateToTab = vi.fn();
    render(<AssessmentCard model={model()} onNavigateToTab={onNavigateToTab} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Assessment' }));
    expect(onNavigateToTab).toHaveBeenCalledWith('execute', 'assess');
  });

  test('without a handler there is no button', () => {
    render(<AssessmentCard model={model()} />);
    expect(screen.queryByRole('button', { name: 'Open Assessment' })).toBeNull();
  });
});


describe('Overview assessment results and warning severity', () => {
  const baseline = { timeAxis: [0, 1, 2], timeSeries: { s: [10, 9, 8], f: [1, 1, 1] }, warnings: [] };

  test('opening Overview creates no worker and offers navigation rather than running checks', () => {
    const worker = vi.fn();
    vi.stubGlobal('Worker', worker);
    try {
      render(<AssessmentCard model={model()} onNavigateToTab={vi.fn()} />);
      expect(worker).not.toHaveBeenCalled();
      expect(screen.queryByText('Check a run too')).toBeNull();
      expect(screen.queryByText('Check the step size')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'View Step Check in Assess' }));
      expect(worker).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  });

  test('shows a current saved Step Check, then marks it outdated after an edit', () => {
    const m = model();
    const stepRun = { model: m, baseline, result: baseline };
    const props = { result: baseline, stepRun };
    const { rerender } = render(<AssessmentCard model={m} {...props} />);
    expect(screen.getByTestId('overview-step-status').textContent).toBe('Current');
    expect(screen.getByText('Results stayed consistent at half the step size.')).toBeTruthy();
    expect(screen.getByTestId('overview-assess-robust').textContent).toBe('holds up');
    rerender(<AssessmentCard model={{ ...m, name: 'Edited' }} {...props} />);
    expect(screen.getByTestId('overview-step-status').textContent).toBe('Outdated');
    expect(screen.queryByText('Results stayed consistent at half the step size.')).toBeNull();
  });

  test('reports sensitivity from the existing comparison without repeating its numbers', () => {
    const m = model();
    const changed = { ...baseline, timeSeries: { s: [10, 6, 4] } };
    render(<AssessmentCard model={m} result={baseline} stepRun={{ model: m, baseline, result: changed }} />);
    expect(screen.getByTestId('overview-step-status').textContent).toBe('Current');
    expect(screen.getByText('Results are sensitive to the step size.')).toBeTruthy();
    expect(screen.getByTestId('overview-assess-robust').textContent).toBe('worth a look');
    expect(screen.queryByText(/worst:/)).toBeNull();
  });

  test('incomparable saved runs do not claim a successful Step Check', () => {
    const m = model();
    render(<AssessmentCard model={m} result={baseline} stepRun={{ model: m, baseline, result: { ...baseline, timeAxis: [0, 0.5, 1] } }} />);
    expect(screen.getByTestId('overview-step-status').textContent).toBe('Not assessed');
    expect(screen.getByText(/saved runs could not be compared/)).toBeTruthy();
  });

  test('a different run, slider preview or stale run cannot inherit current results', () => {
    const m = model();
    const stepRun = { model: m, baseline, result: baseline };
    const { rerender } = render(<AssessmentCard model={m} result={{ ...baseline }} stepRun={stepRun} />);
    expect(screen.getByTestId('overview-step-status').textContent).toBe('Outdated');
    for (const resultContext of [
      { signature: simulationSignature(m), sliderRun: true },
      { signature: 'old', sliderRun: false },
    ]) {
      rerender(<AssessmentCard model={m} result={baseline} resultContext={resultContext} stepRun={stepRun} />);
      expect(screen.getByTestId('overview-step-status').textContent).toBe('Outdated');
      expect(screen.getByTestId('overview-assess-robust').textContent).toBe('not checked');
    }
  });

  test('separates execution warnings from evidence and readability advice without blocking execution', () => {
    const validation = { errors: [], warnings: [
      "Stock 'stock': no units defined.",
      "Evidence 'source': not attached to anything (orphaned record).",
      "Auxiliary 'x': nests 4 levels deep.",
    ] };
    const review = vi.fn();
    render(<AssessmentCard model={model()} validation={validation} onReviewHealth={review} />);
    expect(screen.getByText('Execution warnings (1)')).toBeTruthy();
    expect(screen.getByText('Advisory information (2)')).toBeTruthy();
    expect(screen.getAllByText('These do not block execution.')).toHaveLength(2);
    expect(screen.queryByText(/before this model can run|model cannot run/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Review in Model Health' }));
    expect(review).toHaveBeenCalledTimes(1);
  });
});
