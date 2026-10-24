import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import StatementPanel from '../../src/ui/execute/StatementPanel.jsx';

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
    // The whole 2026 revenue is one year at £365/year, not 365 stored values.
    expect(screen.getByText('£365')).toBeTruthy();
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
});
