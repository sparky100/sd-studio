import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ResultsTable from '../../src/ui/execute/ResultsTable.jsx';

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

// The modeller's output sections (engine/outputGroups.js) add a group row above
// the column headers and put the columns into section order. A model with no
// authored sections keeps the flat table, byte for byte (covered above).
describe('ResultsTable — output sections', () => {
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

  test('a group row spans each section, and the columns follow section order', () => {
    render(<ResultsTable result={sectionedResult()} model={sectionedModel()} />);
    expect(screen.getByText('Cash & funding').getAttribute('colspan')).toBe('1');
    expect(screen.getByText('Margin').getAttribute('colspan')).toBe('2');
    // Recorded order is a1, s1, s2; section order puts Cash first.
    const headers = screen.getAllByRole('columnheader').map(th => th.textContent);
    expect(headers.indexOf('Cash (£)')).toBeLessThan(headers.indexOf('Margin (£/yr)'));
    expect(headers.indexOf('Margin (£/yr)')).toBeLessThan(headers.indexOf('Debt (£)'));
  });

  test('a group header spans the comparison columns too', () => {
    const comparisons = [{ id: 'r1', label: 'Baseline', chartData: [{ time: 0, s1: 9 }, { time: 1, s1: 9 }] }];
    render(<ResultsTable result={sectionedResult()} model={sectionedModel()} comparisons={comparisons} />);
    // One base column plus one comparison column.
    expect(screen.getByText('Cash & funding').getAttribute('colspan')).toBe('2');
    expect(screen.getByText('Margin').getAttribute('colspan')).toBe('4');
  });

  test('the date/time header is not duplicated by the group row', () => {
    render(<ResultsTable result={sectionedResult()} model={sectionedModel()} />);
    expect(screen.getAllByRole('columnheader', { name: 'Time' })).toHaveLength(1);
  });
});
