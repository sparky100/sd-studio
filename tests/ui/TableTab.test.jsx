import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import TableTab from '../../src/ui/editors/TableTab.jsx';

afterEach(cleanup);

function baseModel() {
  return {
    stocks: [{ id: 's1', name: 'reservoir', initialEquation: 'kappa' }],
    flows: [
      { id: 'f1', name: 'outflow', equation: 'reservoir * rate', sourceStockId: 's1', destStockId: null },
      { id: 'f2', name: 'inflow', equation: 'kappa', sourceStockId: null, destStockId: 's1' },
    ],
    auxiliaries: [{ id: 'a1', name: 'rate', equation: '0.1' }],
    constants: [{ id: 'c1', name: 'kappa', value: 5 }],
    tableFunctions: [],
    causalLinks: [],
    backingLinks: [{ id: 'bl1', recordType: 'evidence', recordId: 'ev1', targetType: 'variable', targetId: 'a1' }],
  };
}

// Scopes queries to the table body — the type filter <select>'s <option>
// text (e.g. "Fixed value") duplicates the group-header and per-row Type
// badge text, so a page-wide getByText would be ambiguous for those labels.
function tbody() {
  return screen.getByRole('table').querySelector('tbody');
}

function rowFor(name) {
  return screen.getByText(name).closest('tr');
}

// A group header row has a single colSpan cell; a data row has one <td>
// per column. Both repeat the same Type-badge text, so picking either
// means filtering by cell count.
function dataRowByType(typeLabel) {
  const matches = within(tbody()).getAllByText(typeLabel);
  return matches.map(el => el.closest('tr')).find(tr => tr.querySelectorAll('td').length > 1);
}
function groupHeaderByType(typeLabel) {
  const matches = within(tbody()).getAllByText(typeLabel);
  return matches.map(el => el.closest('tr')).find(tr => tr.querySelectorAll('td').length === 1);
}

describe('TableTab', () => {
  test('groups rows into collapsible sections by type, Amounts first', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const groupHeaders = within(tbody()).getAllByText(/item/);
    expect(groupHeaders).toHaveLength(4); // Amounts, Flows, Calculations, Fixed values
    expect(screen.getByText('reservoir')).toBeTruthy();
    expect(screen.getByText('outflow')).toBeTruthy();
  });

  test('Type is the first column in each row', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const cells = within(rowFor('reservoir')).getAllByRole('cell');
    expect(cells[0].textContent).toBe('Amount');
    expect(cells[1].textContent).toBe('reservoir');
  });

  test('clicking the Type column header reverses group order, same sort affordance as any other column', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const firstGroupBadge = () => within(tbody()).getAllByRole('row')[0].querySelector('td span span:nth-child(2)').textContent;
    expect(firstGroupBadge()).toBe('Amount');
    const typeHeader = screen.getByRole('columnheader', { name: /Type/ });
    fireEvent.click(typeHeader); // first click: sortKey -> 'type', asc (unchanged group order)
    expect(firstGroupBadge()).toBe('Amount');
    fireEvent.click(typeHeader); // second click: same key -> toggles to desc (reversed group order)
    expect(firstGroupBadge()).toBe('Fixed value');
  });

  test('clicking a group header collapses and re-expands its rows', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const amountsHeader = groupHeaderByType('Amount');
    expect(screen.queryByText('reservoir')).toBeTruthy();
    fireEvent.click(amountsHeader);
    expect(screen.queryByText('reservoir')).toBeNull();
    fireEvent.click(amountsHeader);
    expect(screen.queryByText('reservoir')).toBeTruthy();
  });

  test('Collapse all / Expand all buttons toggle every section', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    fireEvent.click(screen.getByText('Collapse all'));
    expect(screen.queryByText('reservoir')).toBeNull();
    expect(screen.queryByText('outflow')).toBeNull();
    fireEvent.click(screen.getByText('Expand all'));
    expect(screen.getByText('reservoir')).toBeTruthy();
    expect(screen.getByText('outflow')).toBeTruthy();
  });

  test("an Amount's Inputs are the Flows piped into/out of it, not whatever its initial equation happens to reference", () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const reservoirCells = within(rowFor('reservoir')).getAllByRole('cell');
    // reservoir's initialEquation is "kappa" (a constant), but its actual
    // dependents are outflow (source) and inflow (dest).
    expect(reservoirCells[2].textContent).toBe('inflow, outflow');
  });

  test("a Flow/Calculation's Inputs still come from parsing its own equation", () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const outflowCells = within(rowFor('outflow')).getAllByRole('cell');
    expect(outflowCells[2].textContent).toBe('rate, reservoir');
  });

  test('Documented reuses the coverage feature\'s backing-status logic', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    expect(within(rowFor('rate')).getByText('Evidenced')).toBeTruthy();
    expect(within(rowFor('outflow')).getByText('Unbacked')).toBeTruthy();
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
    expect(screen.queryByText('reservoir')).toBeNull();
    expect(screen.queryByText('outflow')).toBeNull();
    expect(dataRowByType('Fixed value')).toBeTruthy();
  });

  test('clicking a Flow/Calculation Formula/Value cell opens the same EquationEditor Define uses, and every keystroke commits live', () => {
    const onChange = vi.fn();
    render(<TableTab model={baseModel()} onChange={onChange} />);
    fireEvent.click(within(rowFor('rate')).getByText('0.1'));
    const input = screen.getByPlaceholderText('Enter equation…');
    fireEvent.change(input, { target: { value: 'kappa * 2' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    const updated = onChange.mock.calls[0][0];
    expect(updated.auxiliaries[0].equation).toBe('kappa * 2');
    // Same causal-link sync Define's handleUpdate triggers.
    expect(updated.causalLinks).toContainEqual(expect.objectContaining({ fromId: 'c1', toId: 'a1' }));
  });

  test('clicking away closes the editor without altering what was already committed live', () => {
    const onChange = vi.fn();
    const { rerender } = render(<TableTab model={baseModel()} onChange={onChange} />);
    fireEvent.click(within(rowFor('rate')).getByText('0.1'));
    const input = screen.getByPlaceholderText('Enter equation…');
    fireEvent.change(input, { target: { value: 'kappa' } });
    const updatedModel = onChange.mock.calls[0][0];
    rerender(<TableTab model={updatedModel} onChange={onChange} />);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByPlaceholderText('Enter equation…')).toBeNull();
    expect(within(rowFor('rate')).getAllByRole('cell')[3].textContent).toBe('kappa');
  });

  test('a constant\'s Formula/Value cell is a live-committing number input, same as Define', () => {
    const onChange = vi.fn();
    render(<TableTab model={baseModel()} onChange={onChange} />);
    const kRow = dataRowByType('Fixed value');
    fireEvent.click(within(kRow).getByText('5'));
    const input = within(kRow).getByRole('spinbutton');
    fireEvent.change(input, { target: { value: '9' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].constants[0].value).toBe(9);
  });

  test('a subscripted constant is not inline-editable', () => {
    const model = {
      ...baseModel(),
      subscriptRanges: [{ id: 'sr1', name: 'Region', elements: ['North', 'South'] }],
      constants: [{ id: 'c1', name: 'kappa', value: { North: 1, South: 2 }, subscript: 'sr1' }],
    };
    render(<TableTab model={model} onChange={() => {}} />);
    const kRow = dataRowByType('Fixed value');
    fireEvent.click(within(kRow).getByText('2 element(s)'));
    expect(within(kRow).queryByRole('textbox')).toBeNull();
    expect(within(kRow).queryByRole('spinbutton')).toBeNull();
    expect(within(kRow).getByText('2 element(s)')).toBeTruthy();
  });

  test('empty model shows an empty state instead of a table', () => {
    render(<TableTab model={{ stocks: [], flows: [], auxiliaries: [], constants: [] }} onChange={() => {}} />);
    expect(screen.getByText(/No variables yet/)).toBeTruthy();
  });
});
