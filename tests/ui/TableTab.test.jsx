import { useState } from 'react';
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import TableTab from '../../src/ui/editors/TableTab.jsx';
import { downloadText } from '../../src/ui/shared/downloadText.js';

// Intercepting at this module boundary (rather than jsdom's Blob/anchor
// mechanics) is only possible because downloadText is its own shared
// module — see downloadText.js's own comment for why it was extracted.
vi.mock('../../src/ui/shared/downloadText.js', () => ({ downloadText: vi.fn() }));

// jsdom in this environment has no native PointerEvent constructor — without
// one, @testing-library's fireEvent.pointerDown/Move/Up fall back to a plain
// Event with no clientX, which silently breaks the column-resize drag test
// below (TableTab's resize math reads e.clientX). PointerEvent is a MouseEvent
// subtype and only clientX/clientY (both inherited from MouseEvent) are
// needed here, so a MouseEvent-based stand-in is sufficient.
if (typeof window.PointerEvent === 'undefined') {
  window.PointerEvent = window.MouseEvent;
}

afterEach(cleanup);

const originalMatchMedia = window.matchMedia;
function setMobile(isMobile) {
  window.matchMedia = query => ({
    matches: isMobile && query.includes('640px'),
    media: query,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  });
}
beforeEach(() => { window.matchMedia = originalMatchMedia; });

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

// TableTab is a controlled component -- a test that renders it once with a
// static model prop and a bare vi.fn() onChange (as every other test in
// this file does) can't reproduce the actual bug this regression test is
// for: the real app re-renders TableTab with the UPDATED model after every
// onChange, and it's specifically THAT re-render — feeding the new,
// round-tripped model value back into the input's `value` prop — that
// used to erase an in-progress "-"/decimal-point keystroke. This wrapper
// closes that loop so the test exercises the same feedback cycle the real
// app does.
function ControlledTableTab({ initialModel, onChangeSpy }) {
  const [model, setModel] = useState(initialModel);
  return <TableTab model={model} onChange={m => { onChangeSpy(m); setModel(m); }} />;
}

function tbody() {
  return screen.getByRole('table').querySelector('tbody');
}

// A group header row has a single colSpan cell; a data row has one <td>
// per column. Every variable name can legitimately appear more than once
// (its own Name cell, plus anywhere it's listed as another row's Input or
// Output), so rows are located by the Name column's exact value rather
// than by a page-wide text search.
function dataRows() {
  return within(tbody()).getAllByRole('row').filter(tr => tr.querySelectorAll('td').length > 1);
}
function rowFor(name) {
  return dataRows().find(tr => {
    const nameCell = within(tr).getAllByRole('cell')[0];
    // The name cell is [type-badge][name][delete-button]; the name text is
    // the last span inside the variable's label wrapper.
    return nameCell.querySelector('span span:last-child')?.textContent === name;
  });
}
// Column positions in a data row, mirroring TableTab's COLUMNS order — one
// named map instead of magic indices sprinkled through the assertions, so
// the next column addition shifts exactly one place.
const CELL = { name: 0, formula: 1, units: 2, description: 3, flows: 4, influences: 5, dependents: 6 };
function groupHeaderByType(typeLabel) {
  const matches = within(tbody()).getAllByText(typeLabel);
  return matches.map(el => el.closest('tr')).find(tr => tr.querySelectorAll('td').length === 1);
}

// jsdom has no PointerEvent constructor, so fireEvent's pointer helpers can't
// carry clientX. Dispatch a native MouseEvent with the pointer event's type
// instead — React's synthetic system keys on the event type string, so the
// component's pointer handlers still fire with a reliable clientX.
function firePointer(el, type, init) {
  fireEvent(el, new window.MouseEvent(type, { bubbles: true, cancelable: true, composed: true, ...init }));
}

describe('TableTab — formula names', () => {
  // Plan A's second surface: the table shows every formula in the model, so
  // it is where "what is this name?" gets asked most. The cell stays a
  // click-to-edit target — a token is a span, not a button.
  test('a name in a formula answers a hover with its description', () => {
    const m = baseModel();
    m.constants = [{ id: 'c1', name: 'kappa', value: 5, description: 'Carrying capacity, in litres.' }];
    render(<TableTab model={m} onChange={() => {}} />);
    const cell = within(rowFor('inflow')).getAllByRole('cell')[CELL.formula];
    fireEvent.mouseEnter(within(cell).getByText('kappa'));
    const peek = screen.getByTestId('variable-peek');
    expect(peek.textContent).toContain('Carrying capacity, in litres.');
    expect(peek.textContent).toContain('= 5');
  });

  test('clicking a name still opens the formula editor', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const cell = within(rowFor('outflow')).getAllByRole('cell')[CELL.formula];
    fireEvent.click(within(cell).getByText('reservoir'));
    expect(screen.getByDisplayValue(/reservoir \* rate/)).toBeTruthy();
  });
});

describe('TableTab', () => {
  // Regression: the Design tab's "Table" sub-tab was renamed "Edit" this
  // session (it named the UI widget instead of the activity, unlike its
  // siblings Draw/Define/Describe/Interview, and collided with "Table
  // Functions" one level deeper in Define) -- this heading is the one place
  // TableTab.jsx prints its own tab name, independent of ModelDetail.jsx's
  // own tab-bar label.
  test('heading reads "Edit", not "Table"', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    expect(screen.getByText('Edit')).toBeTruthy();
    expect(screen.queryByText('Table')).toBeNull();
  });

  test('groups rows into collapsible sections by type, Stocks first', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const groupHeaders = within(tbody()).getAllByText(/item/);
    expect(groupHeaders).toHaveLength(4); // Stocks, Flows, Auxiliaries, Constants
    expect(rowFor('reservoir')).toBeTruthy();
    expect(rowFor('outflow')).toBeTruthy();
  });

  test('a row carries its type only as a coloured left rail, not a per-row text badge (the group header above already labels it)', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const cells = within(rowFor('reservoir')).getAllByRole('cell');
    expect(cells[0].textContent).not.toContain('Stock');
    expect(cells[0].textContent).toContain('reservoir');
    expect(cells[0].style.borderLeft).toMatch(/3px solid/);
    expect(cells).toHaveLength(7); // Name, Formula/Initial, Units, Description, Inflows/Outflows, Influences, Dependents
  });

  // Regression guard for the "Adequ…"/"Fractio…"/"Ratio o…" truncation
  // bug: data cells used to combine whiteSpace:'nowrap' with an ellipsis,
  // hiding the rest of a long name (or a long comma-joined Influences/
  // Dependents list) behind a single-line cutoff. The table's own
  // table-layout:fixed + explicit per-column <col> widths make wrapping
  // safe -- a long cell just grows its row taller, it can't bleed into a
  // neighbouring cell.
  test('the frozen Name cell stays a real table cell; its flex layout lives inside it', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const nameCell = within(rowFor('reservoir')).getAllByRole('cell')[0];
    // A `<td style="display:flex">` stops behaving as a table cell in desktop
    // browsers, making the first column's height, borders and alignment drift
    // from the rest of the row. The flex wrapper belongs inside the cell.
    expect(nameCell.style.display).not.toBe('flex');
    const wrapper = nameCell.firstElementChild;
    expect(wrapper.style.display).toBe('flex');
    expect(wrapper.style.alignItems).toBe('flex-start');
  });

  test('a long variable name wraps across multiple lines instead of truncating with an ellipsis', () => {
    const longName = 'Adequacy of the Ecosystem to Support Continued Growth';
    const model = { ...baseModel(), auxiliaries: [{ id: 'a2', name: longName, units: '', equation: '0.1' }] };
    render(<TableTab model={model} onChange={() => {}} />);
    const nameCell = within(rowFor(longName)).getAllByRole('cell')[0];
    expect(nameCell.textContent).toContain(longName); // full name present, not "Adequ…"
    expect(nameCell.style.whiteSpace).not.toBe('nowrap');
  });

  test('a long comma-joined Influences list wraps instead of truncating', () => {
    // Equations reference other variables by NAME, not id.
    const model = {
      ...baseModel(),
      auxiliaries: [
        { id: 'a2', name: 'demand_signal', units: '', equation: 'upstream_supplier_lead_time_adjustment + downstream_retailer_backlog_pressure + seasonal_demand_multiplier_factor' },
        { id: 'a3', name: 'upstream_supplier_lead_time_adjustment', units: '', equation: '0.1' },
        { id: 'a4', name: 'downstream_retailer_backlog_pressure', units: '', equation: '0.2' },
        { id: 'a5', name: 'seasonal_demand_multiplier_factor', units: '', equation: '0.3' },
      ],
    };
    render(<TableTab model={model} onChange={() => {}} />);
    // The Dependents (Inputs) column is the last cell -- a2 depends on
    // a3/a4/a5, whose full names should all be present, comma-joined.
    const cells = within(rowFor('demand_signal')).getAllByRole('cell');
    const dependentsCell = cells[cells.length - 1];
    expect(dependentsCell.textContent).toContain('upstream_supplier_lead_time_adjustment');
    expect(dependentsCell.textContent).toContain('downstream_retailer_backlog_pressure');
    expect(dependentsCell.textContent).toContain('seasonal_demand_multiplier_factor');
    expect(dependentsCell.style.whiteSpace).not.toBe('nowrap');
  });

  test('column order puts Formula/Initial directly after the frozen Name column', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const headers = screen.getAllByRole('columnheader').map(th => th.textContent.replace(/[▲▼]/g, '').trim());
    expect(headers).toEqual(['Name', 'Formula / Initial', 'Units', 'Description', 'Inflows / Outflows', 'Influences (Outputs)', 'Dependents (Inputs)']);
  });

  test('clicking the Name column header sorts rows within each group, same sort affordance as any other column', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const flowNames = () => dataRows()
      .map(tr => within(tr).getAllByRole('cell')[0].querySelector('span span:last-child').textContent)
      .filter(n => n === 'inflow' || n === 'outflow');
    expect(flowNames()).toEqual(['inflow', 'outflow']); // default asc
    fireEvent.click(screen.getByRole('columnheader', { name: /Name/ }));
    expect(flowNames()).toEqual(['outflow', 'inflow']); // toggled to desc
  });

  test('dragging a column header resize handle changes that column width', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const nameHeader = screen.getByRole('columnheader', { name: /Name/ });
    const handle = nameHeader.querySelector('span');
    firePointer(handle, 'pointerdown', { clientX: 100 });
    firePointer(handle, 'pointermove', { clientX: 150 });
    firePointer(handle, 'pointerup', { clientX: 150 });
    const nameCol = screen.getByRole('table').querySelector('colgroup col');
    expect(parseInt(nameCol.style.width, 10)).toBe(310); // default 260 + 50px drag
    expect(parseInt(nameHeader.style.width, 10)).toBe(310);
  });

  test('resize drag is clamped to the min/max column width', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const nameHeader = screen.getByRole('columnheader', { name: /Name/ });
    const handle = nameHeader.querySelector('span');
    firePointer(handle, 'pointerdown', { clientX: 100 });
    firePointer(handle, 'pointermove', { clientX: 5000 });
    const nameCol = screen.getByRole('table').querySelector('colgroup col');
    expect(parseInt(nameCol.style.width, 10)).toBe(900);
    firePointer(handle, 'pointerup', { clientX: 5000 });
  });

  test('resize grip is visible by default and brighter on hover', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const nameHeader = screen.getByRole('columnheader', { name: /Name/ });
    const grip = nameHeader.querySelector('span span');
    expect(grip.style.background).not.toBe('transparent');
    const defaultBg = grip.style.background;
    fireEvent.pointerEnter(nameHeader.querySelector('span'));
    expect(grip.style.background).not.toBe(defaultBg);
    fireEvent.pointerLeave(nameHeader.querySelector('span'));
    expect(grip.style.background).toBe(defaultBg);
  });

  test('dragging a resize handle does not also sort the column', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const nameHeader = screen.getByRole('columnheader', { name: /Name/ });
    const handle = nameHeader.querySelector('span');
    const before = parseInt(nameHeader.style.width, 10);
    firePointer(handle, 'pointerdown', { clientX: 100 });
    firePointer(handle, 'pointermove', { clientX: 150 });
    firePointer(handle, 'pointerup', { clientX: 150 });
    expect(parseInt(nameHeader.style.width, 10)).not.toBe(before);
    // Clicking the header now would normally sort; after a drag it should not.
    fireEvent.click(nameHeader);
    const flowNames = () => dataRows()
      .map(tr => within(tr).getAllByRole('cell')[0].querySelector('span span:last-child')?.textContent)
      .filter(n => n === 'inflow' || n === 'outflow');
    expect(flowNames()).toEqual(['inflow', 'outflow']); // still default asc
  });

  test('pressing Enter/Space on a focused column header sorts it, same as clicking (keyboard access)', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const flowNames = () => dataRows()
      .map(tr => within(tr).getAllByRole('cell')[0].querySelector('span span:last-child').textContent)
      .filter(n => n === 'inflow' || n === 'outflow');
    const nameHeader = screen.getByRole('columnheader', { name: /Name/ });
    expect(nameHeader.tabIndex).toBe(0);
    fireEvent.keyDown(nameHeader, { key: 'Enter' });
    expect(flowNames()).toEqual(['outflow', 'inflow']); // toggled to desc, same as a click
    fireEvent.keyDown(nameHeader, { key: ' ' });
    expect(flowNames()).toEqual(['inflow', 'outflow']); // toggled back
  });

  test('resize listeners removed on unmount are the exact same ones that were added, even after a re-render (regression)', () => {
    // A plain (non-memoized) resize handler is a new function every render;
    // the mount-time cleanup effect would only ever know about the FIRST
    // render's version, so unmounting mid-drag after any re-render (typing
    // in the filter, sorting, editing a cell — all routine) would remove a
    // listener that doesn't match what startResize actually attached,
    // leaking a live window listener and leaving the resize cursor stuck.
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    const { unmount, rerender } = render(<TableTab model={baseModel()} onChange={() => {}} />);
    const nameHeader = screen.getByRole('columnheader', { name: /Name/ });
    const handle = nameHeader.querySelector('span');

    rerender(<TableTab model={baseModel()} onChange={() => {}} />); // re-render before the drag starts
    firePointer(handle, 'pointerdown', { clientX: 100 }); // starts the drag, registers window listeners
    expect(document.body.style.cursor).toBe('col-resize');

    const addedMove = addSpy.mock.calls.find(c => c[0] === 'pointermove')?.[1];
    expect(addedMove).toBeTruthy();

    unmount(); // mid-drag unmount

    const removedMove = removeSpy.mock.calls.filter(c => c[0] === 'pointermove').map(c => c[1]);
    expect(removedMove).toContain(addedMove); // the exact function that was added must be the one removed
    expect(document.body.style.cursor).toBe(''); // and the stuck cursor/no-select styles are cleared
    expect(document.body.style.userSelect).toBe('');

    addSpy.mockRestore();
    removeSpy.mockRestore();
  });

  test('clicking a group header collapses and re-expands its rows', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const amountsToggle = within(groupHeaderByType('Stock')).getByRole('button');
    expect(rowFor('reservoir')).toBeTruthy();
    fireEvent.click(amountsToggle);
    expect(rowFor('reservoir')).toBeUndefined();
    expect(amountsToggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(amountsToggle);
    expect(rowFor('reservoir')).toBeTruthy();
    expect(amountsToggle.getAttribute('aria-expanded')).toBe('true');
  });

  test('a group header toggle is keyboard-focusable, unlike a bare clickable row', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const amountsToggle = within(groupHeaderByType('Stock')).getByRole('button');
    expect(amountsToggle.tagName).toBe('BUTTON');
    expect(amountsToggle.getAttribute('aria-label')).toMatch(/Stock group/);
  });

  test('Collapse all / Expand all buttons toggle every section', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    fireEvent.click(screen.getByText('Collapse all'));
    expect(dataRows()).toHaveLength(0);
    fireEvent.click(screen.getByText('Expand all'));
    expect(rowFor('reservoir')).toBeTruthy();
    expect(rowFor('outflow')).toBeTruthy();
  });

  test("a Stock's Inflows/Outflows are the Flows piped into/out of it", () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const reservoirCells = within(rowFor('reservoir')).getAllByRole('cell');
    expect(reservoirCells[CELL.flows].textContent).toBe('In: inflow · Out: outflow');
  });

  test("a Stock's Dependents (Inputs) is equation-derived from its initial equation, not from its piped flows", () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const reservoirCells = within(rowFor('reservoir')).getAllByRole('cell');
    // reservoir's initialEquation is "kappa" (a constant) — that's now its
    // Dependents, not the flows piped into/out of it (those live in the
    // separate Inflows/Outflows column, checked above).
    expect(reservoirCells[CELL.dependents].textContent).toBe('kappa');
  });

  test('non-Stock rows show — in the Inflows/Outflows column, since only Stocks have pipes', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    expect(within(rowFor('outflow')).getAllByRole('cell')[CELL.flows].textContent).toBe('—');
    expect(within(rowFor('rate')).getAllByRole('cell')[CELL.flows].textContent).toBe('—');
    expect(within(rowFor('kappa')).getAllByRole('cell')[CELL.flows].textContent).toBe('—');
  });

  test("a Flow/Auxiliary's Dependents still come from parsing its own equation", () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const outflowCells = within(rowFor('outflow')).getAllByRole('cell');
    // Rendered as individual chips (not a comma-joined string) — see the
    // chip-rendering test below — so each name is checked independently.
    expect(outflowCells[CELL.dependents].textContent).toContain('rate');
    expect(outflowCells[CELL.dependents].textContent).toContain('reservoir');
  });

  // Regression guard for the switch from comma-joined text to individual
  // chips: each Influences/Dependents name now renders in its own element,
  // which is what actually stops a long, underscore-heavy name from
  // breaking mid-word — a plain wrapped string has no such boundary.
  test('Influences/Dependents render each name as its own chip element, not one comma-joined string', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    const outflowCells = within(rowFor('outflow')).getAllByRole('cell');
    const chips = outflowCells[CELL.dependents].querySelectorAll('span');
    const chipTexts = Array.from(chips).map(el => el.textContent).filter(text => text === 'rate' || text === 'reservoir');
    expect(chipTexts.sort()).toEqual(['rate', 'reservoir']);
  });

  test('Influences (Outputs) unions equation-references with flow-pipe connections', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    // outflow's equation ("reservoir * rate") reads reservoir, so reservoir's
    // Influences includes outflow.
    expect(within(rowFor('reservoir')).getAllByRole('cell')[CELL.influences].textContent).toBe('outflow');
    // outflow is piped FROM reservoir (sourceStockId), so it influences
    // reservoir directly, regardless of what its own equation names.
    expect(within(rowFor('outflow')).getAllByRole('cell')[CELL.influences].textContent).toBe('reservoir');
    // inflow is piped INTO reservoir (destStockId) — same direct pipe
    // influence, even though inflow's own equation ("kappa") never mentions
    // reservoir.
    expect(within(rowFor('inflow')).getAllByRole('cell')[CELL.influences].textContent).toBe('reservoir');
    // rate is read by outflow's equation.
    expect(within(rowFor('rate')).getAllByRole('cell')[CELL.influences].textContent).toBe('outflow');
    // kappa is read by inflow's equation AND by reservoir's initial equation
    // — under the new uniform equation-parsing, both count, so kappa now
    // influences both (previously reservoir's Inputs/Outputs were structural,
    // not equation-derived, so only inflow showed up here). Rendered as
    // individual chips (not a comma-joined string), so checked independently.
    const kappaInfluences = within(rowFor('kappa')).getAllByRole('cell')[CELL.influences];
    expect(kappaInfluences.textContent).toContain('inflow');
    expect(kappaInfluences.textContent).toContain('reservoir');
  });

  test('filters by name', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText('Filter by name…'), { target: { value: 'out' } });
    expect(rowFor('outflow')).toBeTruthy();
    expect(rowFor('reservoir')).toBeUndefined();
  });

  test('filters by type', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    fireEvent.change(screen.getByDisplayValue('All types'), { target: { value: 'constants' } });
    expect(rowFor('reservoir')).toBeUndefined();
    expect(rowFor('outflow')).toBeUndefined();
    expect(rowFor('kappa')).toBeTruthy();
  });

  test('a Flow/Auxiliary formula cell is staged: typing does not commit until Enter', () => {
    const onChange = vi.fn();
    render(<TableTab model={baseModel()} onChange={onChange} />);
    fireEvent.click(within(rowFor('rate')).getByText('0.1'));
    const input = screen.getByPlaceholderText('Enter equation…');
    expect(input.value).toBe('=0.1'); // "=" prefix marks Formula Mode
    fireEvent.change(input, { target: { value: '=kappa * 2' } });
    expect(onChange).not.toHaveBeenCalled(); // staged — nothing committed yet
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.queryByPlaceholderText('Enter equation…')).toBeNull(); // closed after commit
    expect(onChange).toHaveBeenCalledTimes(1);
    const updated = onChange.mock.calls[0][0];
    expect(updated.auxiliaries[0].equation).toBe('kappa * 2');
    // Same causal-link sync Define's handleUpdate triggers.
    expect(updated.causalLinks).toContainEqual(expect.objectContaining({ fromId: 'c1', toId: 'a1' }));
  });

  test('Escape discards the staged edit without committing', () => {
    const onChange = vi.fn();
    render(<TableTab model={baseModel()} onChange={onChange} />);
    fireEvent.click(within(rowFor('rate')).getByText('0.1'));
    const input = screen.getByPlaceholderText('Enter equation…');
    fireEvent.change(input, { target: { value: '=kappa' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByPlaceholderText('Enter equation…')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  test('clicking away discards the staged edit without committing', () => {
    const onChange = vi.fn();
    render(<TableTab model={baseModel()} onChange={onChange} />);
    fireEvent.click(within(rowFor('rate')).getByText('0.1'));
    const input = screen.getByPlaceholderText('Enter equation…');
    fireEvent.change(input, { target: { value: '=kappa' } });
    fireEvent.mouseDown(document.body);
    expect(screen.queryByPlaceholderText('Enter equation…')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    expect(within(rowFor('rate')).getAllByRole('cell')[1].textContent).toBe('0.1');
  });

  test('Tab commits the staged edit and moves to the next editable cell', () => {
    const onChange = vi.fn();
    render(<TableTab model={baseModel()} onChange={onChange} />);
    fireEvent.click(within(rowFor('rate')).getByText('0.1'));
    const input = screen.getByPlaceholderText('Enter equation…');
    fireEvent.change(input, { target: { value: '=0.2' } });
    fireEvent.keyDown(input, { key: 'Tab' });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].auxiliaries[0].equation).toBe('0.2');
    // The next editable row after rate (auxiliary) is kappa (constant).
    expect(within(rowFor('kappa')).getByRole('textbox')).toBeTruthy();
  });

  test('a constant\'s Formula/Value cell is a live-committing number input, same as Define', () => {
    const onChange = vi.fn();
    render(<TableTab model={baseModel()} onChange={onChange} />);
    const kRow = rowFor('kappa');
    fireEvent.click(within(kRow).getByText('5'));
    const input = within(kRow).getByRole('textbox');
    fireEvent.change(input, { target: { value: '9' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].constants[0].value).toBe(9);
  });

  test('editing a constant then pressing Tab does not write a spurious equation field (regression)', () => {
    // Constants live-commit their value on every keystroke and never use the
    // staged-formula path at all — Tab used to still run the staged-commit
    // logic regardless, re-writing the PRE-EDIT staged text as a bogus
    // `equation` field onto the constant (a field constants should never
    // have), because only the Enter handler excluded constants, not Tab.
    const onChange = vi.fn();
    render(<TableTab model={baseModel()} onChange={onChange} />);
    const kRow = rowFor('kappa');
    fireEvent.click(within(kRow).getByText('5'));
    const input = within(kRow).getByRole('textbox');
    fireEvent.change(input, { target: { value: '9' } }); // live-commits value: 9
    fireEvent.keyDown(input, { key: 'Tab' }); // must only move focus, not commit anything else
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].constants[0]).toEqual({ id: 'c1', name: 'kappa', value: 9 });
  });

  // Regression: the constant Value input used to bind its displayed value
  // straight to String(model value) (row.formulaText), so every keystroke's
  // round trip through Number(text) -> back to a string on the next render
  // silently erased whatever the model's string form didn't preserve — a
  // trailing "." (Number("3.") stringifies back to "3") or a lone leading
  // "-" (Number("-") is NaN). Real (non-integer) and negative values could
  // never actually be typed. Uses ControlledTableTab, not a bare model prop
  // + vi.fn(), specifically to exercise the re-render this bug depended on.
  test('typing a decimal value for a constant is not erased mid-entry (regression)', () => {
    const onChange = vi.fn();
    render(<ControlledTableTab initialModel={baseModel()} onChangeSpy={onChange} />);
    fireEvent.click(within(rowFor('kappa')).getByText('5'));
    const input = within(rowFor('kappa')).getByRole('textbox');
    fireEvent.change(input, { target: { value: '3' } });
    fireEvent.change(input, { target: { value: '3.' } }); // the trailing "." must survive this render
    expect(input.value).toBe('3.');
    fireEvent.change(input, { target: { value: '3.5' } });
    expect(input.value).toBe('3.5');
    expect(onChange.mock.calls.at(-1)[0].constants[0].value).toBe(3.5);
  });

  test('typing a negative value for a constant is not erased mid-entry (regression)', () => {
    const onChange = vi.fn();
    render(<ControlledTableTab initialModel={baseModel()} onChangeSpy={onChange} />);
    fireEvent.click(within(rowFor('kappa')).getByText('5'));
    const input = within(rowFor('kappa')).getByRole('textbox');
    fireEvent.change(input, { target: { value: '-' } }); // Number('-') is NaN — must not be discarded from the field
    expect(input.value).toBe('-');
    fireEvent.change(input, { target: { value: '-4' } });
    expect(input.value).toBe('-4');
    expect(onChange.mock.calls.at(-1)[0].constants[0].value).toBe(-4);
  });

  test('an incomplete constant value (e.g. a lone "-") is never committed to the model', () => {
    const onChange = vi.fn();
    render(<ControlledTableTab initialModel={baseModel()} onChangeSpy={onChange} />);
    fireEvent.click(within(rowFor('kappa')).getByText('5'));
    const input = within(rowFor('kappa')).getByRole('textbox');
    fireEvent.change(input, { target: { value: '-' } });
    expect(onChange).not.toHaveBeenCalled(); // NaN never written
  });

  test('a subscripted constant is not inline-editable', () => {
    const model = {
      ...baseModel(),
      subscriptRanges: [{ id: 'sr1', name: 'Region', elements: ['North', 'South'] }],
      constants: [{ id: 'c1', name: 'kappa', value: { North: 1, South: 2 }, subscript: 'sr1' }],
    };
    render(<TableTab model={model} onChange={() => {}} />);
    const kRow = rowFor('kappa');
    fireEvent.click(within(kRow).getByText('2 element(s)'));
    expect(within(kRow).queryByRole('textbox')).toBeNull();
    expect(within(kRow).queryByRole('textbox')).toBeNull();
    expect(within(kRow).getByText('2 element(s)')).toBeTruthy();
  });

  // Regression: the desktop table's Name column was static text with no
  // editing UI at all — for every row, not just newly-added ones (a user
  // only noticed via the add-row flow, since a fresh row's placeholder name
  // is the first thing they'd want to change). Only the mobile card view
  // ever got a Name input.
  describe('Name cell editing (desktop)', () => {
    // rowFor() locates a row by matching its Name cell's exact text, which
    // stops matching the moment that cell becomes an <input> — so every test
    // here grabs the row reference (or the span to click) BEFORE entering
    // edit mode, then uses the page-wide (unscoped) "Name" label for the
    // input itself, since only one row is ever in edit mode at a time.
    test('clicking a Name cell turns it into a text input, pre-filled with the current name', () => {
      render(<TableTab model={baseModel()} onChange={() => {}} />);
      fireEvent.click(within(rowFor('reservoir')).getByText('reservoir'));
      const input = screen.getByLabelText('Name');
      expect(input.value).toBe('reservoir');
    });

    test('Enter commits the new name via renameVariableEverywhere (propagates to referencing equations)', () => {
      const onChange = vi.fn();
      render(<TableTab model={baseModel()} onChange={onChange} />);
      fireEvent.click(within(rowFor('reservoir')).getByText('reservoir'));
      const input = screen.getByLabelText('Name');
      fireEvent.change(input, { target: { value: 'tank' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(onChange).toHaveBeenCalledTimes(1);
      const updated = onChange.mock.calls[0][0];
      expect(updated.stocks[0].name).toBe('tank');
      // outflow's equation referenced "reservoir" — renamed everywhere, not just the stock's own field.
      expect(updated.flows.find(f => f.id === 'f1').equation).toBe('tank * rate');
    });

    test('blurring the input (click away) commits, unlike the Formula cell\'s discard-on-click-away', () => {
      const onChange = vi.fn();
      render(<TableTab model={baseModel()} onChange={onChange} />);
      fireEvent.click(within(rowFor('reservoir')).getByText('reservoir'));
      const input = screen.getByLabelText('Name');
      fireEvent.change(input, { target: { value: 'tank' } });
      fireEvent.blur(input);
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange.mock.calls[0][0].stocks[0].name).toBe('tank');
    });

    test('Escape discards the draft and reverts to the committed name, without committing', () => {
      const onChange = vi.fn();
      render(<TableTab model={baseModel()} onChange={onChange} />);
      fireEvent.click(within(rowFor('reservoir')).getByText('reservoir'));
      const input = screen.getByLabelText('Name');
      fireEvent.change(input, { target: { value: 'tank' } });
      fireEvent.keyDown(input, { key: 'Escape' });
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.queryByLabelText('Name')).toBeNull(); // closed
      expect(within(rowFor('reservoir')).getByText('reservoir')).toBeTruthy(); // reverted
    });

    test('an empty name is rejected — reverts to the last committed name with an inline error, no commit', () => {
      const onChange = vi.fn();
      render(<TableTab model={baseModel()} onChange={onChange} />);
      fireEvent.click(within(rowFor('reservoir')).getByText('reservoir'));
      const input = screen.getByLabelText('Name');
      fireEvent.change(input, { target: { value: '   ' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByText(/Name can't be empty/)).toBeTruthy();
      expect(screen.getByLabelText('Name').value).toBe('reservoir');
    });

    test('a colliding name is rejected — reverts to the last committed name with an inline error, no commit', () => {
      const onChange = vi.fn();
      render(<TableTab model={baseModel()} onChange={onChange} />);
      fireEvent.click(within(rowFor('reservoir')).getByText('reservoir'));
      const input = screen.getByLabelText('Name');
      fireEvent.change(input, { target: { value: 'rate' } }); // collides with the existing auxiliary 'rate'
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByText(/already used by another variable/)).toBeTruthy();
      expect(screen.getByLabelText('Name').value).toBe('reservoir');
    });

    test('F2 on a focused (not-yet-editing) Name cell starts editing, same convention as the Formula cell', () => {
      render(<TableTab model={baseModel()} onChange={() => {}} />);
      const nameSpan = within(rowFor('reservoir')).getByText('reservoir');
      fireEvent.keyDown(nameSpan, { key: 'F2' });
      expect(screen.getByLabelText('Name')).toBeTruthy();
    });

    // The exact bug report: add a row via the + Add menu, then rename it —
    // this is what surfaced the desktop table never having name-editing at
    // all, so it's worth its own explicit end-to-end case.
    test('a freshly-added row\'s name is editable, same as any existing row', () => {
      const onChange = vi.fn();
      const { rerender } = render(<TableTab model={baseModel()} onChange={onChange} />);
      fireEvent.click(screen.getByLabelText('Add variable'));
      fireEvent.click(screen.getByRole('button', { name: 'Constant' })); // disambiguate from the type-filter <option> of the same text
      const created = onChange.mock.calls[0][0];
      const newConstant = created.constants[created.constants.length - 1];
      rerender(<TableTab model={created} onChange={onChange} />);
      fireEvent.click(within(rowFor(newConstant.name)).getByText(newConstant.name));
      const input = screen.getByLabelText('Name');
      fireEvent.change(input, { target: { value: 'Death Rate' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      const final = onChange.mock.calls[1][0];
      expect(final.constants.find(c => c.id === newConstant.id).name).toBe('Death Rate');
    });
  });

  test('empty model shows an empty state instead of a table', () => {
    render(<TableTab model={{ stocks: [], flows: [], auxiliaries: [], constants: [] }} onChange={() => {}} />);
    expect(screen.getByText(/No variables yet/)).toBeTruthy();
  });

  test('Add menu creates a new variable of the chosen kind', () => {
    const onChange = vi.fn();
    render(<TableTab model={baseModel()} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add variable' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stock' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    const updated = onChange.mock.calls[0][0];
    expect(updated.stocks.length).toBe(2);
    expect(updated.stocks[1].name).toMatch(/^Stock \d+$/);
    expect(updated.graph?.nodes?.[updated.stocks[1].id]).toBeTruthy();
  });

  test('delete button removes a variable with no references', () => {
    const onChange = vi.fn();
    const model = {
      stocks: [], flows: [], auxiliaries: [], constants: [{ id: 'c1', name: 'kappa', value: 5 }],
      tableFunctions: [], causalLinks: [], backingLinks: [],
    };
    render(<TableTab model={model} onChange={onChange} />);
    const kRow = rowFor('kappa');
    fireEvent.click(within(kRow).getByRole('button', { name: 'Delete kappa' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    const updated = onChange.mock.calls[0][0];
    expect(updated.constants).toHaveLength(0);
  });

  test('delete button warns when equations reference the variable, and Delete anyway cascades', () => {
    const onChange = vi.fn();
    render(<TableTab model={baseModel()} onChange={onChange} />);
    const rateRow = rowFor('rate');
    fireEvent.click(within(rateRow).getByRole('button', { name: 'Delete rate' }));
    expect(onChange).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: /Delete anyway/ });
    expect(dialog).toBeTruthy();
    expect(within(dialog).getByText(/Flow "outflow" — equation/)).toBeTruthy();
    // backingLink to `rate` is cascaded too, surfaced so nothing is silent.
    expect(within(dialog).getByText(/1 evidence\/assumption link/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete anyway' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    const updated = onChange.mock.calls[0][0];
    expect(updated.auxiliaries.find(a => a.id === 'a1')).toBeUndefined();
    expect(updated.backingLinks).toHaveLength(0);
    expect(screen.queryByRole('dialog', { name: /Delete anyway/ })).toBeNull();
  });

  test('delete button confirms then cascades when only structural references exist', () => {
    const onChange = vi.fn();
    const model = {
      stocks: [], flows: [], auxiliaries: [{ id: 'a1', name: 'rate', equation: '0.1' }],
      constants: [], tableFunctions: [],
      causalLinks: [{ id: 'cl1', fromId: 'a1', toId: 'x', polarity: '+' }],
      backingLinks: [],
    };
    render(<TableTab model={model} onChange={onChange} />);
    const rateRow = rowFor('rate');
    fireEvent.click(within(rateRow).getByRole('button', { name: 'Delete rate' }));
    expect(onChange).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: /^Delete\?$/ });
    expect(within(dialog).getByText(/1 causal link/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    const updated = onChange.mock.calls[0][0];
    expect(updated.auxiliaries).toHaveLength(0);
    expect(updated.causalLinks).toHaveLength(0);
  });

  test('delete button removes a variable with nothing else affected, with no dialog', () => {
    const onChange = vi.fn();
    render(<TableTab model={baseModel()} onChange={onChange} />);
    const inflowRow = rowFor('inflow');
    fireEvent.click(within(inflowRow).getByRole('button', { name: 'Delete inflow' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('deleting a stock plumbed only via drag-and-drop (no equation mentions it) still warns before disconnecting the flow', () => {
    // Regression: a stock's only connection to a flow can be the pipe itself
    // (sourceStockId/destStockId), with no equation text naming the stock at
    // all. That used to be invisible to the delete check, so the delete
    // fired with zero confirmation, silently turning the flow into a
    // disconnected cloud flow.
    const onChange = vi.fn();
    const model = {
      stocks: [{ id: 's1', name: 'tank', initialEquation: '0' }],
      flows: [{ id: 'f1', name: 'inflow', equation: '5', sourceStockId: null, destStockId: 's1' }],
      auxiliaries: [], constants: [], tableFunctions: [], causalLinks: [], backingLinks: [],
    };
    render(<TableTab model={model} onChange={onChange} />);
    fireEvent.click(within(rowFor('tank')).getByRole('button', { name: 'Delete tank' }));
    expect(onChange).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: /^Delete\?$/ });
    expect(within(dialog).getByText(/1 flow connection/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    const updated = onChange.mock.calls[0][0];
    expect(updated.stocks).toHaveLength(0);
    expect(updated.flows.find(f => f.id === 'f1').destStockId).toBeNull();
  });

  // Regression for a bug where dragging a column's resize grip visibly did
  // nothing: the <table> had width:'auto' (+ minWidth:'100%'), and with
  // table-layout:fixed that makes the browser stretch the table to its
  // container and scale every <col> width PROPORTIONALLY to fill it,
  // instead of honoring them as literal pixel values — so growing one
  // column shrank every other column to compensate, diluting the drag to
  // the point of being imperceptible. The fix gives <table> an explicit
  // pixel width (the sum of colWidths), which is what makes table-layout:
  // fixed treat column widths as literal. This test can't see real layout
  // (jsdom does no CSS box-model math), so it asserts on the inline style
  // values React actually sets rather than measured pixel geometry — but
  // that's exactly the mechanism the bug was in, so it's a faithful check.
  test('dragging a column resize grip changes only that column, and the table stays exactly as wide as the sum of its columns', () => {
    const { container } = render(<TableTab model={baseModel()} onChange={() => {}} />);
    const table = screen.getByRole('table');
    const startTableWidth = parseFloat(table.style.width);
    expect(table.style.width.endsWith('px')).toBe(true);
    expect(Number.isNaN(startTableWidth)).toBe(false);

    const formulaHeader = screen.getByRole('columnheader', { name: /Formula \/ Initial/ });
    const otherHeader = screen.getByRole('columnheader', { name: /^Name/ }); // "Name" col is the default sortKey, so its header also carries a ▲ sort-direction glyph
    const grip = formulaHeader.querySelector('span');
    expect(grip).toBeTruthy();

    const cols = container.querySelectorAll('col');
    const startColWidths = Array.from(cols).map(c => parseFloat(c.style.width));

    fireEvent.pointerDown(grip, { clientX: 500 });
    fireEvent.pointerMove(window, { clientX: 560 }); // +60px drag
    fireEvent.pointerUp(window);

    const endColWidths = Array.from(cols).map(c => parseFloat(c.style.width));
    // Only the dragged (formula) column's <col> changed...
    const changedIndices = endColWidths.map((w, i) => w !== startColWidths[i] ? i : -1).filter(i => i !== -1);
    expect(changedIndices).toEqual([1]); // COLUMNS order: name, formula, flows, influences, dependents
    expect(endColWidths[1] - startColWidths[1]).toBe(60);
    // ...and the table's own width grew by exactly that delta, not
    // redistributed away — the whole point of the fix.
    const endTableWidth = parseFloat(table.style.width);
    expect(endTableWidth - startTableWidth).toBe(60);
    // A column not touched by the drag is untouched in the DOM too.
    expect(otherHeader.style.width).toBe(`${startColWidths[0]}px`);
  });

  describe('mobile card view', () => {
    beforeEach(() => setMobile(true));

    test('renders cards instead of a table', () => {
      render(<TableTab model={baseModel()} onChange={() => {}} />);
      expect(screen.queryByRole('table')).toBeNull();
      // Each collapsed card is a button with an explicit aria-label.
      expect(screen.getByRole('button', { name: 'Expand reservoir' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Expand outflow' })).toBeTruthy();
    });

    test('tapping a card expands it and reveals editable fields', () => {
      render(<TableTab model={baseModel()} onChange={() => {}} />);
      fireEvent.click(screen.getByRole('button', { name: 'Expand rate' }));
      expect(screen.getByLabelText(/Name/)).toBeTruthy();
      expect(screen.getByLabelText(/Formula \/ Initial/)).toBeTruthy();
      expect(screen.getByLabelText(/Units/)).toBeTruthy();
      expect(screen.getByLabelText(/Description/)).toBeTruthy();
    });

    test('editing a name in a card commits through onChange', () => {
      const onChange = vi.fn();
      render(<TableTab model={baseModel()} onChange={onChange} />);
      fireEvent.click(screen.getByRole('button', { name: 'Expand rate' }));
      const nameInput = screen.getByLabelText(/Name/);
      fireEvent.change(nameInput, { target: { value: 'growth_rate' } });
      fireEvent.blur(nameInput);
      expect(onChange).toHaveBeenCalledTimes(1);
      const updated = onChange.mock.calls[0][0];
      expect(updated.auxiliaries[0].name).toBe('growth_rate');
    });

    test('name editing allows clearing and retyping the first character without reverting', () => {
      const onChange = vi.fn();
      render(<TableTab model={baseModel()} onChange={onChange} />);
      fireEvent.click(screen.getByRole('button', { name: 'Expand rate' }));
      const nameInput = screen.getByLabelText(/Name/);
      fireEvent.focus(nameInput);
      fireEvent.change(nameInput, { target: { value: '' } });
      expect(nameInput.value).toBe('');
      fireEvent.change(nameInput, { target: { value: 'g' } });
      expect(nameInput.value).toBe('g');
      fireEvent.change(nameInput, { target: { value: 'growth_rate' } });
      fireEvent.blur(nameInput);
      expect(onChange).toHaveBeenCalledTimes(1);
      const updated = onChange.mock.calls[0][0];
      expect(updated.auxiliaries[0].name).toBe('growth_rate');
    });

    test('blurring an emptied name field reverts it and shows a validation message instead of silently discarding it', () => {
      // renameVariableEverywhere silently no-ops on an empty name, so
      // clearing the field and blurring away (tabbing to another field,
      // clicking elsewhere) used to just revert with zero feedback that the
      // edit was rejected.
      const onChange = vi.fn();
      render(<TableTab model={baseModel()} onChange={onChange} />);
      fireEvent.click(screen.getByRole('button', { name: 'Expand rate' }));
      const nameInput = screen.getByLabelText(/Name/);
      fireEvent.focus(nameInput);
      fireEvent.change(nameInput, { target: { value: '' } });
      fireEvent.blur(nameInput);
      expect(onChange).not.toHaveBeenCalled();
      expect(nameInput.value).toBe('rate'); // reverted
      expect(screen.getByText(/Name can't be empty/)).toBeTruthy();
    });

    test('committing a name that collides with another existing variable reverts it and shows an inline error', () => {
      const onChange = vi.fn();
      render(<TableTab model={baseModel()} onChange={onChange} />);
      fireEvent.click(screen.getByRole('button', { name: 'Expand rate' }));
      const nameInput = screen.getByLabelText(/Name/);
      fireEvent.focus(nameInput);
      fireEvent.change(nameInput, { target: { value: 'kappa' } }); // collides with the existing constant 'kappa'
      fireEvent.blur(nameInput);
      expect(onChange).not.toHaveBeenCalled();
      expect(nameInput.value).toBe('rate'); // reverted
      expect(screen.getByText(/already used by another variable/)).toBeTruthy();
    });

    test('group headers collapse and expand the card list', () => {
      render(<TableTab model={baseModel()} onChange={() => {}} />);
      const amountHeader = screen.getByRole('button', { name: /Stock group/ });
      expect(screen.getByRole('button', { name: 'Expand reservoir' })).toBeTruthy();
      fireEvent.click(amountHeader);
      expect(screen.queryByRole('button', { name: 'Expand reservoir' })).toBeNull();
      fireEvent.click(amountHeader);
      expect(screen.getByRole('button', { name: 'Expand reservoir' })).toBeTruthy();
    });

    test('Add menu creates a new variable of the chosen kind', () => {
      const onChange = vi.fn();
      render(<TableTab model={baseModel()} onChange={onChange} />);
      fireEvent.click(screen.getByRole('button', { name: 'Add variable' }));
      fireEvent.click(screen.getByRole('button', { name: 'Stock' }));
      expect(onChange).toHaveBeenCalledTimes(1);
      const updated = onChange.mock.calls[0][0];
      expect(updated.stocks.length).toBe(2);
      expect(updated.stocks[1].name).toMatch(/^Stock \d+$/);
      expect(updated.graph?.nodes?.[updated.stocks[1].id]).toBeTruthy();
    });

    test('Add menu item survives mousedown outside-button but inside dropdown', () => {
      const onChange = vi.fn();
      render(<TableTab model={baseModel()} onChange={onChange} />);
      fireEvent.click(screen.getByRole('button', { name: 'Add variable' }));
      const amountBtn = screen.getByRole('button', { name: 'Stock' });
      // Simulate the real touch/mouse sequence: mousedown on the item, then click.
      // The dropdown must stay mounted through the mousedown so the click fires.
      fireEvent.mouseDown(amountBtn);
      expect(screen.getByRole('button', { name: 'Stock' })).toBeTruthy();
      fireEvent.click(amountBtn);
      expect(onChange).toHaveBeenCalledTimes(1);
    });
  });
});

describe('TableTab CSV export', () => {
  beforeEach(() => { downloadText.mockClear(); });

  // Names are checked as each row's own leading Name field (not anywhere in
  // the CSV text) — a flow row's own Dependents/Influences cells can
  // legitimately still *mention* other variables' names (e.g. "outflow"
  // depends on "reservoir"), which would false-negative a plain substring
  // check even though only flow rows were exported.
  function rowNames(csv) {
    return csv.split('\n').slice(1).map(line => line.split(',')[0]);
  }

  test('exports only the currently type-filtered rows', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    fireEvent.change(screen.getByDisplayValue('All types'), { target: { value: 'flows' } });
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Download CSV' }));
    expect(downloadText).toHaveBeenCalledTimes(1);
    const [csv, filename, mimeType] = downloadText.mock.calls[0];
    expect(csv).toMatch(/^Name,Type,/);
    expect(rowNames(csv).sort()).toEqual(['inflow', 'outflow']);
    expect(filename).toMatch(/_definitions\.csv$/);
    expect(mimeType).toBe('text/csv');
  });

  test('exports every row when no filter is applied, and never mutates the model', () => {
    const onChange = vi.fn();
    render(<TableTab model={baseModel()} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Download CSV' }));
    const [csv] = downloadText.mock.calls[0];
    expect(rowNames(csv).sort()).toEqual(['inflow', 'kappa', 'outflow', 'rate', 'reservoir']);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('TableTab CSV copy', () => {
  let writeText;
  beforeEach(() => {
    writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  });

  test('copies the same CSV the download button would produce, and shows a brief confirmation', async () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Copy CSV/ }));
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toMatch(/^Name,Type,/);
    expect(await screen.findByRole('menuitem', { name: /Copied!/ })).toBeTruthy();
  });

  test('shows a failure message when the clipboard API is unavailable', () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Copy CSV/ }));
    expect(screen.getByText(/Clipboard is unavailable/)).toBeTruthy();
  });
});

describe('TableTab CSV import', () => {
  const HEADER = 'Name,Type,Formula / Initial,Inflows,Outflows,Influences (Outputs),Dependents (Inputs),Units,Description,Min,Max';

  function importFile(text) {
    const file = new File([text], 'defs.csv', { type: 'text/csv' });
    const input = document.querySelector('input[type="file"][accept=".csv"]');
    fireEvent.change(input, { target: { files: [file] } });
  }

  test('creates a new variable and reports a summary, calling onChange once', async () => {
    const onChange = vi.fn();
    render(<TableTab model={baseModel()} onChange={onChange} />);
    importFile(`${HEADER}\nSignal,Auxiliary,rate * 2,,,,,,,,`);
    await screen.findByText(/1 created/);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].auxiliaries.some(a => a.name === 'Signal')).toBe(true);
  });

  test('updates an existing variable matched by name, without touching onChange for a no-op field', async () => {
    const onChange = vi.fn();
    render(<TableTab model={baseModel()} onChange={onChange} />);
    importFile(`${HEADER}\nkappa,Constant,42,,,,,,,,`);
    await screen.findByText(/1 updated/);
    expect(onChange.mock.calls[0][0].constants.find(c => c.name === 'kappa').value).toBe(42);
  });

  test('a header row without a Name column shows an error and never calls onChange', async () => {
    const onChange = vi.fn();
    render(<TableTab model={baseModel()} onChange={onChange} />);
    importFile('Foo,Bar\n1,2');
    await screen.findByText(/No "Name" column/);
    expect(onChange).not.toHaveBeenCalled();
  });
});

// Units and Description were always read into every row (and CSV-exported,
// and editable in the mobile cards / Define / Inspector) but the desktop
// table never rendered them — the one surface that loaded the fields and
// showed nothing. Now inline-editable columns, same click-to-edit entry
// convention as the Name cell.
describe('Units and Description columns', () => {
  function modelWithAnnotations() {
    const m = baseModel();
    m.auxiliaries[0].units = 'per week';
    m.auxiliaries[0].description = 'Drain fraction of the reservoir';
    return m;
  }

  test('renders Units and Description column headers', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    expect(screen.getByRole('columnheader', { name: /Units/ })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: /Description/ })).toBeTruthy();
  });

  test('shows a row\'s stored units and description, and — when empty', () => {
    render(<TableTab model={modelWithAnnotations()} onChange={() => {}} />);
    const rateCells = within(rowFor('rate')).getAllByRole('cell');
    expect(rateCells[CELL.units].textContent).toBe('per week');
    expect(rateCells[CELL.description].textContent).toBe('Drain fraction of the reservoir');
    const kappaCells = within(rowFor('kappa')).getAllByRole('cell');
    expect(kappaCells[CELL.units].textContent).toBe('—');
    expect(kappaCells[CELL.description].textContent).toBe('—');
  });

  test('clicking the Description cell, typing, and blurring commits through updateVariableField', () => {
    const onChange = vi.fn();
    render(<TableTab model={baseModel()} onChange={onChange} />);
    fireEvent.click(within(rowFor('rate')).getByLabelText('Description for rate'));
    const textarea = screen.getByLabelText('Description for rate'); // now the editing textarea
    fireEvent.change(textarea, { target: { value: 'How fast the reservoir drains' } });
    fireEvent.blur(textarea);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].auxiliaries.find(a => a.id === 'a1').description).toBe('How fast the reservoir drains');
  });

  test('Enter commits the Units cell; the single-line field needs no blur', () => {
    const onChange = vi.fn();
    render(<TableTab model={baseModel()} onChange={onChange} />);
    fireEvent.click(within(rowFor('kappa')).getByLabelText('Units for kappa'));
    const input = screen.getByLabelText('Units for kappa');
    fireEvent.change(input, { target: { value: 'MW' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].constants.find(c => c.id === 'c1').units).toBe('MW');
  });

  test('Escape reverts the draft without calling onChange', () => {
    const onChange = vi.fn();
    render(<TableTab model={modelWithAnnotations()} onChange={onChange} />);
    fireEvent.click(within(rowFor('rate')).getByLabelText('Units for rate'));
    const input = screen.getByLabelText('Units for rate');
    fireEvent.change(input, { target: { value: 'scrapped edit' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(onChange).not.toHaveBeenCalled();
    expect(within(rowFor('rate')).getAllByRole('cell')[CELL.units].textContent).toBe('per week');
  });

  test('blurring without changing anything never calls onChange (no spurious dirty state)', () => {
    const onChange = vi.fn();
    render(<TableTab model={modelWithAnnotations()} onChange={onChange} />);
    fireEvent.click(within(rowFor('rate')).getByLabelText('Description for rate'));
    fireEvent.blur(screen.getByLabelText('Description for rate'));
    expect(onChange).not.toHaveBeenCalled();
  });

  test('sorting by the Units column doesn\'t throw when some rows have no units', () => {
    render(<TableTab model={modelWithAnnotations()} onChange={() => {}} />);
    fireEvent.click(screen.getByRole('columnheader', { name: /Units/ }));
    expect(rowFor('rate')).toBeTruthy(); // still renders
  });
});

// Per-row jump to the node on the Draw canvas — the same handleFocusVariable
// path the Run error banner and Define's evidence chips use.
describe('Locate on canvas action', () => {
  test('absent when the onLocateVariable prop is not provided', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    expect(screen.queryByLabelText('Locate rate on canvas')).toBeNull();
  });

  test('clicking a row\'s Locate button calls onLocateVariable with that variable\'s id', () => {
    const onLocateVariable = vi.fn();
    render(<TableTab model={baseModel()} onChange={() => {}} onLocateVariable={onLocateVariable} />);
    fireEvent.click(screen.getByLabelText('Locate rate on canvas'));
    expect(onLocateVariable).toHaveBeenCalledWith('a1');
  });

  test('mobile card also offers Locate', () => {
    setMobile(true);
    const onLocateVariable = vi.fn();
    render(<TableTab model={baseModel()} onChange={() => {}} onLocateVariable={onLocateVariable} />);
    fireEvent.click(screen.getByLabelText('Expand kappa'));
    fireEvent.click(screen.getByLabelText('Locate kappa on canvas'));
    expect(onLocateVariable).toHaveBeenCalledWith('c1');
  });
});

describe('Edit in Define action', () => {
  test('absent when the onFocusVariableInDefine prop is not provided', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    expect(screen.queryByLabelText('Edit rate in Define')).toBeNull();
  });

  test('clicking a row\'s button calls onFocusVariableInDefine with that variable\'s id', () => {
    const onFocusVariableInDefine = vi.fn();
    render(<TableTab model={baseModel()} onChange={() => {}} onFocusVariableInDefine={onFocusVariableInDefine} />);
    fireEvent.click(screen.getByLabelText('Edit rate in Define'));
    expect(onFocusVariableInDefine).toHaveBeenCalledTimes(1);
    expect(onFocusVariableInDefine).toHaveBeenCalledWith('a1');
  });

  test('mobile Edit also omits canvas navigation', () => {
    setMobile(true);
    const onFocusVariableInDefine = vi.fn();
    render(<TableTab model={baseModel()} onChange={() => {}} onFocusVariableInDefine={onFocusVariableInDefine} />);
    fireEvent.click(screen.getByLabelText('Expand kappa'));
    fireEvent.click(screen.getByLabelText('Edit kappa in Define'));
    expect(onFocusVariableInDefine).toHaveBeenCalledWith('c1');
  });
});

// The sub-model filter strip Define's variable tabs have, added above the
// name filter on the Edit tab at the user's request. Same shared component
// (SubModelFilterPills) and matching rule, so the two screens read alike.
function subModelModel() {
  return {
    ...baseModel(),
    stocks: [
      { id: 's1', name: 'reservoir', initialEquation: 'kappa', subModelId: 'smA' },
      { id: 's2', name: 'tank', initialEquation: '0', subModelId: 'smB' },
    ],
    auxiliaries: [{ id: 'a1', name: 'rate', equation: '0.1', subModelId: 'smA' }],
    constants: [
      { id: 'c1', name: 'kappa', value: 5, subModelId: null },
      { id: 'c2', name: 'loss', value: 1, subModelId: 'smB' },
    ],
    subModels: [
      { id: 'smA', name: 'Inflow side', color: '#3498DB' },
      { id: 'smB', name: 'Outflow side', color: '#F59E0B' },
    ],
  };
}
function pills() {
  return screen.getByRole('group', { name: 'Filter by sub-model' });
}

describe('sub-model filter (Edit tab)', () => {
  test('omitted on a model with no sub-models', () => {
    render(<TableTab model={baseModel()} onChange={() => {}} />);
    expect(screen.queryByRole('group', { name: 'Filter by sub-model' })).toBeNull();
  });

  test('sits above the name filter, one pill per sub-model plus All and Unassigned', () => {
    render(<TableTab model={subModelModel()} onChange={() => {}} />);
    const nameInput = screen.getByPlaceholderText('Filter by name…');
    // DOCUMENT_POSITION_FOLLOWING: the input comes after the pills.
    expect(pills().compareDocumentPosition(nameInput) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const label of ['All', 'Inflow side', 'Outflow side', 'Unassigned']) {
      expect(within(pills()).getByText(label)).toBeTruthy();
    }
  });

  test('clicking a sub-model pill keeps only that sub-model\'s variables', () => {
    render(<TableTab model={subModelModel()} onChange={() => {}} />);
    fireEvent.click(within(pills()).getByText('Inflow side'));
    expect(rowFor('reservoir')).toBeTruthy();
    expect(rowFor('rate')).toBeTruthy();
    expect(rowFor('tank')).toBeFalsy();
    expect(rowFor('loss')).toBeFalsy();
    expect(rowFor('outflow')).toBeFalsy();
    expect(rowFor('kappa')).toBeFalsy();
    expect(screen.getByText(/^2 of \d+ variables$/)).toBeTruthy();
  });

  test('a second pill adds to the first, and All clears the selection', () => {
    render(<TableTab model={subModelModel()} onChange={() => {}} />);
    fireEvent.click(within(pills()).getByText('Inflow side'));
    fireEvent.click(within(pills()).getByText('Outflow side'));
    expect(rowFor('reservoir')).toBeTruthy();
    expect(rowFor('tank')).toBeTruthy();
    expect(rowFor('outflow')).toBeFalsy();
    fireEvent.click(within(pills()).getByText('All'));
    expect(rowFor('outflow')).toBeTruthy();
  });

  test('Unassigned shows only variables in no sub-model, and is exclusive with a sub-model pill', () => {
    render(<TableTab model={subModelModel()} onChange={() => {}} />);
    fireEvent.click(within(pills()).getByText('Inflow side'));
    fireEvent.click(within(pills()).getByText('Unassigned'));
    // flows and the unassigned constant only
    expect(rowFor('outflow')).toBeTruthy();
    expect(rowFor('inflow')).toBeTruthy();
    expect(rowFor('kappa')).toBeTruthy();
    expect(rowFor('reservoir')).toBeFalsy();
  });

  test('the name filter narrows within the selected sub-model', () => {
    render(<TableTab model={subModelModel()} onChange={() => {}} />);
    fireEvent.click(within(pills()).getByText('Inflow side'));
    fireEvent.change(screen.getByPlaceholderText('Filter by name…'), { target: { value: 'res' } });
    expect(rowFor('reservoir')).toBeTruthy();
    expect(rowFor('rate')).toBeFalsy();
  });
});

// On a phone the pill row becomes a single-line horizontal scroll instead of
// wrapping onto several lines (which ate the space above the list). jsdom has
// no layout, so these pin the CSS contract rather than measured geometry, the
// same convention as VisualDesignerMobileExplorer.test.jsx.
describe('sub-model filter (Edit tab) — mobile', () => {
  test('the strip does not wrap and scrolls horizontally below the breakpoint', () => {
    setMobile(true);
    render(<TableTab model={subModelModel()} onChange={() => {}} />);
    const group = pills();
    expect(group.style.flexWrap).toBe('nowrap');
    expect(group.style.overflowX).toBe('auto');
  });

  test('desktop also keeps the strip on one scrolling row', () => {
    render(<TableTab model={subModelModel()} onChange={() => {}} />);
    const group = pills();
    expect(group.style.flexWrap).toBe('nowrap');
    expect(group.style.overflowX).toBe('auto');
  });

  test('the long help paragraph is hidden on mobile and shown on desktop', () => {
    setMobile(true);
    const { unmount } = render(<TableTab model={subModelModel()} onChange={() => {}} />);
    expect(screen.queryByText(/grouped by type/)).toBeNull();
    unmount();
    setMobile(false);
    render(<TableTab model={subModelModel()} onChange={() => {}} />);
    expect(screen.getByText(/grouped by type/)).toBeTruthy();
  });

  test('a selected pill stays present (and pressed) on mobile, and filters the mobile cards', () => {
    setMobile(true);
    render(<TableTab model={subModelModel()} onChange={() => {}} />);
    fireEvent.click(within(pills()).getByText('Inflow side'));
    expect(within(pills()).getByText('Inflow side').getAttribute('aria-pressed')).toBe('true');
    // Mobile renders cards, not a table — assert on the card's name text.
    expect(screen.getByText('reservoir')).toBeTruthy();
    expect(screen.queryByText('tank')).toBeNull();
  });
});
