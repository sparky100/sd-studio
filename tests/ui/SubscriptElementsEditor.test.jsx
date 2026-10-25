import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import SubscriptElementsEditor from '../../src/ui/editors/SubscriptElementsEditor.jsx';
import FormsEditor from '../../src/ui/editors/FormsEditor.jsx';

afterEach(() => cleanup());

const model = () => ({
  subscriptRanges: [{ id: 'r', name: 'Region', elements: ['East', 'West'] }, { id: 'q', name: 'Size', elements: ['Small', 'Large'] }],
  stocks: [], flows: [],
  auxiliaries: [{ id: 'e', name: 'West rate', equation: 'rate[West]' }],
  constants: [{ id: 'rate', name: 'rate', subscripts: ['r'], value: { East: 0.1, West: 0.2 } }],
  tableFunctions: [],
});

function renderEditor(m = model(), extra = {}) {
  const onChange = vi.fn();
  render(<SubscriptElementsEditor range={m.subscriptRanges[0]} model={m} onChange={onChange} inStyle={{}} {...extra} />);
  return onChange;
}

describe('SubscriptElementsEditor', () => {
  test('renaming an element carries its value and references with it', async () => {
    const onRenamed = vi.fn().mockResolvedValue({ failed: [] });
    const onChange = renderEditor(model(), { onElementRenamed: onRenamed });
    const field = screen.getByLabelText('Element West');
    fireEvent.change(field, { target: { value: 'North' } });
    fireEvent.blur(field);
    const next = onChange.mock.calls[0][0];
    expect(next.subscriptRanges[0].elements).toEqual(['East', 'North']);
    expect(next.constants[0].value).toEqual({ East: 0.1, North: 0.2 });
    expect(next.auxiliaries[0].equation).toBe('rate[North]');
    expect(onRenamed).toHaveBeenCalledWith('r', 'West', 'North');
    expect(screen.getByRole('status').textContent).toMatch(/Renamed West to North, with 1 value, 1 reference/);
  });

  test('a duplicate name is refused, and nothing changes', () => {
    const onChange = renderEditor();
    const field = screen.getByLabelText('Element West');
    fireEvent.change(field, { target: { value: 'East' } });
    fireEvent.blur(field);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/already an element/);
  });

  test('scenarios that could not be updated are reported', async () => {
    renderEditor(model(), { onElementRenamed: vi.fn().mockResolvedValue({ failed: ['saved scenario "High"'] }) });
    const field = screen.getByLabelText('Element West');
    fireEvent.change(field, { target: { value: 'North' } });
    fireEvent.blur(field);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/saved scenario "High" could not be updated/));
  });

  test('removing an element that is used says so first', () => {
    const onChange = renderEditor();
    fireEvent.click(screen.getByLabelText('Remove element West'));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog').textContent).toMatch(/1 value for it will be removed.*equations of West rate/s);
    fireEvent.click(screen.getByText('Remove anyway'));
    expect(onChange.mock.calls[0][0].subscriptRanges[0].elements).toEqual(['East']);
  });

  test('an unused element is removed straight away', () => {
    const m = model();
    m.constants = [];
    m.auxiliaries = [];
    const onChange = renderEditor(m);
    fireEvent.click(screen.getByLabelText('Remove element West'));
    expect(onChange.mock.calls[0][0].subscriptRanges[0].elements).toEqual(['East']);
  });

  test('adding elements asks how to seed their values before committing', () => {
    const onChange = renderEditor();
    fireEvent.change(screen.getByLabelText('Add elements'), { target: { value: 'North, South' } });
    fireEvent.click(screen.getByText('Add'));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog').textContent).toMatch(/Add North, South\?/);
    expect(screen.getByRole('alertdialog').textContent).toMatch(/2 values for rate/);
    fireEvent.click(screen.getByText('Copy from East'));
    const next = onChange.mock.calls[0][0];
    expect(next.subscriptRanges[0].elements).toEqual(['East', 'West', 'North', 'South']);
    expect(next.constants[0].value).toEqual({ East: 0.1, West: 0.2, North: 0.1, South: 0.1 });
    expect(screen.getByRole('status').textContent).toMatch(/copied from East/);
  });

  test('starting the new values at 0 is a deliberate choice', () => {
    const onChange = renderEditor();
    fireEvent.change(screen.getByLabelText('Add elements'), { target: { value: 'North' } });
    fireEvent.click(screen.getByText('Add'));
    fireEvent.click(screen.getByText('Start at 0'));
    const next = onChange.mock.calls[0][0];
    expect(next.constants[0].value.North).toBe(0);
    expect(screen.getByRole('status').textContent).toMatch(/started at 0/);
  });

  test('with no subscripted constants there is nothing to ask', () => {
    const m = model();
    m.constants = [];
    m.auxiliaries = [];
    const onChange = renderEditor(m);
    fireEvent.change(screen.getByLabelText('Add elements'), { target: { value: 'North' } });
    fireEvent.click(screen.getByText('Add'));
    expect(onChange.mock.calls[0][0].subscriptRanges[0].elements).toEqual(['East', 'West', 'North']);
  });
});

// The old comma-separated box was one shared text field for every range
// card, filled from the FIRST range: the second range showed — and on blur
// saved — the first range's elements.
describe('Define → Subscripts', () => {
  test('each range shows its own elements', () => {
    render(<FormsEditor model={model()} onChange={() => {}} focusTab="subscripts" onClearFocusTab={() => {}} />);
    // Open the second range's card (the ▸ toggle of the second card).
    fireEvent.click(screen.getAllByText('▸')[1]);
    expect(screen.getByLabelText('Element Small')).toBeTruthy();
    expect(screen.getByLabelText('Element Large')).toBeTruthy();
  });
});
