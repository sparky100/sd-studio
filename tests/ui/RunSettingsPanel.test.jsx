import { describe, test, expect, vi, afterEach, beforeEach } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import RunSettingsPanel from '../../src/ui/execute/RunSettingsPanel.jsx';

afterEach(cleanup);

// The outputs, layout and slider panels start collapsed. Most of these tests
// are about what is inside them, so open every panel first; the collapse tests
// at the end start from the default instead.
beforeEach(() => {
  localStorage.setItem('sd.runSettings.open', JSON.stringify({ run: true, outputs: true, sections: true, sliders: true }));
});

function baseModel(experimentDefaults = {}) {
  return {
    stocks: [], flows: [], auxiliaries: [], constants: [],
    experimentDefaults,
  };
}

describe('RunSettingsPanel — fractional step sizes', () => {
  test('the corrected supplier DT and save interval satisfy browser validation', () => {
    const onChange = vi.fn();
    render(<RunSettingsPanel model={baseModel({ dt: 1 / 1664, savePer: 1 / 104 })} onChange={onChange} />);
    const dt = screen.getByLabelText('DT');
    const save = screen.getByLabelText(/Save interval/);
    expect(dt.checkValidity()).toBe(true);
    expect(save.checkValidity()).toBe(true);
    fireEvent.change(dt, { target: { value: String(1 / 3328) } });
    expect(onChange.mock.calls[0][0].experimentDefaults.dt).toBe(1 / 3328);
  });
  test('zero and negative DTs remain invalid, and a positive refinement clears the error', () => {
    const { rerender } = render(<RunSettingsPanel model={baseModel({ dt: 0 })} onChange={() => {}} />);
    expect(screen.getByLabelText('DT').checkValidity()).toBe(false);
    rerender(<RunSettingsPanel model={baseModel({ dt: -0.0001 })} onChange={() => {}} />);
    expect(screen.getByLabelText('DT').checkValidity()).toBe(false);
    rerender(<RunSettingsPanel model={baseModel({ dt: 1 / 3328 })} onChange={() => {}} />);
    expect(screen.getByLabelText('DT').checkValidity()).toBe(true);
  });
});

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

// Outputs are ticked in one list; sections only arrange them. A variable is
// shown only when it is ticked, and a section never makes it an output.
describe('RunSettingsPanel — outputs and report layout', () => {
  const model = {
    ...baseModel({ outputVariables: ['a1', 's1'] }),
    subModels: [{ id: 'sm_a', name: 'Bills' }, { id: 'sm_b', name: 'Emissions' }],
    stocks: [{ id: 's1', name: 'cumulative_emissions', units: 'tCO2', subModelId: 'sm_b' }],
    auxiliaries: [
      { id: 'a1', name: 'unit_rate', units: 'p/kWh', subModelId: 'sm_a' },
      { id: 'a2', name: 'dual_fuel_bill', units: '£', subModelId: 'sm_a' },
    ],
  };
  function Wrapped({ initial = model, onChange = () => {} }) {
    const [current, setCurrent] = useState(initial);
    return <RunSettingsPanel model={current} onChange={m => { setCurrent(m); onChange(m); }} />;
  }

  test('ticking an output in the Outputs list shows it, and leaves the arrangement alone', () => {
    const onChange = vi.fn();
    localStorage.setItem('sd.runSettings.open', JSON.stringify({ run: true, outputs: true, sections: false, sliders: false }));
    render(<Wrapped onChange={onChange} />);
    fireEvent.click(screen.getByLabelText(/dual_fuel_bill/));
    const written = onChange.mock.calls.at(-1)[0];
    expect(written.experimentDefaults.outputVariables).toEqual(['a1', 's1', 'a2']);
    expect(written.outputGroups).toBeUndefined();
  });

  test('unticking an output keeps it in its section, and out of the outputs', () => {
    const onChange = vi.fn();
    const arranged = { ...model, outputGroups: [{ id: 'g1', name: 'Cash', variableIds: ['a1', 's1'] }] };
    localStorage.setItem('sd.runSettings.open', JSON.stringify({ run: true, outputs: true, sections: true, sliders: false }));
    render(<Wrapped initial={arranged} onChange={onChange} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /unit_rate/ }));
    const written = onChange.mock.calls.at(-1)[0];
    expect(written.experimentDefaults.outputVariables).toEqual(['s1']);
    expect(written.outputGroups).toEqual(arranged.outputGroups);
  });

  test('the Outputs and Report layout summaries say what is shown and how it is arranged', () => {
    localStorage.clear();
    render(<Wrapped />);
    expect(screen.getByText('2 of 3 shown')).toBeTruthy();
    expect(screen.getByText('Headings follow the sub-models')).toBeTruthy();
  });
});

describe('RunSettingsPanel — collapsible panels', () => {
  const model = {
    ...baseModel({ startDate: '2024-01-01', timeUnit: 'days', stopTime: 10, dt: 0.25, outputVariables: ['a1'] }),
    subModels: [{ id: 'sm_a', name: 'Bills' }],
    auxiliaries: [{ id: 'a1', name: 'unit_rate', units: 'p/kWh', subModelId: 'sm_a' }],
    constants: [{ id: 'c1', name: 'vat_rate', value: 0.05, subModelId: 'sm_a' }],
  };

  beforeEach(() => { localStorage.clear(); });

  test('the outputs, layout and slider panels start collapsed, with a summary, and the run settings start open', () => {
    localStorage.clear();
    render(<RunSettingsPanel model={model} onChange={() => {}} />);
    expect(screen.getByLabelText('Collapse Run settings')).toBeTruthy();
    expect(screen.getByLabelText('Expand Outputs')).toBeTruthy();
    expect(screen.getByLabelText('Expand Report layout')).toBeTruthy();
    expect(screen.getByLabelText('Expand Slider parameters')).toBeTruthy();
    expect(screen.queryByText('vat_rate')).toBeNull();
    // Outputs and Slider parameters both read "All 1 shown" in this fixture.
    expect(screen.getAllByText('All 1 shown')).toHaveLength(2);
    expect(screen.getByText('Headings follow the sub-models')).toBeTruthy();
  });

  test('expanding a panel shows its contents and remembers the choice', () => {
    localStorage.clear();
    const { unmount } = render(<RunSettingsPanel model={model} onChange={() => {}} />);
    fireEvent.click(screen.getByLabelText('Expand Outputs'));
    expect(screen.getByText(/unit_rate/)).toBeTruthy();
    unmount();
    render(<RunSettingsPanel model={model} onChange={() => {}} />);
    expect(screen.getByText(/unit_rate/)).toBeTruthy();
  });

  test('collapsing the run settings hides the fields but keeps the summary', () => {
    localStorage.clear();
    render(<RunSettingsPanel model={model} onChange={() => {}} />);
    expect(screen.getByText('Start time')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Collapse Run settings'));
    expect(screen.queryByText('Start time')).toBeNull();
    expect(screen.getByText('0 to 10 days · DT 0.25 · RK4 · from 1 Jan 2024')).toBeTruthy();
  });

  test('a corrupt saved state falls back to the defaults', () => {
    localStorage.setItem('sd.runSettings.open', '{not json');
    render(<RunSettingsPanel model={model} onChange={() => {}} />);
    expect(screen.getByLabelText('Collapse Run settings')).toBeTruthy();
    expect(screen.getByLabelText('Expand Slider parameters')).toBeTruthy();
  });
});

describe('RunSettingsPanel — run length', () => {
  const model = experimentDefaults => ({
    ...baseModel(experimentDefaults),
    stocks: [{ id: 's1', name: 'S' }],
  });

  test('says how many steps a run takes', () => {
    render(<RunSettingsPanel model={model({ stopTime: 10, dt: 0.25 })} onChange={() => {}} />);
    expect(screen.getByText('40 steps per run.')).toBeTruthy();
  });

  test('with a timed run, estimates the new settings on this device and warns when long', () => {
    const lastRunMeta = { stepsTotal: 40, integrationMethod: 'rk4', wallClockMs: 3000 };
    render(<RunSettingsPanel model={model({ stopTime: 10, dt: 0.025 })} onChange={() => {}} lastRunMeta={lastRunMeta} />);
    expect(screen.getByText(/^400 steps per run, about 30 s a run on this device\. Each slider change re-runs it/)).toBeTruthy();
  });
});

describe('RunSettingsPanel — the stop rule', () => {
  const withVariables = (experimentDefaults = {}) => ({
    stocks: [
      { id: 's1', name: 'Failed', units: 'dimensionless', initialEquation: '0' },
      { id: 's2', name: 'Customers', units: 'accounts', initialEquation: '100', subscripts: ['seg'] },
    ],
    flows: [{ id: 'f1', name: 'growth', units: 'u/year', equation: '1' }],
    auxiliaries: [{ id: 'a1', name: 'ratio', units: 'dimensionless', equation: '1' }],
    constants: [{ id: 'c1', name: 'rate', value: 0.1 }],
    experimentDefaults,
  });

  test('ticking it writes a rule on the first scalar variable, with a readable default', () => {
    const onChange = vi.fn();
    render(<RunSettingsPanel model={withVariables()} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText(/Stop the run when a variable crosses a value/));
    expect(onChange.mock.calls[0][0].experimentDefaults.stopWhen).toEqual({ variableId: 's1', operator: '>=', threshold: 1 });
  });

  test('the variable, comparison and threshold are editable, and the select omits subscripted variables', () => {
    const onChange = vi.fn();
    render(<RunSettingsPanel model={withVariables({ stopWhen: { variableId: 's1', operator: '>=', threshold: 1 } })} onChange={onChange} />);
    const variable = screen.getByLabelText('Stop-run variable');
    expect([...variable.options].map(o => o.value)).toEqual(['s1', 'f1', 'a1']);
    fireEvent.change(variable, { target: { value: 'a1' } });
    expect(onChange.mock.calls[0][0].experimentDefaults.stopWhen.variableId).toBe('a1');
    fireEvent.change(screen.getByLabelText('Stop-run comparison'), { target: { value: '<=' } });
    expect(onChange.mock.calls[1][0].experimentDefaults.stopWhen.operator).toBe('<=');
    fireEvent.change(screen.getByLabelText('Stop-run threshold'), { target: { value: '0.5' } });
    expect(onChange.mock.calls[2][0].experimentDefaults.stopWhen.threshold).toBe(0.5);
  });

  test('unticking it removes the key entirely, so an unruled model is unchanged', () => {
    const onChange = vi.fn();
    render(<RunSettingsPanel model={withVariables({ stopWhen: { variableId: 's1', operator: '>=', threshold: 1 } })} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText(/Stop the run when a variable crosses a value/));
    expect(onChange.mock.calls[0][0].experimentDefaults).not.toHaveProperty('stopWhen');
  });

  test('the closed panel summary says the run is conditional', () => {
    localStorage.clear();
    render(<RunSettingsPanel model={withVariables({ stopTime: 5, stopWhen: { variableId: 's1', operator: '>=', threshold: 0.99 } })} onChange={() => {}} />);
    expect(screen.getByText(/stop at Failed ≥ 0\.99/)).toBeTruthy();
  });

  test('a rule naming a variable that is gone is called out, not silently dropped', () => {
    render(<RunSettingsPanel model={withVariables({ stopWhen: { variableId: 'gone', operator: '>=', threshold: 1 } })} onChange={() => {}} />);
    expect(screen.getByText(/names a variable that is not in this model/)).toBeTruthy();
  });

  test('a model with nothing scalar to stop on says so and disables the rule', () => {
    render(<RunSettingsPanel model={{ ...withVariables(), stocks: [withVariables().stocks[1]], flows: [], auxiliaries: [] }} onChange={() => {}} />);
    expect(screen.getByLabelText(/Stop the run when a variable crosses a value/).disabled).toBe(true);
    expect(screen.getByText(/no single-valued stock, flow or auxiliary/)).toBeTruthy();
  });
});

// ExecutePanel stacks this panel in a flex column. With auto side margins and
// no width, a flex item shrinks to its content, so the box jumped between a
// narrow card and the full screen as panels were opened. It must always take
// the full width.
describe('RunSettingsPanel — width', () => {
  test('the panel takes the full width whatever is open', () => {
    const { container } = render(<RunSettingsPanel model={baseModel({ stopTime: 10 })} onChange={() => {}} />);
    expect(container.firstChild.style.width).toBe('100%');
    expect(container.firstChild.style.boxSizing).toBe('border-box');
  });
});
