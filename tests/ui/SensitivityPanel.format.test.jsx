import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

// The sweep's table and 2-parameter heatmap read numbers with the same ladder
// as the charts ("202.3B", not "202281871053.0000").

vi.mock('../../src/db/supabase.js', () => ({ supabase: { from: vi.fn() } }));
vi.mock('../../src/ui/shared/charts/ResultsChart.jsx', () => ({ default: () => null }));

const mkResult = (label, series) => ({ label, result: { timeAxis: series.map((_, i) => i), timeSeries: { s: series } } });
let batch;
vi.mock('../../src/ui/execute/useBatchSimulation.js', () => ({
  useBatchSimulation: () => batch,
}));

const { default: SensitivityPanel } = await import('../../src/ui/execute/SensitivityPanel.jsx');
afterEach(cleanup);

const model = {
  name: 'Big',
  stocks: [{ id: 's', name: 'S', units: 'u', initialEquation: '1' }],
  flows: [], auxiliaries: [],
  constants: [{ id: 'g', name: 'g', value: 1 }, { id: 'h', name: 'h', value: 1 }],
  causalLinks: [], goals: [],
  experimentDefaults: { stopTime: 2, dt: 1, integrationMethod: 'euler', outputVariables: ['s'] },
};

describe('Sensitivity results number format', () => {
  test('the run table uses the compact ladder, with the exact value on hover', () => {
    batch = {
      run: vi.fn(), cancel: vi.fn(), status: 'complete', progress: { done: 1, total: 1 }, error: null,
      results: [mkResult('g = 1', [1200, 202281871053, 3.5])],
    };
    render(<SensitivityPanel model={model} />);
    const cell = screen.getByText('202.3B');
    expect(cell.getAttribute('title')).toBe('202281871053');
    expect(screen.getAllByText('3.5').length).toBe(2);
    expect(screen.getAllByText('202.3B').length).toBe(1);
    
    expect(document.body.textContent).not.toMatch(/\.0000/);
  });
});

describe('Sensitivity run table: base run and change', () => {
  test('marks the base run, shows units and the change from base', () => {
    // g = 1 is the model's own value; default sweep is 0.5..1.5 in 5 steps, so the third run is the base.
    batch = {
      run: vi.fn(), cancel: vi.fn(), status: 'complete', progress: { done: 5, total: 5 }, error: null,
      results: [mkResult('g = 0.5', [1, 80]), mkResult('g = 0.75', [1, 90]), mkResult('g = 1', [1, 100]), mkResult('g = 1.25', [1, 115]), mkResult('g = 1.5', [1, 130])],
    };
    const m = { ...model, stocks: [{ id: 's', name: 'S', units: 'people', initialEquation: '1' }] };
    render(<SensitivityPanel model={m} />);
    fireEvent.click(screen.getByText(/Run Sensitivity Sweep/));
    expect(screen.getByText('g = 1 · base')).toBeTruthy();
    expect(screen.getByText('Final value (people)')).toBeTruthy();
    expect(screen.getByText('vs base')).toBeTruthy();
    expect(screen.getByText('−20 (−20%)')).toBeTruthy();
    expect(screen.getByText('+30 (+30%)')).toBeTruthy();
  });
});

describe('Sensitivity behaviour flags', () => {
  test('flags a run whose shape differs from the base and names where it changes', () => {
    batch = {
      run: vi.fn(), cancel: vi.fn(), status: 'complete', progress: { done: 5, total: 5 }, error: null,
      results: [mkResult('g = 0.5', [1, 2, 3, 4]), mkResult('g = 0.75', [1, 2, 3, 4]), mkResult('g = 1', [1, 2, 3, 4]),
        mkResult('g = 1.25', [1, 5, 9, 2]), mkResult('g = 1.5', [1, 6, 10, 1])],
    };
    render(<SensitivityPanel model={model} />);
    fireEvent.click(screen.getByText(/Run Sensitivity Sweep/));
    expect(screen.getByRole('status').textContent).toMatch(/Behaviour changes once.*between g = 1 \(rises\) and g = 1.25 \(rises, then falls\)/);
    expect(screen.getAllByText('rises, then falls ⚑').length).toBe(2);
    expect(screen.getAllByText('rises').length).toBe(3);
  });
});

describe('Sensitivity tornado mode', () => {
  test('ranks parameters by how far the output moves', () => {
    batch = {
      run: vi.fn(), cancel: vi.fn(), status: 'complete', progress: { done: 5, total: 5 }, error: null,
      // Base, g -10%, g +10%, h -10%, h +10%
      results: [mkResult('Base', [1, 100]), mkResult('g', [1, 99]), mkResult('g', [1, 101]), mkResult('h', [1, 70]), mkResult('h', [1, 140])],
    };
    render(<SensitivityPanel model={model} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tornado' }));
    fireEvent.click(screen.getByText(/Run Sensitivity Sweep/));
    const rows = screen.getAllByRole('row').slice(1).map(r => r.querySelector('td').textContent);
    expect(rows.slice(0, 2)).toEqual(['h', 'g']);
    expect(screen.getByText('+40 (+40%)')).toBeTruthy();
    expect(screen.getByText('−30 (−30%)')).toBeTruthy();
  });
});

describe('Sensitivity controls', () => {
  test('measure-at time changes the value read, and the table can show another output', () => {
    batch = {
      run: vi.fn(), cancel: vi.fn(), status: 'complete', progress: { done: 1, total: 1 }, error: null,
      results: [{ label: 'g = 1', result: { timeAxis: [0, 1, 2], timeSeries: { s: [10, 20, 30], t: [1, 2, 3] } } }],
    };
    const m = { ...model, auxiliaries: [{ id: 't', name: 'T', units: 'u', equation: '1' }], experimentDefaults: { ...model.experimentDefaults, outputVariables: ['s'] } };
    render(<SensitivityPanel model={m} />);
    fireEvent.click(screen.getByText(/Run Sensitivity Sweep/));
    expect(screen.getByText(/^Final value/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Measure at time'), { target: { value: '1' } });
    expect(screen.getByText(/^Value at 1/)).toBeTruthy();
    expect(screen.getAllByText('20').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByLabelText('T'));
    expect(screen.getByText('T (u)')).toBeTruthy();
  });

  test('log spacing is only offered for a positive range', () => {
    batch = { run: vi.fn(), cancel: vi.fn(), status: 'idle', progress: { done: 0, total: 0 }, error: null, results: null };
    render(<SensitivityPanel model={model} />);
    const opt = screen.getByRole('option', { name: /Log steps/ });
    expect(opt.disabled).toBe(false);
  });

  test('Monte Carlo shows a distribution with the seed', () => {
    const mk = v => ({ label: 'r', result: { timeAxis: [0, 1], timeSeries: { s: [0, v] } } });
    batch = { run: vi.fn(), cancel: vi.fn(), status: 'complete', progress: { done: 4, total: 4 }, error: null, results: [mk(1), mk(2), mk(3), mk(4)] };
    render(<SensitivityPanel model={model} />);
    fireEvent.click(screen.getByRole('button', { name: /Monte Carlo/ }));
    fireEvent.click(screen.getByText(/Run Sensitivity Sweep/));
    expect(screen.getByRole('img', { name: 'Histogram of the values' })).toBeTruthy();
    expect(screen.getByText(/seed \d+/)).toBeTruthy();
    expect(screen.getByText('Median')).toBeTruthy();
  });
});
