import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import ResultsMetricCards from '../../src/ui/execute/ResultsMetricCards.jsx';

afterEach(cleanup);

function model() {
  return { stocks: [{ id: 's1', name: 'Population', units: 'people' }], flows: [], auxiliaries: [] };
}

describe('ResultsMetricCards', () => {
  test('shows Peak/Avg/Last rounded to 1 decimal place for ordinary values', () => {
    const result = { timeSeries: { s1: [10, 20, 15.26] } };
    render(<ResultsMetricCards result={result} model={model()} />);
    expect(screen.getByText('20')).toBeTruthy(); // peak
    expect(screen.getByText('15.3')).toBeTruthy(); // last
  });

  // Regression: a genuinely nonzero value that rounds away to 0.0 at one
  // decimal place (|v| < 0.05, e.g. a per-capita rate) used to display as
  // bare "0", reading as "nothing happened" rather than "small".
  test('a small nonzero peak displays in exponential notation instead of a misleading "0"', () => {
    const result = { timeSeries: { s1: [0.001, 0.03, 0.02] } };
    render(<ResultsMetricCards result={result} model={model()} />);
    expect(screen.getByText('3.00e-2')).toBeTruthy(); // peak = 0.03
    expect(screen.queryByText('0')).toBeNull(); // must not silently read as zero
  });

  test('a true zero still displays as plain 0, not exponential notation', () => {
    const result = { timeSeries: { s1: [0, 0, 0] } };
    render(<ResultsMetricCards result={result} model={model()} />);
    expect(screen.getAllByText('0').length).toBeGreaterThan(0);
  });

  test('a huge value displays compactly instead of an unwieldy integer', () => {
    const result = { timeSeries: { s1: [1, 50000, 25000] } };
    render(<ResultsMetricCards result={result} model={model()} />);
    expect(screen.getByText('50k')).toBeTruthy();
    expect(screen.queryByText('5.00e+4')).toBeNull();
  });

  // Regression: Peak used to be computed via Math.max(...values), spreading
  // the whole time series as call arguments — this blows V8's call-stack
  // limit past roughly 100k elements, an ordinary outcome for a
  // fine-timestep, long-horizon run (dt can go as low as 0.001 with no cap
  // on stop time), crashing the entire Results view the moment it renders.
  test('does not crash on a very long time series and still reports the correct peak', () => {
    const longSeries = Array.from({ length: 200000 }, (_, i) => i % 1000);
    const result = { timeSeries: { s1: longSeries } };
    expect(() => render(<ResultsMetricCards result={result} model={model()} />)).not.toThrow();
    expect(screen.getAllByText('999').length).toBeGreaterThan(0); // peak (and, incidentally, last)
  });
});

describe('ResultsMetricCards hiddenKeys (Output Variables setting)', () => {
  function twoVarModel() {
    return {
      stocks: [
        { id: 's1', name: 'Population', units: 'people' },
        { id: 's2', name: 'Reservoir', units: 'liters' },
      ],
      flows: [], auxiliaries: [],
    };
  }

  test('a variable present in hiddenKeys gets no card', () => {
    const result = { timeSeries: { s1: [10, 20, 30], s2: [1, 2, 3] } };
    render(<ResultsMetricCards result={result} model={twoVarModel()} hiddenKeys={new Set(['s2'])} />);
    expect(screen.getByText(/Population/)).toBeTruthy();
    expect(screen.queryByText(/Reservoir/)).toBeNull();
  });

  test('omitting hiddenKeys entirely still shows every variable (backward compatible)', () => {
    const result = { timeSeries: { s1: [10, 20, 30], s2: [1, 2, 3] } };
    render(<ResultsMetricCards result={result} model={twoVarModel()} />);
    expect(screen.getByText(/Population/)).toBeTruthy();
    expect(screen.getByText(/Reservoir/)).toBeTruthy();
  });

  test('hiding every variable renders nothing (same as no data)', () => {
    const result = { timeSeries: { s1: [10, 20, 30] } };
    const { container } = render(<ResultsMetricCards result={result} model={model()} hiddenKeys={new Set(['s1'])} />);
    expect(container.firstChild).toBeNull();
  });
});
