import { describe, test, expect, vi, afterEach, beforeEach } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import RunSettingsPanel from '../../src/ui/execute/RunSettingsPanel.jsx';

afterEach(cleanup);

// The sections and slider panels start collapsed. Most of these tests are about
// what is inside them, so open every panel first; the collapse tests at the end
// start from the default instead.
beforeEach(() => {
  localStorage.setItem('sd.runSettings.open', JSON.stringify({ run: true, sections: true, sliders: true }));
});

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

// The output editor: sections are named, ordered sets of outputs, saved on the
// model. Every edit writes the groups AND the derived flat outputVariables
// together (engine/outputGroups.js), which is the invariant that keeps the
// report order and the engine's list from drifting apart.
describe('RunSettingsPanel — output sections', () => {
  const model = {
    ...baseModel({ outputVariables: ['a1', 's1'] }),
    subModels: [{ id: 'sm_a', name: 'Bills' }, { id: 'sm_b', name: 'Emissions' }],
    stocks: [{ id: 's1', name: 'cumulative_emissions', units: 'tCO2', subModelId: 'sm_b' }],
    auxiliaries: [
      { id: 'a1', name: 'unit_rate', units: 'p/kWh', subModelId: 'sm_a' },
      { id: 'a2', name: 'dual_fuel_bill', units: '£', subModelId: 'sm_a' },
    ],
  };

  // Controlled wrapper, so a sequence of edits builds on each other the way
  // they do in ModelDetail.
  function Editor({ initial = model, onChange = () => {} }) {
    const [current, setCurrent] = useState(initial);
    return <RunSettingsPanel model={current} onChange={m => { setCurrent(m); onChange(m); }} />;
  }

  test('a model that has never been arranged reads as one "Outputs" section, in its old order', () => {
    render(<Editor />);
    expect(screen.getByLabelText('Rename section Outputs')).toBeTruthy();
    const text = document.body.textContent;
    expect(text.indexOf('unit_rate (p/kWh)')).toBeLessThan(text.indexOf('cumulative_emissions (tCO2)'));
  });

  test('renaming a section writes the name and leaves the selection alone', () => {
    const onChange = vi.fn();
    render(<Editor onChange={onChange} />);
    const input = screen.getByLabelText('Rename section Outputs');
    fireEvent.change(input, { target: { value: 'P&L' } });
    fireEvent.blur(input);
    const written = onChange.mock.calls.at(-1)[0];
    expect(written.outputGroups).toEqual([{ id: 'grp_outputs', name: 'P&L', variableIds: ['a1', 's1'] }]);
    expect(written.experimentDefaults.outputVariables).toEqual(['a1', 's1']);
  });

  test('adding a section keeps every output where it was', () => {
    const onChange = vi.fn();
    render(<Editor onChange={onChange} />);
    fireEvent.click(screen.getByText('+ Add section'));
    const written = onChange.mock.calls.at(-1)[0];
    expect(written.outputGroups.map(g => g.name)).toEqual(['Outputs', 'New section']);
    expect(written.outputGroups[1].variableIds).toEqual([]);
    expect(written.experimentDefaults.outputVariables).toEqual(['a1', 's1']);
  });

  test('a variable not yet shown can be added to a section, and is then an output', () => {
    const onChange = vi.fn();
    render(<Editor onChange={onChange} />);
    // The picker offers only what no section holds.
    expect(screen.queryByRole('option', { name: 'unit_rate' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Add a variable to Outputs'), { target: { value: 'a2' } });
    const written = onChange.mock.calls.at(-1)[0];
    expect(written.outputGroups[0].variableIds).toEqual(['a1', 's1', 'a2']);
    expect(written.experimentDefaults.outputVariables).toEqual(['a1', 's1', 'a2']);
  });

  test('removing a variable takes it out of the outputs, and the picker offers it again', () => {
    const onChange = vi.fn();
    render(<Editor onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Remove unit_rate from Outputs'));
    const written = onChange.mock.calls.at(-1)[0];
    expect(written.experimentDefaults.outputVariables).toEqual(['s1']);
    expect(screen.getByRole('option', { name: 'unit_rate' })).toBeTruthy();
  });

  test('reordering inside a section changes the order the outputs are shown in', () => {
    const onChange = vi.fn();
    render(<Editor onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Move cumulative_emissions up in Outputs'));
    expect(onChange.mock.calls.at(-1)[0].experimentDefaults.outputVariables).toEqual(['s1', 'a1']);
  });

  test('reordering sections changes the section order, not the variables', () => {
    const onChange = vi.fn();
    render(<Editor onChange={onChange} />);
    fireEvent.click(screen.getByText('+ Add section'));
    fireEvent.click(screen.getByLabelText('Move section Outputs down'));
    const written = onChange.mock.calls.at(-1)[0];
    expect(written.outputGroups.map(g => g.name)).toEqual(['New section', 'Outputs']);
    expect(new Set(written.experimentDefaults.outputVariables)).toEqual(new Set(['a1', 's1']));
  });

  test('deleting a section removes it and its outputs', () => {
    const onChange = vi.fn();
    render(<Editor onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Delete section Outputs'));
    const written = onChange.mock.calls.at(-1)[0];
    expect(written.outputGroups).toEqual([]);
    expect(written.experimentDefaults.outputVariables).toEqual([]);
  });

  test('the add picker groups by sub-model, so a large model stays navigable', () => {
    render(<Editor />);
    const picker = screen.getByLabelText('Add a variable to Outputs');
    const labels = [...picker.querySelectorAll('optgroup')].map(g => g.getAttribute('label'));
    expect(labels).toContain('Bills');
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

  test('the sections and slider panels start collapsed, with a summary, and the run settings start open', () => {
    localStorage.clear();
    render(<RunSettingsPanel model={model} onChange={() => {}} />);
    expect(screen.getByLabelText('Collapse Run settings')).toBeTruthy();
    expect(screen.getByLabelText('Expand Output sections')).toBeTruthy();
    expect(screen.getByLabelText('Expand Slider parameters')).toBeTruthy();
    expect(screen.queryByLabelText('Rename section Outputs')).toBeNull();
    expect(screen.queryByText('vat_rate')).toBeNull();
    expect(screen.getByText('1 output in 1 section: Outputs')).toBeTruthy();
    expect(screen.getByText('All 1 shown')).toBeTruthy();
  });

  test('expanding a panel shows its contents and remembers the choice', () => {
    localStorage.clear();
    const { unmount } = render(<RunSettingsPanel model={model} onChange={() => {}} />);
    fireEvent.click(screen.getByLabelText('Expand Output sections'));
    expect(screen.getByLabelText('Rename section Outputs')).toBeTruthy();
    unmount();
    render(<RunSettingsPanel model={model} onChange={() => {}} />);
    expect(screen.getByLabelText('Rename section Outputs')).toBeTruthy();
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
