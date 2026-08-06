import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import ExceptClauseEditor from '../../src/ui/editors/ExceptClauseEditor.jsx';

afterEach(cleanup);

const model = {
  subscriptRanges: [{ id: 'region', name: 'Region', elements: ['East', 'West'] }],
  stocks: [], flows: [], auxiliaries: [], constants: [],
};

const twoDimModel = {
  subscriptRanges: [
    { id: 'region', name: 'Region', elements: ['East', 'West'] },
    { id: 'product', name: 'Product', elements: ['Widget'] },
  ],
  stocks: [], flows: [], auxiliaries: [], constants: [],
};

describe('ExceptClauseEditor', () => {
  test('renders nothing for a non-subscripted variable', () => {
    const item = { id: 's1', name: 'Stock', initialEquation: '10' };
    const { container } = render(<ExceptClauseEditor model={model} item={item} kind="stock-initial" onChange={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });

  test('shows a 0/N customized count when no overrides exist yet', () => {
    const item = { id: 's1', name: 'Stock', initialEquation: '10', subscript: 'region' };
    render(<ExceptClauseEditor model={model} item={item} kind="stock-initial" onChange={vi.fn()} />);
    expect(screen.getByText(/0\/2 customized/)).toBeTruthy();
  });

  test('offers every element as an "add override" option when none are overridden', () => {
    const item = { id: 's1', name: 'Stock', initialEquation: '10', subscript: 'region' };
    render(<ExceptClauseEditor model={model} item={item} kind="stock-initial" onChange={vi.fn()} />);
    const options = screen.getAllByRole('option').map(o => o.textContent);
    expect(options).toContain('East');
    expect(options).toContain('West');
  });

  test('picking an element from the dropdown adds it as an override, copied from the default equation', () => {
    const onChange = vi.fn();
    const item = { id: 's1', name: 'Stock', initialEquation: '10', subscript: 'region' };
    render(<ExceptClauseEditor model={model} item={item} kind="stock-initial" onChange={onChange} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'East' } });
    expect(onChange).toHaveBeenCalledWith({ exceptEquations: { East: '10' } });
  });

  test('an already-overridden element is rendered with an equation editor and a remove button, not offered again in the dropdown', () => {
    const item = { id: 's1', name: 'Stock', initialEquation: '10', subscript: 'region', exceptEquations: { East: '999' } };
    render(<ExceptClauseEditor model={model} item={item} kind="stock-initial" onChange={vi.fn()} />);
    expect(screen.getByText(/1\/2 customized/)).toBeTruthy();
    expect(screen.getByText('Remove override')).toBeTruthy();
    const options = screen.getAllByRole('option').map(o => o.textContent);
    expect(options).not.toContain('East');
    expect(options).toContain('West');
  });

  test('removing an override calls onChange with that key stripped', () => {
    const onChange = vi.fn();
    const item = { id: 's1', name: 'Stock', initialEquation: '10', subscript: 'region', exceptEquations: { East: '999', West: '5' } };
    render(<ExceptClauseEditor model={model} item={item} kind="stock-initial" onChange={onChange} />);
    fireEvent.click(screen.getAllByText('Remove override')[0]);
    expect(onChange).toHaveBeenCalledWith({ exceptEquations: { West: '5' } });
  });

  test('a 2-dimensional variable lists composite elements, comma-separated', () => {
    const item = { id: 's1', name: 'Stock', initialEquation: '10', subscripts: ['region', 'product'] };
    render(<ExceptClauseEditor model={twoDimModel} item={item} kind="stock-initial" onChange={vi.fn()} />);
    expect(screen.getByText(/0\/2 customized/)).toBeTruthy();
    const options = screen.getAllByRole('option').map(o => o.textContent);
    expect(options).toContain('East, Widget');
    expect(options).toContain('West, Widget');
  });

  test('adding a 2-dimensional override uses the composite ("|"-joined) key', () => {
    const onChange = vi.fn();
    const item = { id: 's1', name: 'Stock', initialEquation: '10', subscripts: ['region', 'product'] };
    render(<ExceptClauseEditor model={twoDimModel} item={item} kind="stock-initial" onChange={onChange} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'East|Widget' } });
    expect(onChange).toHaveBeenCalledWith({ exceptEquations: { 'East|Widget': '10' } });
  });

  test('the "add override" dropdown is absent once every element is customized', () => {
    const item = { id: 's1', name: 'Stock', initialEquation: '10', subscript: 'region', exceptEquations: { East: '1', West: '2' } };
    render(<ExceptClauseEditor model={model} item={item} kind="stock-initial" onChange={vi.fn()} />);
    expect(screen.queryByRole('combobox')).toBeNull();
  });
});
