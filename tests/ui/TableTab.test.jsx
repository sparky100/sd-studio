import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import TableTab from '../../src/ui/editors/TableTab.jsx';

afterEach(cleanup);

function baseModel() {
  return {
    stocks: [{ id: 's1', name: 'reservoir', initialEquation: 'k' }],
    flows: [{ id: 'f1', name: 'outflow', equation: 'reservoir * rate', sourceStockId: 's1', destStockId: null }],
    auxiliaries: [{ id: 'a1', name: 'rate', equation: '0.1' }],
    constants: [{ id: 'c1', name: 'k', value: 5 }],
    tableFunctions: [],
    causalLinks: [],
    backingLinks: [{ id: 'bl1', recordType: 'evidence', recordId: 'ev1', targetType: 'variable', targetId: 'a1' }],
  };
}

function rowsInOrder() {
  // First column cell of every body row, in DOM order.
  const rows = screen.getAllByRole('row').slice(1); // drop header row
  return rows.map(r => within(r).getAllByRole('cell')[0].textContent);
}

// Scopes queries to the table body — the type filter <select>'s <option>
// text (e.g. "Fixed value") duplicates a row's Type badge text, so a
// page-wide getByText would be ambiguous for those labels.
function tbody() {
  return screen.getByRole('table').querySelector('tbody');
}

describe('TableTab', () => {
  test('lists one row per stock/flow/auxiliary/constant with plain-English type labels', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    expect(screen.getByText('reservoir')).toBeTruthy();
    expect(screen.getByText('outflow')).toBeTruthy();
    expect(screen.getByText('rate')).toBeTruthy();
    const kRow = within(tbody()).getByText('Fixed value').closest('tr');
    expect(within(kRow).getByText('k')).toBeTruthy();
    expect(within(tbody()).getByText('Amount')).toBeTruthy();
    expect(within(tbody()).getByText('Rate')).toBeTruthy();
    expect(within(tbody()).getByText('Calculation')).toBeTruthy();
  });

  test('Inputs column is derived from parsing each formula, not hand-entered', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    // outflow's equation references reservoir and rate.
    const outflowRow = screen.getByText('outflow').closest('tr');
    const outflowInputsCell = within(outflowRow).getAllByRole('cell')[2];
    expect(outflowInputsCell.textContent).toContain('rate');
    expect(outflowInputsCell.textContent).toContain('reservoir');
    // reservoir's initial equation references k (a constant).
    const reservoirRow = screen.getByText('reservoir').closest('tr');
    expect(within(reservoirRow).getAllByRole('cell')[2].textContent).toBe('k');
    // k (constant) has no formula, so no inputs.
    const kRow = within(tbody()).getByText('Fixed value').closest('tr');
    expect(within(kRow).getByText('—')).toBeTruthy();
  });

  test('Documented reuses the coverage feature\'s backing-status logic', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    // rate is backed by evidence -> Evidenced; everything else is Unbacked.
    const rateRow = screen.getByText('rate').closest('tr');
    expect(within(rateRow).getByText('Evidenced')).toBeTruthy();
    const kRow = within(tbody()).getByText('Fixed value').closest('tr');
    expect(within(kRow).getByText('Unbacked')).toBeTruthy();
  });

  test('filters by name', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText('Filter by name…'), { target: { value: 'out' } });
    expect(screen.getByText('outflow')).toBeTruthy();
    expect(screen.queryByText('reservoir')).toBeNull();
  });

  test('filters by type', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    fireEvent.change(screen.getByDisplayValue('All types'), { target: { value: 'constants' } });
    expect(screen.getByText('k')).toBeTruthy();
    expect(screen.queryByText('reservoir')).toBeNull();
    expect(screen.queryByText('outflow')).toBeNull();
  });

  test('sorts by clicking a column header, toggling direction on repeat clicks', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    // Default sort is by Name ascending: k, outflow, rate, reservoir.
    expect(rowsInOrder()).toEqual(['k', 'outflow', 'rate', 'reservoir']);
    fireEvent.click(screen.getByText('Name', { exact: false }));
    expect(rowsInOrder()).toEqual(['reservoir', 'rate', 'outflow', 'k']);
  });

  test('clicking a Formula/Value cell edits it inline, committing through the same update path as Define', () => {
    const onChange = vi.fn();
    render(<TableTab model={baseModel()} onChange={onChange} />);
    fireEvent.click(screen.getByText('0.1'));
    const input = screen.getByDisplayValue('0.1');
    fireEvent.change(input, { target: { value: 'k * 2' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledTimes(1);
    const updated = onChange.mock.calls[0][0];
    expect(updated.auxiliaries[0].equation).toBe('k * 2');
    // Editing through TableTab re-syncs causal links exactly like Define does.
    expect(updated.causalLinks).toContainEqual(expect.objectContaining({ fromId: 'c1', toId: 'a1' }));
  });

  test('Escape cancels an in-progress edit without calling onChange', () => {
    const onChange = vi.fn();
    render(<TableTab model={baseModel()} onChange={onChange} />);
    fireEvent.click(screen.getByText('0.1'));
    const input = screen.getByDisplayValue('0.1');
    fireEvent.change(input, { target: { value: 'garbage(' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText('0.1')).toBeTruthy();
  });

  test('a subscripted constant is not inline-editable', () => {
    const model = {
      ...baseModel(),
      subscriptRanges: [{ id: 'sr1', name: 'Region', elements: ['North', 'South'] }],
      constants: [{ id: 'c1', name: 'k', value: { North: 1, South: 2 }, subscript: 'sr1' }],
    };
    render(<TableTab model={model} onChange={() => {}} />);
    const kRow = within(tbody()).getByText('Fixed value').closest('tr');
    fireEvent.click(within(kRow).getByText('2 element(s)'));
    expect(within(kRow).queryByRole('textbox')).toBeNull();
    expect(within(kRow).getByText('2 element(s)')).toBeTruthy();
  });

  test('empty model shows an empty state instead of a table', () => {
    render(<TableTab model={{ stocks: [], flows: [], auxiliaries: [], constants: [] }} onChange={() => {}} />);
    expect(screen.getByText(/No variables yet/)).toBeTruthy();
  });
});
