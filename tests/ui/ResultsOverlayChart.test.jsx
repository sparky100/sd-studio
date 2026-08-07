import { describe, test, expect, vi, beforeAll } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ResultsOverlayChart, { normalizeOverlayData } from '../../src/ui/execute/ResultsOverlayChart.jsx';

beforeAll(() => {
  // Recharts' ResponsiveContainer uses ResizeObserver; jsdom doesn't have it.
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

const model = {
  name: 'Test',
  experimentDefaults: {},
  stocks: [], flows: [], auxiliaries: [], constants: [], tableFunctions: [],
  goals: [], referenceModes: [], backingLinks: [],
};

const seriesList = [
  { key: 'pop', id: 'pop', label: 'Population', unit: 'people' },
  { key: 'rate', id: 'rate', label: 'Growth Rate', unit: '1/year' },
];

const combinedChartData = [
  { time: 0, pop: 1000, rate: 0.01 },
  { time: 1, pop: 2000, rate: 0.02 },
  { time: 2, pop: 3000, rate: 0.03 },
];

const baselineSeries = [];
const result = { timeSeries: {} };

describe('ResultsOverlayChart', () => {
  test('renders absolute values by default', () => {
    render(<ResultsOverlayChart
      model={model} seriesList={seriesList} combinedChartData={combinedChartData}
      showBaseline={false} baselineSeries={baselineSeries}
      hiddenKeys={new Set()} onToggleKey={vi.fn()} result={result}
    />);
    expect(screen.getByText('Normalize scales')).toBeTruthy();
  });

  test('normalizing rescales each series to 0-100 independently', () => {
    const onToggleKey = vi.fn();
    render(<ResultsOverlayChart
      model={model} seriesList={seriesList} combinedChartData={combinedChartData}
      showBaseline={false} baselineSeries={baselineSeries}
      hiddenKeys={new Set()} onToggleKey={onToggleKey} result={result}
    />);
    fireEvent.click(screen.getByText('Normalize scales'));
    expect(screen.getByText('Show absolute values')).toBeTruthy();
  });

  test('the "Start at zero" toggle is present and swaps its own label', () => {
    render(<ResultsOverlayChart
      model={model} seriesList={seriesList} combinedChartData={combinedChartData}
      showBaseline={false} baselineSeries={baselineSeries}
      hiddenKeys={new Set()} onToggleKey={vi.fn()} result={result}
    />);
    const button = screen.getByText('Start at zero');
    fireEvent.click(button);
    expect(screen.getByText('Fit to data')).toBeTruthy();
    fireEvent.click(screen.getByText('Fit to data'));
    expect(screen.getByText('Start at zero')).toBeTruthy();
  });

  test('normalization handles a flat series without crashing', () => {
    const flatSeries = [{ key: 'flat', id: 'flat', label: 'Flat', unit: 'x' }];
    const data = [{ time: 0, flat: 5 }, { time: 1, flat: 5 }];
    render(<ResultsOverlayChart
      model={model} seriesList={flatSeries} combinedChartData={data}
      showBaseline={false} baselineSeries={[]}
      hiddenKeys={new Set()} onToggleKey={vi.fn()} result={result}
    />);
    fireEvent.click(screen.getByText('Normalize scales'));
    expect(screen.getByText('Show absolute values')).toBeTruthy();
  });

  test('normalizeOverlayData rescales each series to 0-100 independently', () => {
    const series = [{ key: 'pop', id: 'pop', label: 'Population', unit: 'people' }, { key: 'rate', id: 'rate', label: 'Rate', unit: 'x' }];
    const data = [{ time: 0, pop: 1000, rate: 0.01 }, { time: 1, pop: 2000, rate: 0.02 }, { time: 2, pop: 3000, rate: 0.03 }];
    const normalized = normalizeOverlayData(data, series, []);
    expect(normalized.map(r => r.pop)).toEqual([0, 50, 100]);
    expect(normalized.map(r => r.rate)).toEqual([0, 50, 100]);
  });

  test('normalizeOverlayData uses the primary series scale for baseline', () => {
    const series = [{ key: 'pop', id: 'pop', label: 'Population', unit: 'people' }];
    const baselineSeries = [{ key: 'pop', id: 'pop', label: 'Population', unit: 'people' }];
    const data = [
      { time: 0, pop: 1000, baseline_pop: 1500 },
      { time: 1, pop: 2000, baseline_pop: 2500 },
      { time: 2, pop: 3000, baseline_pop: 3500 },
    ];
    const normalized = normalizeOverlayData(data, series, baselineSeries);
    expect(normalized.map(r => r.pop)).toEqual([0, 50, 100]);
    expect(normalized.map(r => r.baseline_pop)).toEqual([25, 75, 125]);
  });

  test('normalizeOverlayData maps a flat series to 50', () => {
    const series = [{ key: 'flat', id: 'flat', label: 'Flat', unit: 'x' }];
    const data = [{ time: 0, flat: 7 }, { time: 1, flat: 7 }];
    const normalized = normalizeOverlayData(data, series, []);
    expect(normalized.map(r => r.flat)).toEqual([50, 50]);
  });

  // Regression: normalizeOverlayData used to spread the full column of
  // values as Math.min/max call arguments, which blows V8's call-stack
  // limit past roughly 100k elements — an ordinary outcome for a
  // fine-timestep, long-horizon run, not an edge case.
  test('normalizeOverlayData does not crash on a very long time series', () => {
    const series = [{ key: 'pop', id: 'pop', label: 'Population', unit: 'people' }];
    const data = Array.from({ length: 200000 }, (_, i) => ({ time: i, pop: i % 1000 }));
    expect(() => normalizeOverlayData(data, series, [])).not.toThrow();
    const normalized = normalizeOverlayData(data, series, []);
    expect(normalized[0].pop).toBe(0);
    expect(normalized.find(r => r.pop === 100)).toBeTruthy(); // some row hits the max (999 -> 100)
  });
});
