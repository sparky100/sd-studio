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
