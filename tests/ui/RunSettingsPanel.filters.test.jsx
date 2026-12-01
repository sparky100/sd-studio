import { describe, test, expect, vi, afterEach, beforeEach } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import RunSettingsPanel from '../../src/ui/execute/RunSettingsPanel.jsx';
import { matchesVariableFilter, normaliseSearch } from '../../src/ui/execute/variableFilter.js';

afterEach(cleanup);

// Both lists start collapsed; these tests are about what is inside them.
beforeEach(() => {
  localStorage.setItem('sd.runSettings.open', JSON.stringify({ run: true, outputs: true, sections: true, sliders: true }));
});

const model = {
  subModels: [{ id: 'sm_a', name: 'Bills' }, { id: 'sm_b', name: 'Emissions' }],
  stocks: [{ id: 's1', name: 'cumulative_emissions', units: 'tCO2', subModelId: 'sm_b' }],
  flows: [],
  auxiliaries: [
    { id: 'a1', name: 'unit_rate', units: 'p/kWh', subModelId: 'sm_a' },
    { id: 'a2', name: 'dual_fuel_bill', units: '£', subModelId: 'sm_a' },
    { id: 'a3', name: 'emissions_intensity', units: 'g/kWh', subModelId: 'sm_b' },
  ],
  constants: [
    { id: 'c1', name: 'vat_rate', value: 0.05, subModelId: 'sm_a' },
    { id: 'c2', name: 'firm_priority', value: 0.15, subModelId: 'sm_b' },
    { id: 'c3', name: 'cap_period', value: 0.25, subModelId: 'sm_a' },
  ],
  experimentDefaults: { outputVariables: ['a1', 's1'], hiddenSliderParams: ['c2'] },
};

function Wrapped({ initial = model, onChange = () => {} }) {
  const [current, setCurrent] = useState(initial);
  return <RunSettingsPanel model={current} onChange={m => { setCurrent(m); onChange(m); }} />;
}

const outputSearch = () => screen.getByLabelText('Filter outputs by name');
const outputState = () => screen.getByLabelText('Filter outputs by whether they are shown');
const parameterSearch = () => screen.getByLabelText('Filter parameters by name');
const parameterState = () => screen.getByLabelText('Filter parameters by whether they are shown');

describe('variable filter rules', () => {
  test('a name matches regardless of case, underscores, hyphens and spaces', () => {
    expect(normaliseSearch('Unit_Rate')).toBe('unit rate');
    const item = { name: 'unit_rate' };
    expect(matchesVariableFilter(item, { query: 'unit rate' })).toBe(true);
    expect(matchesVariableFilter(item, { query: 'UNIT_RATE' })).toBe(true);
    expect(matchesVariableFilter(item, { query: 'unit-rate' })).toBe(true);
    expect(matchesVariableFilter(item, { query: 'vat' })).toBe(false);
  });

  test('the state filter and the search combine, and an unknown state does not hide everything', () => {
    const item = { name: 'vat_rate' };
    expect(matchesVariableFilter(item, { status: 'shown' }, true)).toBe(true);
    expect(matchesVariableFilter(item, { status: 'shown' }, false)).toBe(false);
    expect(matchesVariableFilter(item, { status: 'hidden' }, false)).toBe(true);
    expect(matchesVariableFilter(item, { status: 'hidden' }, true)).toBe(false);
    expect(matchesVariableFilter(item, { query: 'vat', status: 'hidden' }, true)).toBe(false);
    expect(matchesVariableFilter(item, { query: 'vat', status: 'nonsense' }, true)).toBe(true);
  });
});

describe('Run settings — filtering the Outputs list', () => {
  test('a name filter narrows the list across sub-models and counts what is left', () => {
    render(<RunSettingsPanel model={model} onChange={() => {}} />);
    fireEvent.change(outputSearch(), { target: { value: 'emissions' } });
    expect(screen.getByText('2 of 4')).toBeTruthy();
    expect(screen.getByLabelText(/cumulative_emissions/)).toBeTruthy();
    expect(screen.getByLabelText(/emissions_intensity/)).toBeTruthy();
    expect(screen.queryByLabelText(/unit_rate/)).toBeNull();
    // A sub-model with no match loses its heading; the other keeps its own.
    // Scoped to the Outputs panel: the parameter list has headings too.
    const outputs = within(document.getElementById('run-settings-outputs'));
    expect(outputs.queryByText('Bills')).toBeNull();
    expect(outputs.getByText('Emissions')).toBeTruthy();
  });

  test('a search ignores underscores and spaces, so "unit rate" finds unit_rate', () => {
    render(<RunSettingsPanel model={model} onChange={() => {}} />);
    fireEvent.change(outputSearch(), { target: { value: 'unit rate' } });
    expect(screen.getByText('1 of 4')).toBeTruthy();
    expect(screen.getByLabelText(/unit_rate/)).toBeTruthy();
  });

  test('the state filter shows only ticked, or only unticked, outputs', () => {
    render(<RunSettingsPanel model={model} onChange={() => {}} />);
    fireEvent.change(outputState(), { target: { value: 'shown' } });
    expect(screen.getByText('2 of 4')).toBeTruthy();
    expect(screen.getByLabelText(/unit_rate/)).toBeTruthy();
    expect(screen.queryByLabelText(/emissions_intensity/)).toBeNull();

    fireEvent.change(outputState(), { target: { value: 'hidden' } });
    expect(screen.getByText('2 of 4')).toBeTruthy();
    expect(screen.queryByLabelText(/unit_rate/)).toBeNull();
    expect(screen.getByLabelText(/emissions_intensity/)).toBeTruthy();
  });

  test('ticking a filtered output still writes it, and leaves the rest alone', () => {
    const onChange = vi.fn();
    render(<Wrapped onChange={onChange} />);
    fireEvent.change(outputSearch(), { target: { value: 'dual' } });
    fireEvent.click(screen.getByLabelText(/dual_fuel_bill/));
    const written = onChange.mock.calls.at(-1)[0];
    expect(written.experimentDefaults.outputVariables).toEqual(['a1', 's1', 'a2']);
    expect(written.outputGroups).toBeUndefined();
  });

  test('a group\'s All acts only on the outputs the filter is showing', () => {
    const onChange = vi.fn();
    render(<Wrapped onChange={onChange} />);
    fireEvent.change(outputSearch(), { target: { value: 'bill' } });
    fireEvent.click(screen.getByLabelText('Select all outputs in Bills'));
    const written = onChange.mock.calls.at(-1)[0];
    // unit_rate does not match "bill", so it is not re-ticked by this action.
    expect(written.experimentDefaults.outputVariables.sort()).toEqual(['a1', 'a2', 's1']);
  });

  test('Clear resets both filters, and a search with no matches says so', () => {
    render(<RunSettingsPanel model={model} onChange={() => {}} />);
    fireEvent.change(outputSearch(), { target: { value: 'zzz' } });
    fireEvent.change(outputState(), { target: { value: 'shown' } });
    expect(screen.getByText('No outputs match the filter. Clear it to see them all.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByText('4 of 4')).toBeTruthy();
    expect(screen.getByLabelText(/unit_rate/)).toBeTruthy();
    expect(screen.getByLabelText(/cumulative_emissions/)).toBeTruthy();
  });
});

describe('Run settings — filtering the Slider parameters list', () => {
  test('a name filter and the state filter narrow the parameters, with a count', () => {
    render(<RunSettingsPanel model={model} onChange={() => {}} />);
    fireEvent.change(parameterSearch(), { target: { value: 'vat' } });
    expect(screen.getByText('1 of 3')).toBeTruthy();
    expect(screen.getByLabelText(/vat_rate/)).toBeTruthy();
    expect(screen.queryByLabelText(/cap_period/)).toBeNull();

    fireEvent.change(parameterSearch(), { target: { value: '' } });
    fireEvent.change(parameterState(), { target: { value: 'hidden' } });
    expect(screen.getByText('1 of 3')).toBeTruthy();
    expect(screen.getByLabelText(/firm_priority/)).toBeTruthy();
    expect(screen.queryByLabelText(/vat_rate/)).toBeNull();
  });

  test('a hidden parameter is shown again from the filtered list', () => {
    const onChange = vi.fn();
    render(<Wrapped onChange={onChange} />);
    fireEvent.change(parameterState(), { target: { value: 'hidden' } });
    const row = screen.getByLabelText(/firm_priority/);
    expect(row.checked).toBe(false);
    fireEvent.click(row);
    expect(onChange.mock.calls.at(-1)[0].experimentDefaults.hiddenSliderParams).toEqual([]);
  });

  test('no parameter matches says so and Clear restores the list', () => {
    render(<RunSettingsPanel model={model} onChange={() => {}} />);
    fireEvent.change(parameterSearch(), { target: { value: 'zzz' } });
    expect(screen.getByText('No parameters match the filter. Clear it to see them all.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByText('3 of 3')).toBeTruthy();
  });
});
