import { describe, test, expect, beforeAll, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import ResultsChart from '../../src/ui/shared/charts/ResultsChart.jsx';

beforeAll(() => {
  // Recharts' ResponsiveContainer uses ResizeObserver; jsdom doesn't have it.
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(cleanup);

// Percentile-band rows shaped exactly like computePercentileBands' output
// (see engine/monteCarlo.js) — {time, p5, p25, p50, p75, p95}.
const bandData = [
  { time: 0, p5: 1, p25: 2, p50: 3, p75: 4, p95: 5 },
  { time: 1, p5: 2, p25: 3, p50: 4, p75: 5, p95: 6 },
];

describe('ResultsChart bands prop (Monte Carlo confidence bands)', () => {
  test('renders without crashing when given only bands, no series', () => {
    expect(() => render(
      <ResultsChart
        mode="overlay"
        data={bandData}
        series={[]}
        bands={[{ key: 'mc', label: 'Population', outer: ['p5', 'p95'], inner: ['p25', 'p75'], median: 'p50' }]}
      />
    )).not.toThrow();
  });

  test('is not treated as empty when bands are provided but series is empty', () => {
    const { container } = render(
      <ResultsChart
        mode="overlay"
        data={bandData}
        series={[]}
        bands={[{ key: 'mc', label: 'Population', outer: ['p5', 'p95'], median: 'p50' }]}
      />
    );
    // The empty-state placeholder text should NOT be present.
    expect(container.textContent).not.toContain('No data to display.');
  });

  test('falls back to the empty-state placeholder when both series and bands are empty', () => {
    const { container } = render(
      <ResultsChart mode="overlay" data={[]} series={[]} bands={[]} />
    );
    expect(container.textContent).toContain('No data to display.');
  });

  test('renders fine with a band that has only an outer range (no inner/median)', () => {
    expect(() => render(
      <ResultsChart
        mode="overlay"
        data={bandData}
        series={[]}
        bands={[{ key: 'mc', label: 'Population', outer: ['p5', 'p95'] }]}
      />
    )).not.toThrow();
  });

  test('series and bands can be combined in the same chart', () => {
    expect(() => render(
      <ResultsChart
        mode="overlay"
        data={bandData}
        series={[{ key: 'p50', label: 'Median (again)' }]}
        bands={[{ key: 'mc', label: 'Population', outer: ['p5', 'p95'], median: 'p50' }]}
      />
    )).not.toThrow();
  });
});

// xDomain/cursorX — added for ResultsFlowReplay.jsx's "growing chart" (see
// docs plan: a chart revealing only part of a run as the user scrubs, with
// the axis staying fixed rather than rescaling to the truncated data).
const seriesData = [
  { time: 0, s1: 1 },
  { time: 1, s1: 2 },
  { time: 2, s1: 3 },
];

describe('ResultsChart xDomain/cursorX props', () => {
  // Recharts' ResponsiveContainer never receives real dimensions under
  // jsdom (no live ResizeObserver), so it never mounts its children at all
  // — there's no DOM to assert a rendered <ReferenceLine>/<XAxis domain>
  // against here, same constraint the existing bands tests above work
  // around by asserting not.toThrow()/placeholder-text only, never actual
  // chart internals.
  test('renders without crashing when xDomain is provided', () => {
    expect(() => render(
      <ResultsChart mode="overlay" data={seriesData} series={[{ key: 's1', label: 'S1' }]} xDomain={[0, 10]} />
    )).not.toThrow();
  });

  test('renders without crashing when both xDomain and cursorX are provided', () => {
    expect(() => render(
      <ResultsChart mode="overlay" data={seriesData} series={[{ key: 's1', label: 'S1' }]} xDomain={[0, 10]} cursorX={1} />
    )).not.toThrow();
  });

  test('cursorX of 0 (a valid time) does not get treated as falsy/omitted', () => {
    expect(() => render(
      <ResultsChart mode="overlay" data={seriesData} series={[{ key: 's1', label: 'S1' }]} xDomain={[0, 10]} cursorX={0} />
    )).not.toThrow();
  });

  test('every existing caller (no xDomain/cursorX passed) renders unaffected', () => {
    expect(() => render(
      <ResultsChart mode="overlay" data={seriesData} series={[{ key: 's1', label: 'S1' }]} />
    )).not.toThrow();
  });
});
