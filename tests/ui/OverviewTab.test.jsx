import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import OverviewTab from '../../src/ui/overview/OverviewTab.jsx';

afterEach(() => { cleanup(); });

const baseModel = {
  id: 'm1',
  name: 'Test model',
  description: 'A test description',
  notes: '# Notes\n- point one',
};

describe('OverviewTab', () => {
  test('renders name, description and notes', () => {
    render(<OverviewTab model={baseModel} onChange={vi.fn()} />);
    expect(screen.getByLabelText('Name').value).toBe('Test model');
    expect(screen.queryByText('Label')).toBeNull();
    expect(screen.getByDisplayValue('A test description')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Edit/i })).toBeTruthy();
    expect(screen.getByText('point one')).toBeTruthy();
  });

  test('editing name calls onChange', () => {
    const onChange = vi.fn();
    render(<OverviewTab model={baseModel} onChange={onChange} />);
    fireEvent.change(screen.getByPlaceholderText('Model name'), { target: { value: 'New name' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ name: 'New name' }));
  });

  test('editing description calls onChange', () => {
    const onChange = vi.fn();
    render(<OverviewTab model={baseModel} onChange={onChange} />);
    fireEvent.change(screen.getByPlaceholderText(/Describe what this model/), { target: { value: 'New description' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ description: 'New description' }));
  });

  test('editing notes calls onChange', () => {
    const onChange = vi.fn();
    render(<OverviewTab model={baseModel} onChange={onChange} />);
    fireEvent.click(screen.getByText('Edit'));
    fireEvent.change(screen.getByPlaceholderText(/Internal notes/), { target: { value: 'Updated notes' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ notes: 'Updated notes' }));
  });

  test('is read-only when model is locked', () => {
    render(<OverviewTab model={{ ...baseModel, is_locked: true }} onChange={vi.fn()} />);
    expect(screen.queryByDisplayValue('Test model')).toBeNull();
    expect(screen.getByText('Test model')).toBeTruthy();
  });
});
