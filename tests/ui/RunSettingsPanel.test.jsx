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
