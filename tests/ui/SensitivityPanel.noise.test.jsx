import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

// ADR-049: the Monte Carlo "Random noise" choice.

vi.mock('../../src/db/supabase.js', () => ({ supabase: { from: vi.fn() } }));
const runSpy = vi.fn();
vi.mock('../../src/ui/execute/useBatchSimulation.js', () => ({
  useBatchSimulation: () => ({ run: runSpy, cancel: vi.fn(), status: 'idle', results: null, progress: { done: 0, total: 0 }, error: null }),
}));

const { default: SensitivityPanel } = await import('../../src/ui/execute/SensitivityPanel.jsx');

afterEach(cleanup);
beforeEach(() => runSpy.mockClear());

const model = (stochasticTerms) => ({
  name: 'Noisy',
  stocks: [{ id: 's', name: 'S', units: 'u', initialEquation: '0' }],
  flows: [{ id: 'f', name: 'f', units: 'u/week', equation: 'g * NORMAL(1, 0.5)', sourceStockId: null, destStockId: 's' }],
  auxiliaries: [],
  constants: [{ id: 'g', name: 'g', value: 1 }],
  causalLinks: [], goals: [],
  experimentDefaults: { stopTime: 10, dt: 1, integrationMethod: 'euler', outputVariables: [], stochasticTerms, seed: 5 },
});

function openMonteCarlo(m) {
  render(<SensitivityPanel model={m} />);
  fireEvent.click(screen.getByRole('button', { name: /Monte Carlo/ }));
}
const runSeeds = () => runSpy.mock.calls[0][0].map(r => r.config.seed);

describe('Monte Carlo random noise', () => {
  test('with stochastic terms on, defaults to noise varying between runs', () => {
    openMonteCarlo(model(true));
    expect(screen.getByLabelText('Random noise').value).toBe('per-run');
    fireEvent.click(screen.getByText(/Run Sensitivity Sweep/));
    const seeds = runSeeds();
    expect(seeds.length).toBeGreaterThan(1);
    expect(new Set(seeds).size).toBe(seeds.length);
  });

  test('"Same in every run" keeps the model seed on every run', () => {
    openMonteCarlo(model(true));
    fireEvent.change(screen.getByLabelText('Random noise'), { target: { value: 'same' } });
    fireEvent.click(screen.getByText(/Run Sensitivity Sweep/));
    expect(new Set(runSeeds())).toEqual(new Set([5]));
  });

  test('with stochastic terms off, the choice is not shown', () => {
    openMonteCarlo(model(false));
    expect(screen.queryByLabelText('Random noise')).toBeNull();
  });
});
