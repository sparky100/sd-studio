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

  test('renders a Date column with formatted calendar dates when dateMode is on and the model has a usable Start Date + time unit', () => {
    const m = { ...model(), experimentDefaults: { startDate: '1950-01-01', timeUnit: 'years' } };
    render(<ResultsTable result={result()} model={m} dateMode />);
    expect(screen.getByText('Date')).toBeTruthy();
    expect(screen.queryByText('Time')).toBeNull();
    expect(screen.getByText('1950')).toBeTruthy(); // t=0 — years unit shows just the year
    expect(screen.getByText('1952')).toBeTruthy(); // t=2 (years)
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
