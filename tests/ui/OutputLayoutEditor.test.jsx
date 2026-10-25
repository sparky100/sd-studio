import { describe, test, expect, vi, afterEach } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import OutputLayoutEditor from '../../src/ui/execute/OutputLayoutEditor.jsx';

afterEach(cleanup);

function baseModel(experimentDefaults = {}) {
  return { stocks: [], flows: [], auxiliaries: [], constants: [], experimentDefaults };
}

// The report layout editor. Sections arrange the ticked outputs; an edit that
// places a variable in a section also ticks it.
describe('OutputLayoutEditor', () => {
  const model = {
    ...baseModel({ outputVariables: ['a1', 's1'] }),
    subModels: [{ id: 'sm_a', name: 'Bills' }, { id: 'sm_b', name: 'Emissions' }],
    stocks: [{ id: 's1', name: 'cumulative_emissions', units: 'tCO2', subModelId: 'sm_b' }],
    auxiliaries: [
      { id: 'a1', name: 'unit_rate', units: 'p/kWh', subModelId: 'sm_a' },
      { id: 'a2', name: 'dual_fuel_bill', units: '£', subModelId: 'sm_a' },
    ],
  };
  function Editor({ initial = model, onChange = () => {} }) {
    const [current, setCurrent] = useState(initial);
    return <OutputLayoutEditor model={current} onChange={m => { setCurrent(m); onChange(m); }} />;
  }

  test('a model not yet arranged says headings follow the sub-models, and "Arrange by hand" copies them into sections', () => {
    const onChange = vi.fn();
    render(<Editor onChange={onChange} />);
    expect(screen.getByText(/financial table, CSV and report group outputs by sub-model/)).toBeTruthy();
    fireEvent.click(screen.getByText('Arrange by hand'));
    const written = onChange.mock.calls.at(-1)[0];
    expect(written.outputGroups.map(g => g.name)).toEqual(['Bills', 'Emissions']);
    expect(written.experimentDefaults.outputVariables).toEqual(['a1', 's1']);
  });

  test('an arranged model: renaming a section writes the name and leaves the ticks alone', () => {
    const onChange = vi.fn();
    const arranged = { ...model, outputGroups: [{ id: 'g1', name: 'Cash', variableIds: ['a1', 's1'] }] };
    render(<Editor initial={arranged} onChange={onChange} />);
    const input = screen.getByLabelText('Rename section Cash');
    fireEvent.change(input, { target: { value: 'P&L' } });
    fireEvent.blur(input);
    const written = onChange.mock.calls.at(-1)[0];
    expect(written.outputGroups).toEqual([{ id: 'g1', name: 'P&L', variableIds: ['a1', 's1'] }]);
    expect(written.experimentDefaults.outputVariables).toEqual(['a1', 's1']);
  });

  test('adding a section keeps every output where it was', () => {
    const onChange = vi.fn();
    const arranged = { ...model, outputGroups: [{ id: 'g1', name: 'Cash', variableIds: ['a1', 's1'] }] };
    render(<Editor initial={arranged} onChange={onChange} />);
    fireEvent.click(screen.getByText('+ Add section'));
    const written = onChange.mock.calls.at(-1)[0];
    expect(written.outputGroups.map(g => g.name)).toEqual(['Cash', 'New section']);
    expect(written.experimentDefaults.outputVariables).toEqual(['a1', 's1']);
  });

  test('putting an unticked variable into a section ticks it', () => {
    const onChange = vi.fn();
    const arranged = { ...model, outputGroups: [{ id: 'g1', name: 'Cash', variableIds: ['a1', 's1'] }] };
    render(<Editor initial={arranged} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Add a variable to Cash'), { target: { value: 'a2' } });
    const written = onChange.mock.calls.at(-1)[0];
    expect(written.outputGroups[0].variableIds).toEqual(['a1', 's1', 'a2']);
    expect(written.experimentDefaults.outputVariables).toEqual(['a1', 's1', 'a2']);
  });

  test('removing a variable from a section leaves it ticked, and marks it as not in a section', () => {
    const onChange = vi.fn();
    const arranged = { ...model, outputGroups: [{ id: 'g1', name: 'Cash', variableIds: ['a1', 's1'] }] };
    render(<Editor initial={arranged} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Remove unit_rate from Cash'));
    const written = onChange.mock.calls.at(-1)[0];
    expect(written.outputGroups[0].variableIds).toEqual(['s1']);
    expect(written.experimentDefaults.outputVariables).toEqual(['a1', 's1']);
  });

  test('"Reset to sub-models" clears the arrangement and keeps the ticks', () => {
    const onChange = vi.fn();
    const arranged = { ...model, outputGroups: [{ id: 'g1', name: 'Cash', variableIds: ['a1', 's1'] }] };
    render(<Editor initial={arranged} onChange={onChange} />);
    fireEvent.click(screen.getByText('Reset to sub-models'));
    const written = onChange.mock.calls.at(-1)[0];
    expect(written.outputGroups).toEqual([]);
    expect(written.experimentDefaults.outputVariables).toEqual(['a1', 's1']);
  });

  test('the add picker groups by sub-model, so a large model stays navigable', () => {
    const arranged = { ...model, outputGroups: [{ id: 'g1', name: 'Cash', variableIds: ['a1'] }] };
    render(<Editor initial={arranged} />);
    const picker = screen.getByLabelText('Add a variable to Cash');
    const labels = [...picker.querySelectorAll('optgroup')].map(g => g.getAttribute('label'));
    expect(labels).toContain('Bills');
  });
});
