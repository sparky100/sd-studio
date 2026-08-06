import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import SubscriptSelector, { subscriptFieldPatch } from '../../src/ui/editors/SubscriptSelector.jsx';

afterEach(cleanup);

describe('subscriptFieldPatch', () => {
  test('zero dimensions clears both fields', () => {
    expect(subscriptFieldPatch([])).toEqual({ subscript: null, subscripts: [] });
  });

  test('one dimension dual-writes the legacy singular field alongside the array', () => {
    expect(subscriptFieldPatch(['region'])).toEqual({ subscript: 'region', subscripts: ['region'] });
  });

  test('2+ dimensions only ever sets the plural field — no singular field could represent it', () => {
    expect(subscriptFieldPatch(['region', 'product'])).toEqual({ subscript: null, subscripts: ['region', 'product'] });
  });
});

const model = {
  subscriptRanges: [
    { id: 'region', name: 'Region', elements: ['East', 'West'] },
    { id: 'product', name: 'Product', elements: ['Widget', 'Gadget'] },
  ],
};

describe('SubscriptSelector', () => {
  test('renders nothing when the model has no subscript ranges at all', () => {
    const { container } = render(<SubscriptSelector model={{}} subscripts={[]} onChange={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });

  test('shows a scalar placeholder and an "add" dropdown when nothing is selected', () => {
    render(<SubscriptSelector model={model} subscripts={[]} onChange={vi.fn()} />);
    expect(screen.getByText('(none — scalar)')).toBeTruthy();
    expect(screen.getByText('Region (2 elements)')).toBeTruthy();
    expect(screen.getByText('Product (2 elements)')).toBeTruthy();
  });

  test('picking a range from the dropdown calls onChange with it added', () => {
    const onChange = vi.fn();
    render(<SubscriptSelector model={model} subscripts={[]} onChange={onChange} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'region' } });
    expect(onChange).toHaveBeenCalledWith(['region']);
  });

  test('a selected dimension is shown as a numbered row, in order', () => {
    render(<SubscriptSelector model={model} subscripts={['region', 'product']} onChange={vi.fn()} />);
    expect(screen.getByText('Region (2 elements)')).toBeTruthy();
    expect(screen.getByText('Product (2 elements)')).toBeTruthy();
    expect(screen.getByText('1.')).toBeTruthy();
    expect(screen.getByText('2.')).toBeTruthy();
  });

  test('the dropdown only offers ranges not already selected', () => {
    render(<SubscriptSelector model={model} subscripts={['region']} onChange={vi.fn()} />);
    const options = screen.getAllByRole('option').map(o => o.textContent);
    expect(options).not.toContain('Region (2 elements)');
    expect(options).toContain('Product (2 elements)');
  });

  test('removing the only selected dimension calls onChange with an empty array', () => {
    const onChange = vi.fn();
    render(<SubscriptSelector model={model} subscripts={['region']} onChange={onChange} />);
    fireEvent.click(screen.getByTitle('Remove dimension'));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  test('moving the second dimension earlier swaps the order', () => {
    const onChange = vi.fn();
    render(<SubscriptSelector model={model} subscripts={['region', 'product']} onChange={onChange} />);
    fireEvent.click(screen.getByTitle('Move earlier'));
    expect(onChange).toHaveBeenCalledWith(['product', 'region']);
  });

  test('moving the first of three dimensions later swaps it with the second', () => {
    const threeDModel = { subscriptRanges: [...model.subscriptRanges, { id: 'quarter', name: 'Quarter', elements: ['Q1', 'Q2'] }] };
    const onChange = vi.fn();
    render(<SubscriptSelector model={threeDModel} subscripts={['region', 'product', 'quarter']} onChange={onChange} />);
    fireEvent.click(screen.getAllByTitle('Move later')[0]);
    expect(onChange).toHaveBeenCalledWith(['product', 'region', 'quarter']);
  });
});
