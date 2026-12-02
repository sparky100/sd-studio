import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ResultsTable from '../../src/ui/execute/ResultsTable.jsx';
import { ALL_SEGMENTS } from '../../src/engine/segments.js';

afterEach(cleanup);

function model() {
  return {
    name: 'Test Model',
    stocks: [{ id: 's1', name: 'Inventory' }],
    flows: [], auxiliaries: [], constants: [],
  };
}

function result() {
  return { timeAxis: [0, 1, 2], timeSeries: { s1: [10, 12, 14] } };
}

describe('ResultsTable', () => {
  test('renders nothing for an empty/missing result', () => {
    const { container } = render(<ResultsTable result={null} model={model()} />);
    expect(container.firstChild).toBeNull();
  });

  test('renders a row per time step', () => {
    render(<ResultsTable result={result()} model={model()} />);
    expect(screen.getByText('Inventory')).toBeTruthy();
    expect(screen.getByText('10')).toBeTruthy();
  });

  // Same "Name (unit)" convention every other results surface uses
  // (ResultsMetricCards' card title, ResultsPerVariableGrid's chart
  // title) — columnHeaderLabel (csvExport.js) is the single shared rule.
  test('a variable\'s units appear in its column header', () => {
    const m = { name: 'Test Model', stocks: [{ id: 's1', name: 'Inventory', units: 'units' }], flows: [], auxiliaries: [], constants: [] };
    render(<ResultsTable result={result()} model={m} />);
    expect(screen.getByText('Inventory (units)')).toBeTruthy();
  });

  test('a variable with no units keeps a bare column header, no trailing " ()"', () => {
    render(<ResultsTable result={result()} model={model()} />);
    expect(screen.getByText('Inventory')).toBeTruthy();
    expect(screen.queryByText('Inventory ()')).toBeNull();
  });

  test('Copy CSV writes the same CSV the download button would produce, and shows a brief confirmation', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<ResultsTable result={result()} model={model()} />);
    fireEvent.click(screen.getByRole('button', { name: /Copy CSV/ }));
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toMatch(/^time,Inventory/);
    expect(await screen.findByRole('button', { name: /Copied!/ })).toBeTruthy();
  });

  test('shows a failure message when the clipboard API is unavailable', () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    render(<ResultsTable result={result()} model={model()} />);
    fireEvent.click(screen.getByRole('button', { name: /Copy CSV/ }));
    expect(screen.getByText(/Clipboard unavailable/)).toBeTruthy();
  });

  // Regression: the CSV export only ever contained result VALUES, dropping
  // the seed/settings/parameters that produced them (user report). JSON/
  // Markdown bundle both together, one entry per run.
  test('Download JSON and Download Markdown buttons trigger a download each', () => {
    const clicks = [];
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(tag => {
      const el = origCreateElement(tag);
      if (tag === 'a') vi.spyOn(el, 'click').mockImplementation(() => clicks.push(el.download));
      return el;
    });
    URL.createObjectURL = vi.fn(() => 'blob:mock');
    URL.revokeObjectURL = vi.fn();

    render(<ResultsTable result={result()} model={model()} runMeta={{ label: 'Run A', seed: 1, config: {}, model: model() }} />);
    fireEvent.click(screen.getByRole('button', { name: /Download JSON/ }));
    fireEvent.click(screen.getByRole('button', { name: /Download Markdown/ }));

    expect(clicks).toEqual(['test_model_runs.json', 'test_model_runs.md']);
  });

  test('renders a Date column with formatted calendar dates when dateMode is on and the model has a usable Start Date + time unit', () => {
    const m = { ...model(), experimentDefaults: { startDate: '1950-01-01', timeUnit: 'years' } };
    render(<ResultsTable result={result()} model={m} dateMode />);
    expect(screen.getByText('Date')).toBeTruthy();
    expect(screen.queryByText('Time')).toBeNull();
    expect(screen.getByText('1950')).toBeTruthy(); // t=0 — years unit shows just the year
    expect(screen.getByText('1952')).toBeTruthy(); // t=2 (years)
  });

  // User report: a years-based run saved every DT (1/16 year) showed "2025"
  // on sixteen rows in a row — each row needs its own date.
  test('rows closer together than the time unit get distinct full dates', () => {
    const m = { ...model(), experimentDefaults: { startDate: '2025-01-01', timeUnit: 'years' } };
    const r = { timeAxis: [0, 0.0625, 0.125], timeSeries: { s1: [10, 11, 12] } };
    render(<ResultsTable result={r} model={m} dateMode />);
    const dates = screen.getAllByRole('row').slice(1).map(row => row.firstChild.textContent);
    expect(new Set(dates).size).toBe(3);
    expect(dates[0]).toBe('Jan 1, 2025');
  });

  test('dateMode alone is not enough — a unitless model (or one without a Start Date) keeps the plain Time column', () => {
    const unitless = { ...model(), experimentDefaults: { startDate: '1950-01-01', timeUnit: 'unitless' } };
    render(<ResultsTable result={result()} model={unitless} dateMode />);
    expect(screen.getByText('Time')).toBeTruthy();
    expect(screen.queryByText('Date')).toBeNull();
  });

  test('without dateMode, a calendar-capable model still shows simulation time', () => {
    const m = { ...model(), experimentDefaults: { startDate: '1950-01-01', timeUnit: 'years' } };
    render(<ResultsTable result={result()} model={m} />);
    expect(screen.getByText('Time')).toBeTruthy();
    expect(screen.getByText('0')).toBeTruthy();
    expect(screen.queryByText('Jan 1, 1950')).toBeNull();
  });
});

// 4A (FN-25, widened): comparison columns.
describe('ResultsTable — comparisons', () => {
  test('renders without a comparisons prop at all (default empty, no crash)', () => {
    expect(() => render(<ResultsTable result={result()} model={model()} />)).not.toThrow();
  });

  test('adds one grouped column per comparison, labelled with the run name, aligned by time', () => {
    const comparisons = [{
      id: 'r1', label: 'Baseline',
      chartData: [{ time: 0, s1: 5 }, { time: 1, s1: 6 }, { time: 2, s1: 7 }],
    }];
    render(<ResultsTable result={result()} model={model()} comparisons={comparisons} />);
    expect(screen.getByText('Inventory (Baseline)')).toBeTruthy();
    // Base column still shows the primary run's own value (10 at t=0),
    // unaffected by the comparison column sitting next to it.
    expect(screen.getByText('10')).toBeTruthy();
    expect(screen.getByText('5')).toBeTruthy(); // the comparison's t=0 value
  });

  test('a comparison time step with no matching row in this run renders a blank cell, not a misaligned value', () => {
    // Base run has t=0,1,2; comparison only recorded t=0 and t=2 (coarser
    // SAVEPER) — t=1's comparison cell must be blank, never the
    // comparison's t=2 value shifted up by one row.
    const comparisons = [{
      id: 'r1', label: 'Coarse',
      chartData: [{ time: 0, s1: 100 }, { time: 2, s1: 300 }],
    }];
    const { container } = render(<ResultsTable result={result()} model={model()} comparisons={comparisons} />);
    const rows = container.querySelectorAll('tbody tr');
    expect(rows[0].textContent).toContain('100'); // t=0: matched
    expect(rows[1].querySelectorAll('td')[2].textContent).toBe(''); // t=1: no match, blank
    expect(rows[2].textContent).toContain('300'); // t=2: matched
  });

  test('multiple comparisons each get their own labelled column', () => {
    const comparisons = [
      { id: 'r1', label: 'Run A', chartData: [{ time: 0, s1: 1 }] },
      { id: 'r2', label: 'Run B', chartData: [{ time: 0, s1: 2 }] },
    ];
    render(<ResultsTable result={result()} model={model()} comparisons={comparisons} />);
    expect(screen.getByText('Inventory (Run A)')).toBeTruthy();
    expect(screen.getByText('Inventory (Run B)')).toBeTruthy();
  });

  // Regression: the on-screen table already rendered comparison columns
  // (tests above), but Copy/Download CSV silently dropped them — user
  // report: "if I compare 2 runs can I export the data for both of them".
  test('Copy CSV includes the comparison run\'s column, matching what\'s on screen', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const comparisons = [{ id: 'r1', label: 'Baseline', chartData: [{ time: 0, s1: 5 }, { time: 1, s1: 6 }, { time: 2, s1: 7 }] }];
    render(<ResultsTable result={result()} model={model()} comparisons={comparisons} />);
    fireEvent.click(screen.getByRole('button', { name: /Copy CSV/ }));
    expect(writeText.mock.calls[0][0]).toBe('time,Inventory,Inventory (Baseline)\n0,10,5\n1,12,6\n2,14,7');
  });
});

// Output sections order the exports and the report; the on-screen table stays
// flat, exactly as before they existed (product decision, October 2026).
describe('ResultsTable — output sections do not band the table', () => {
  const sectionedModel = () => ({
    name: 'Sectioned',
    stocks: [{ id: 's1', name: 'Cash', units: '£' }, { id: 's2', name: 'Debt', units: '£' }],
    flows: [], auxiliaries: [{ id: 'a1', name: 'Margin', units: '£/yr' }], constants: [],
    experimentDefaults: { timeUnit: 'years' },
    outputGroups: [
      { id: 'g1', name: 'Cash & funding', variableIds: ['s1'] },
      { id: 'g2', name: 'Margin', variableIds: ['a1', 's2'] },
    ],
  });
  const sectionedResult = () => ({
    timeAxis: [0, 1],
    timeSeries: { a1: [1, 2], s1: [3, 4], s2: [5, 6] },
  });

  test('the table keeps its flat header, in recorded order, with no section band', () => {
    render(<ResultsTable result={sectionedResult()} model={sectionedModel()} />);
    const headers = screen.getAllByRole('columnheader').map(th => th.textContent);
    expect(headers).toEqual(['Time', 'Margin (£/yr)', 'Cash (£)', 'Debt (£)']);
    expect(screen.queryByText('Cash & funding')).toBeNull();
  });
});

// The Run/Results segment scope reaches the Data view: one element's
// columns, or one combined column per subscripted variable.
describe('ResultsTable — segment scope', () => {
  const segmentedModel = () => ({
    name: 'Segments',
    stocks: [{ id: 's_pop', name: 'Population', subscripts: ['seg'] }],
    flows: [], auxiliaries: [], constants: [],
    subscriptRanges: [{ id: 'seg', name: 'Segment', elements: ['East', 'West'] }],
  });
  const segmentedResult = () => ({
    timeAxis: [0, 1],
    timeSeries: { s_pop: [{ East: 10, West: 20 }, { East: 14, West: 28 }] },
  });

  test('element keeps that segment column and drops the others', () => {
    render(<ResultsTable result={segmentedResult()} model={segmentedModel()} element="East" />);
    expect(screen.getByText('Population[East]')).toBeTruthy();
    expect(screen.queryByText('Population[West]')).toBeNull();
  });

  test('aggregate shows one combined column with the summed values', () => {
    render(<ResultsTable result={segmentedResult()} model={segmentedModel()} aggregate />);
    expect(screen.getByText('Population (all segments)')).toBeTruthy();
    expect(screen.queryByText('Population[East]')).toBeNull();
    expect(screen.getByText('30')).toBeTruthy();
    expect(screen.getByText('42')).toBeTruthy();
  });

  test('a hidden combined column stays hidden', () => {
    render(<ResultsTable result={segmentedResult()} model={segmentedModel()} aggregate hiddenKeys={new Set([`s_pop::${ALL_SEGMENTS}`])} />);
    expect(screen.queryByText('Population (all segments)')).toBeNull();
  });

  test('the CSV follows the scope, including a comparison column', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const key = `s_pop::${ALL_SEGMENTS}`;
    const comparisons = [{ id: 'c1', label: 'High', chartData: [{ time: 0, [key]: 60 }, { time: 1, [key]: 84 }] }];
    render(<ResultsTable result={segmentedResult()} model={segmentedModel()} aggregate comparisons={comparisons} />);
    fireEvent.click(screen.getByRole('button', { name: /Copy CSV/ }));
    expect(writeText.mock.calls[0][0]).toBe(
      'time,Population (all segments),Population (all segments) (High)\n0,30,60\n1,42,84',
    );
  });
});
