import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import RunSettingsPanel from '../../src/ui/execute/RunSettingsPanel.jsx';

afterEach(cleanup);

function baseModel(experimentDefaults = {}) {
  return {
    stocks: [], flows: [], auxiliaries: [], constants: [],
    experimentDefaults,
  };
}

// Regression: experimentDefaults.startDate only takes effect (calendar
// dates on charts/tables/CSV) when timeUnit is ALSO a real calendar unit
// (see engine/calendarTime.js's isCalendarModeEnabled) -- Time unit and
// Start date used to be two fully independent fields with zero
// cross-referencing, so a user who set a start date while Time unit stayed
// "Unitless" (its default) got no error, no warning, and nothing showed up
// anywhere. Reported: "if I set a start date it doesn't appear in any
// output — what's the point".
describe('RunSettingsPanel — Start date / Time unit coupling', () => {
  test('setting a start date while Time unit is unset also patches timeUnit to "days"', () => {
    const onChange = vi.fn();
    const model = baseModel();
    render(<RunSettingsPanel model={model} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/Start date/), { target: { value: '2024-01-01' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    const patched = onChange.mock.calls[0][0].experimentDefaults;
    expect(patched.startDate).toBe('2024-01-01');
    expect(patched.timeUnit).toBe('days');
  });

  test('setting a start date while Time unit is already a real calendar unit leaves it untouched', () => {
    const onChange = vi.fn();
    const model = baseModel({ timeUnit: 'months' });
    render(<RunSettingsPanel model={model} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/Start date/), { target: { value: '2024-01-01' } });
    const patched = onChange.mock.calls[0][0].experimentDefaults;
    expect(patched.startDate).toBe('2024-01-01');
    expect(patched.timeUnit).toBe('months');
  });

  test('clearing the start date does not touch timeUnit', () => {
    const onChange = vi.fn();
    const model = baseModel({ startDate: '2024-01-01', timeUnit: 'days' });
    render(<RunSettingsPanel model={model} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/Start date/), { target: { value: '' } });
    const patched = onChange.mock.calls[0][0].experimentDefaults;
    expect(patched.startDate).toBeNull();
    expect(patched.timeUnit).toBe('days');
  });

  test('a warning banner shows when startDate is set but Time unit is still Unitless', () => {
    render(<RunSettingsPanel model={baseModel({ startDate: '2024-01-01' })} onChange={() => {}} />);
    expect(screen.getByText(/Calendar dates won't appear in charts, tables, or CSV/)).toBeTruthy();
  });

  test('no warning banner when startDate is unset', () => {
    render(<RunSettingsPanel model={baseModel()} onChange={() => {}} />);
    expect(screen.queryByText(/Calendar dates won't appear/)).toBeNull();
  });

  test('no warning banner when Time unit is already a real calendar unit', () => {
    render(<RunSettingsPanel model={baseModel({ startDate: '2024-01-01', timeUnit: 'weeks' })} onChange={() => {}} />);
    expect(screen.queryByText(/Calendar dates won't appear/)).toBeNull();
  });

  test('the warning disappears once Time unit is changed away from Unitless', () => {
    const { rerender } = render(<RunSettingsPanel model={baseModel({ startDate: '2024-01-01' })} onChange={() => {}} />);
    expect(screen.getByText(/Calendar dates won't appear/)).toBeTruthy();
    rerender(<RunSettingsPanel model={baseModel({ startDate: '2024-01-01', timeUnit: 'years' })} onChange={() => {}} />);
    expect(screen.queryByText(/Calendar dates won't appear/)).toBeNull();
  });
});

describe('RunSettingsPanel — slider parameters grouped by sub-model', () => {
  const model = {
    ...baseModel({ hiddenSliderParams: ['c3'] }),
    subModels: [{ id: 'sm_a', name: 'Pathway settings' }, { id: 'sm_b', name: 'Reform options' }],
    constants: [
      { id: 'c1', name: 'vat_rate', value: 0.05, subModelId: 'sm_b' },
      { id: 'c2', name: 'firm_priority', value: 0.15, subModelId: 'sm_a' },
      { id: 'c3', name: 'cap_period', value: 0.25, subModelId: 'sm_b' },
    ],
  };

  test('lists parameters under their sub-model headings, in sub-model order then A-Z', () => {
    render(<RunSettingsPanel model={model} onChange={() => {}} />);
    const text = document.body.textContent;
    expect(text.indexOf('Pathway settings')).toBeLessThan(text.indexOf('firm_priority'));
    expect(text.indexOf('firm_priority')).toBeLessThan(text.indexOf('Reform options'));
    expect(text.indexOf('cap_period')).toBeLessThan(text.indexOf('vat_rate'));
  });

  test('None hides every parameter in that group and keeps other hidden ones', () => {
    const onChange = vi.fn();
    render(<RunSettingsPanel model={model} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Hide all in Pathway settings'));
    expect(onChange.mock.calls[0][0].experimentDefaults.hiddenSliderParams.sort()).toEqual(['c2', 'c3']);
  });

  test('All shows every parameter in that group', () => {
    const onChange = vi.fn();
    render(<RunSettingsPanel model={model} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Show all in Reform options'));
    expect(onChange.mock.calls[0][0].experimentDefaults.hiddenSliderParams).toEqual([]);
  });
});

describe('RunSettingsPanel — output variables grouped by sub-model', () => {
  const model = {
    ...baseModel({ outputVariables: ['a1'] }),
    subModels: [{ id: 'sm_a', name: 'Bills' }, { id: 'sm_b', name: 'Emissions' }],
    stocks: [{ id: 's1', name: 'cumulative_emissions', subModelId: 'sm_b' }],
    auxiliaries: [
      { id: 'a1', name: 'unit_rate', subModelId: 'sm_a' },
      { id: 'a2', name: 'dual_fuel_bill', subModelId: 'sm_a' },
      { id: 'a3', name: 'annual_emissions', subModelId: 'sm_b' },
    ],
  };

  test('lists outputs under sub-model headings, A-Z within each', () => {
    render(<RunSettingsPanel model={model} onChange={() => {}} />);
    const text = document.body.textContent;
    expect(text.indexOf('Bills')).toBeLessThan(text.indexOf('dual_fuel_bill'));
    expect(text.indexOf('dual_fuel_bill')).toBeLessThan(text.indexOf('unit_rate'));
    expect(text.indexOf('unit_rate')).toBeLessThan(text.indexOf('annual_emissions'));
  });

  test('All selects every output in that group and keeps the others', () => {
    const onChange = vi.fn();
    render(<RunSettingsPanel model={model} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Select all outputs in Emissions'));
    expect(onChange.mock.calls[0][0].experimentDefaults.outputVariables.sort()).toEqual(['a1', 'a3', 's1']);
  });

  test('None clears every output in that group', () => {
    const onChange = vi.fn();
    render(<RunSettingsPanel model={model} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Clear outputs in Bills'));
    expect(onChange.mock.calls[0][0].experimentDefaults.outputVariables).toEqual([]);
  });
});
