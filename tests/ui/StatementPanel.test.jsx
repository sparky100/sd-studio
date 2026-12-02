import { describe, test, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('../../src/ui/shared/downloadText.js', () => ({ downloadText: vi.fn() }));

import StatementPanel from '../../src/ui/execute/StatementPanel.jsx';
import { downloadText } from '../../src/ui/shared/downloadText.js';

afterEach(cleanup);

// The financial table: sections as rows, periods as columns. The arithmetic is
// tested in engine/statementTable.test.js; these cases are about what a reader
// sees — the rule on each row, the period columns, and the scope ticks that let
// Customers stay in the charts while the table shows Finance only.
function model() {
  return {
    stocks: [{ id: 's_cash', name: 'Cash', units: '£' }],
    flows: [],
    auxiliaries: [
      { id: 'a_revenue', name: 'Revenue', units: '£/year' },
      { id: 'a_price', name: 'Price', units: '£/MWh' },
    ],
    constants: [],
    experimentDefaults: { startDate: '2026-01-01', timeUnit: 'days', stopTime: 730, dt: 1 },
    outputGroups: [
      { id: 'g_pnl', name: 'Profit & loss', variableIds: ['a_revenue', 'a_price'] },
      { id: 'g_bs', name: 'Balance sheet', variableIds: ['s_cash'] },
    ],
  };
}

function result() {
  const timeAxis = Array.from({ length: 731 }, (_, i) => i);
  return {
    timeAxis,
    timeSeries: {
      a_revenue: timeAxis.map(() => 365),
      a_price: timeAxis.map(() => 100),
      s_cash: timeAxis.map(t => t),
    },
  };
}

describe('StatementPanel', () => {
  test('a section heading per section, a line per variable, with the rule printed', () => {
    render(<StatementPanel model={model()} result={result()} />);
    // Each section appears twice: as the table's heading row and as a scope tick.
    expect(screen.getAllByText('Profit & loss').length).toBe(2);
    expect(screen.getAllByText('Balance sheet').length).toBe(2);
    expect(screen.getByText('Revenue')).toBeTruthy();
    // The rule is on the row, not buried in a tooltip: sum / end / mean.
    const revenueRow = screen.getByText('Revenue').closest('td');
    expect(revenueRow.textContent).toMatch(/sum/i);
    const cashRow = screen.getByText('Cash').closest('td');
    expect(cashRow.textContent).toMatch(/end/i);
    const priceRow = screen.getByText('Price').closest('td');
    expect(priceRow.textContent).toMatch(/mean/i);
  });

  test('period columns come from the calendar, annual by default', () => {
    render(<StatementPanel model={model()} result={result()} />);
    expect(screen.getByRole('columnheader', { name: /2026/ })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: /2027/ })).toBeTruthy();
    // A year of a £365/year line is about £365, not 365 stored values summed.
    expect(screen.getAllByText('£365').length).toBeGreaterThan(0);
  });

  test('the period can be switched to quarters', () => {
    render(<StatementPanel model={model()} result={result()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Quarter' }));
    expect(screen.getByRole('columnheader', { name: /Q1 2026/ })).toBeTruthy();
    expect(screen.queryByRole('columnheader', { name: '2026' })).toBeNull();
  });

  test('unticking a section takes it out of the table only', () => {
    render(<StatementPanel model={model()} result={result()} />);
    expect(screen.getByText('Cash')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: /Balance sheet/ }));
    expect(screen.queryByText('Cash')).toBeNull();
    expect(screen.getByText('Revenue')).toBeTruthy();
  });

  test('an undated model offers slices and says so', () => {
    const undated = { ...model(), experimentDefaults: { timeUnit: 'unitless', startTime: 0, stopTime: 10, dt: 1 } };
    const run = { timeAxis: Array.from({ length: 11 }, (_, i) => i), timeSeries: { a_revenue: Array(11).fill(1), a_price: Array(11).fill(1), s_cash: Array(11).fill(1) } };
    render(<StatementPanel model={undated} result={run} />);
    expect(screen.getByRole('button', { name: 'Equal slices' })).toBeTruthy();
    expect(screen.getByText(/10 equal slices/)).toBeTruthy();
  });

  test('a partly covered period is marked and explained', () => {
    const recap = {
      ...model(),
      experimentDefaults: { startDate: '2026-10-01', timeUnit: 'days', stopTime: 100, dt: 1 },
      outputGroups: [{ id: 'g', name: 'All', variableIds: ['a_revenue'] }],
    };
    const run = { timeAxis: Array.from({ length: 101 }, (_, i) => i), timeSeries: { a_revenue: Array(101).fill(365) } };
    render(<StatementPanel model={recap} result={run} />);
    expect(screen.getByRole('columnheader', { name: /2026 \*/ })).toBeTruthy();
    expect(screen.getByText(/2026 covers only/)).toBeTruthy();
  });

  test('with nothing recorded it says what to do rather than drawing an empty grid', () => {
    render(<StatementPanel model={model()} result={{ timeAxis: [], timeSeries: {} }} />);
    expect(screen.getByText(/Nothing to show in this table/)).toBeTruthy();
  });

  // The spreadsheet export is the table on screen, not a second table: the
  // tests below pin the BOM (Excel and £), the raw numbers and the scope.
  test('Download CSV hands the table to the spreadsheet export, with a BOM for Excel', () => {
    render(<StatementPanel model={model()} result={result()} />);
    fireEvent.click(screen.getByRole('button', { name: /Download CSV/ }));
    expect(downloadText).toHaveBeenCalledTimes(1);
    const [text, filename, mime] = downloadText.mock.calls[0];
    expect(text.startsWith('\uFEFFLine,Units,Rule,2026,2027')).toBe(true);
    // The run ends on 1 Jan 2028, so 2028 is a single-step period. The rate is
    // £365/year and the model runs in days, so each 365-day year is £365 —
    // raw numbers, converted, not 365 days multiplied in.
    const revenue = text.split('\n').find(line => line.startsWith('Revenue,'));
    const cells = revenue.split(',').slice(3).map(Number);
    expect(cells[0]).toBeCloseTo(365, 0);
    expect(cells[1]).toBeCloseTo(365, 0);
    expect(filename).toBe('model_financial-table.csv');
    expect(mime).toBe('text/csv');
  });

  test('the CSV follows the ticks, so a finance-only table exports finance only', () => {
    render(<StatementPanel model={model()} result={result()} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /Balance sheet/ }));
    fireEvent.click(screen.getByRole('button', { name: /Download CSV/ }));
    const [text] = downloadText.mock.calls.at(-1);
    expect(text).not.toContain('Cash');
    expect(text).toContain('Revenue');
  });
});

// Comparison: pick a run the surface already holds, and switch between its
// values and the difference from this run. No extra engine run happens here —
// a picker that silently re-ran the model would be slow and surprising.
describe('StatementPanel — comparing runs', () => {
  const doubled = () => {
    const base = result();
    return { ...base, timeSeries: { ...base.timeSeries, a_revenue: base.timeAxis.map(() => 730) } };
  };
  const comparisons = () => [{ id: 'c1', label: 'High case', result: doubled() }];

  test('choosing a comparison shows its values, and the difference on request', () => {
    render(<StatementPanel model={model()} result={result()} comparisons={comparisons()} />);
    fireEvent.change(screen.getByLabelText('Run to show'), { target: { value: 'c1' } });
    expect(screen.getAllByText('£730').length).toBeGreaterThan(0); // the case's year
    fireEvent.click(screen.getByLabelText('Difference vs this run'));
    // 730 − 365: the change the case makes, per cell.
    expect(screen.getAllByText('£365').length).toBeGreaterThan(0);
  });

  test('a surface with no comparisons shows no picker at all', () => {
    render(<StatementPanel model={model()} result={result()} />);
    expect(screen.queryByLabelText('Run to show')).toBeNull();
    expect(screen.queryByLabelText('Difference vs this run')).toBeNull();
  });

  test('the difference control is disabled while this run is selected', () => {
    render(<StatementPanel model={model()} result={result()} comparisons={comparisons()} />);
    expect(screen.getByLabelText('Difference vs this run').disabled).toBe(true);
  });
});

describe('StatementPanel — arranging the lines', () => {
  test('without a change handler there is no Arrange control (the published page)', () => {
    render(<StatementPanel model={model()} result={result()} />);
    expect(screen.queryByRole('button', { name: 'Arrange lines' })).toBeNull();
  });

  test('Arrange lines opens the layout editor, and an edit in it is sent up as a model change', () => {
    const onChangeModel = vi.fn();
    render(<StatementPanel model={model()} result={result()} onChangeModel={onChangeModel} />);
    expect(screen.queryByLabelText('Rename section Profit & loss')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Arrange lines' }));
    const input = screen.getByLabelText('Rename section Profit & loss');
    fireEvent.change(input, { target: { value: 'P&L' } });
    fireEvent.blur(input);
    expect(onChangeModel).toHaveBeenCalled();
    const written = onChangeModel.mock.calls.at(-1)[0];
    expect(written.outputGroups[0].name).toBe('P&L');
  });
});

// The published page's segment picker scopes the table too: one segment's
// rows, or one combined row per variable for "All segments".
describe('StatementPanel — a segment scope', () => {
  const segmentedModel = () => ({
    stocks: [{ id: 's_pop', name: 'Population', units: 'people', subscripts: ['seg'] }],
    flows: [],
    auxiliaries: [],
    constants: [],
    subscriptRanges: [{ id: 'seg', name: 'Segment', elements: ['East', 'West'] }],
    experimentDefaults: { stopTime: 2, dt: 1 },
    outputGroups: [{ id: 'g', name: 'Population', variableIds: ['s_pop'] }],
  });
  const segmentedResult = () => ({
    timeAxis: [0, 1, 2],
    timeSeries: {
      s_pop: [{ East: 10, West: 20 }, { East: 12, West: 24 }, { East: 14, West: 28 }],
    },
  });

  test('element keeps that segment and says so', () => {
    render(<StatementPanel model={segmentedModel()} result={segmentedResult()} element="East" filterNote="Showing East." />);
    expect(screen.getByText('Population[East]')).toBeTruthy();
    expect(screen.queryByText('Population[West]')).toBeNull();
    expect(screen.getByText('Showing East.')).toBeTruthy();
  });

  test('aggregate shows one combined row, and the CSV follows it', () => {
    render(<StatementPanel model={segmentedModel()} result={segmentedResult()} aggregate filterNote="All segments combined." />);
    expect(screen.getByText('Population (all segments)')).toBeTruthy();
    expect(screen.queryByText('Population[East]')).toBeNull();
    expect(screen.getByText('All segments combined.')).toBeTruthy();
    const row = screen.getByText('Population (all segments)').closest('tr');
    expect(row.textContent).toContain('42');
    fireEvent.click(screen.getByRole('button', { name: /Download CSV/ }));
    const [text] = downloadText.mock.calls.at(-1);
    expect(text).toContain('Population (all segments)');
    expect(text).not.toContain('Population[East]');
  });

  test('without a scope every element is a row', () => {
    render(<StatementPanel model={segmentedModel()} result={segmentedResult()} />);
    expect(screen.getByText('Population[East]')).toBeTruthy();
    expect(screen.getByText('Population[West]')).toBeTruthy();
    expect(screen.queryByText('Population (all segments)')).toBeNull();
  });
});
