import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import TableFunctionsTab from '../../src/ui/editors/TableFunctionsTab.jsx';

afterEach(cleanup);

function baseModel() {
  return {
    stocks: [{ id: 's1', name: 'reservoir' }],
    flows: [], auxiliaries: [], constants: [],
    tableFunctions: [{ id: 'tf1', name: 'lookup', inputVariableId: 's1', xyData: [{ x: 0, y: 0 }, { x: 1, y: 1 }], interpolation: 'linear' }],
    subModels: [{ id: 'sm1', name: 'Production', color: '#3498DB', headlineVariableId: null }],
  };
}

describe('TableFunctionsTab sub-model field', () => {
  function selectLookup() {
    fireEvent.click(screen.getByText('lookup')); // SplitPanel starts unselected — pick the row first
  }

  test('a Sub-model selector appears once sub-models exist', () => {
    render(<TableFunctionsTab model={baseModel()} onChange={() => {}} />);
    selectLookup();
    expect(screen.getByText('Sub-model (optional)')).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Production' })).toBeTruthy();
  });

  test('picking a sub-model writes subModelId onto the table function', () => {
    const onChange = vi.fn();
    render(<TableFunctionsTab model={baseModel()} onChange={onChange} />);
    selectLookup();
    const select = screen.getByText('Sub-model (optional)').nextElementSibling; // SectorSelector: label + select are siblings
    fireEvent.change(select, { target: { value: 'sm1' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    const patch = onChange.mock.calls[0][0];
    expect(patch.tableFunctions[0]).toMatchObject({ id: 'tf1', subModelId: 'sm1' });
  });

  test('no sub-models → the selector is absent, not an empty dropdown', () => {
    const model = baseModel();
    model.subModels = [];
    render(<TableFunctionsTab model={model} onChange={() => {}} />);
    selectLookup();
    expect(screen.queryByText('Sub-model (optional)')).toBeNull();
  });
});

describe('TableFunctionsTab description field', () => {
  function selectLookup() {
    fireEvent.click(screen.getByText('lookup'));
  }

  test('renders the current description in a textarea', () => {
    const model = baseModel();
    model.tableFunctions[0].description = 'A seasonal profile';
    render(<TableFunctionsTab model={model} onChange={() => {}} />);
    selectLookup();
    expect(screen.getByLabelText('Description').value).toBe('A seasonal profile');
  });

  test('a table function without a description still shows an editable empty textarea', () => {
    render(<TableFunctionsTab model={baseModel()} onChange={() => {}} />);
    selectLookup();
    expect(screen.getByLabelText('Description').value).toBe('');
  });

  test('typing in the description writes it onto the table function', () => {
    const onChange = vi.fn();
    render(<TableFunctionsTab model={baseModel()} onChange={onChange} />);
    selectLookup();
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Drives the heat balance' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].tableFunctions[0]).toMatchObject({ id: 'tf1', description: 'Drives the heat balance' });
  });
});
