import { describe, test, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react';
import RunSettingsPanel from '../../src/ui/execute/RunSettingsPanel.jsx';

afterEach(cleanup);

beforeEach(() => {
  localStorage.setItem('sd.runSettings.open', JSON.stringify({ run: true, outputs: true, headline: true, sections: true, sliders: true }));
});

function model(overrides = {}) {
  return {
    stocks: [
      { id: 's1', name: 'Customers', units: 'people', initialEquation: '100' },
      { id: 's2', name: 'Cash', units: '£', initialEquation: '10' },
    ],
    flows: [{ id: 'f1', name: 'Churn', units: 'people/year', equation: '1' }],
    auxiliaries: [{ id: 'a1', name: 'Cost per person', units: '£/person', equation: '1' }],
    constants: [],
    experimentDefaults: { outputVariables: ['s1'], stopTime: 10, dt: 1, integrationMethod: 'euler' },
    headlineOutputs: ['s1'],
    ...overrides,
  };
}

function headlineGroup() {
  return within(document.getElementById('run-settings-headline'));
}
function outputGroup() {
  return within(document.getElementById('run-settings-outputs'));
}

describe('RunSettingsPanel — headline figures', () => {
  test('is its own group, with a count and the chosen variable ticked', () => {
    render(<RunSettingsPanel model={model()} onChange={() => {}} />);
    expect(screen.getByText('Headline figures')).toBeTruthy();
    expect(screen.getByText('1 chosen')).toBeTruthy();
    const box = headlineGroup().getByRole('checkbox', { name: 'Customers (people)' });
    expect(box.checked).toBe(true);
    expect(headlineGroup().getByRole('checkbox', { name: 'Cash (£)' }).checked).toBe(false);
  });

  test('ticking one appends it, and never touches the Outputs list', () => {
    const onChange = vi.fn();
    render(<RunSettingsPanel model={model()} onChange={onChange} />);
    fireEvent.click(headlineGroup().getByRole('checkbox', { name: 'Cash (£)' }));
    const next = onChange.mock.calls[0][0];
    expect(next.headlineOutputs).toEqual(['s1', 's2']);
    expect(next.experimentDefaults.outputVariables).toEqual(['s1']);
  });

  test('the Outputs list never makes a variable a headline', () => {
    const onChange = vi.fn();
    render(<RunSettingsPanel model={model()} onChange={onChange} />);
    fireEvent.click(outputGroup().getByRole('checkbox', { name: 'Cash (£)' }));
    const next = onChange.mock.calls[0][0];
    expect(next.experimentDefaults.outputVariables).toContain('s2');
    expect(next.headlineOutputs).toEqual(['s1']);
  });

  test('unticking and Clear all remove the choice', () => {
    const onChange = vi.fn();
    const { rerender } = render(<RunSettingsPanel model={model()} onChange={onChange} />);
    fireEvent.click(headlineGroup().getByRole('checkbox', { name: 'Customers (people)' }));
    expect(onChange.mock.calls[0][0].headlineOutputs).toBeUndefined();

    onChange.mockClear();
    rerender(<RunSettingsPanel model={model({ headlineOutputs: ['s1', 's2'] })} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear all headline figures' }));
    expect(onChange.mock.calls[0][0].headlineOutputs).toBeUndefined();
  });

  test('a long list gets a name/state filter', () => {
    const many = model({
      stocks: Array.from({ length: 8 }, (_, i) => ({ id: `s${i + 1}`, name: `Stock ${i + 1}`, initialEquation: '1' })),
      flows: [], auxiliaries: [],
      headlineOutputs: ['s1'],
    });
    render(<RunSettingsPanel model={many} onChange={() => {}} />);
    fireEvent.change(screen.getByLabelText('Filter headline figures by name'), { target: { value: 'stock 8' } });
    expect(headlineGroup().getByRole('checkbox', { name: 'Stock 8' })).toBeTruthy();
    expect(headlineGroup().queryByRole('checkbox', { name: 'Stock 1' })).toBeNull();
    expect(headlineGroup().getByText('1 of 8')).toBeTruthy();
  });

  test('revealSection opens the group even when it was closed', async () => {
    localStorage.setItem('sd.runSettings.open', JSON.stringify({ run: true, outputs: false, headline: false, sections: false, sliders: false }));
    render(<RunSettingsPanel model={model()} onChange={() => {}} revealSection={{ nonce: 1 }} />);
    await waitFor(() => expect(document.getElementById('run-settings-headline')).toBeTruthy());
    expect(within(document.getElementById('run-settings-headline')).getByRole('checkbox', { name: 'Cash (£)' })).toBeTruthy();
  });
});
