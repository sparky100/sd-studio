import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';

// ScenarioPanel imports src/db/models.js, which imports the real Supabase
// singleton (throws at import without env vars) — mock it, same as
// ScenarioPanel.test.js.
vi.mock('../../src/db/supabase.js', () => ({
  supabase: { from: vi.fn(() => ({ select: vi.fn().mockReturnThis(), insert: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(), delete: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), single: vi.fn().mockResolvedValue({ data: null, error: null }) })) },
}));

// Both panels drive their runs through this hook; capture `run` as a spy and
// keep the panels idle so nothing reaches a real Web Worker.
const runSpy = vi.fn();
vi.mock('../../src/ui/execute/useBatchSimulation.js', () => ({
  useBatchSimulation: () => ({ run: runSpy, cancel: vi.fn(), status: 'idle', results: null, progress: { done: 0, total: 0 }, error: null }),
}));

vi.mock('../../src/db/models.js', () => ({
  getScenarios: vi.fn().mockResolvedValue({ data: [], error: null }),
  createScenario: vi.fn().mockResolvedValue({ error: null }),
  updateScenario: vi.fn().mockResolvedValue({ error: null }),
  deleteScenario: vi.fn().mockResolvedValue({ error: null }),
  createRun: vi.fn().mockResolvedValue({ error: null }),
}));

const { default: SensitivityPanel } = await import('../../src/ui/execute/SensitivityPanel.jsx');
const { default: ScenarioPanel } = await import('../../src/ui/execute/ScenarioPanel.jsx');

afterEach(cleanup);
beforeEach(() => runSpy.mockClear());

const model = {
  name: 'Bass',
  stocks: [{ id: 's_cust', name: 'Customers', units: 'people', initialEquation: '0' }],
  flows: [{ id: 'f_adopt', name: 'Adoption', units: 'people/week' }],
  auxiliaries: [],
  constants: [{ id: 'c_p', name: 'p', value: 0.03 }, { id: 'c_m', name: 'm', value: 0.4 }],
  causalLinks: [], goals: [],
  experimentDefaults: { stopTime: 100, dt: 1, integrationMethod: 'euler', outputVariables: [] },
};

describe('SensitivityPanel — 5B seeded experiment', () => {
  const experiment = { kind: 'sensitivity', parameterId: 'c_p', parameterName: 'p', outputId: 's_cust', outputName: 'Customers', min: 0.01, max: 0.06 };

  test('seeds the parameter, output and range from the experiment', async () => {
    render(<SensitivityPanel model={model} initialExperiment={experiment} />);
    await waitFor(() => expect(runSpy).toHaveBeenCalled());
    // The parameter and output selects reflect the seeded values.
    expect(screen.getByDisplayValue('p (Constant)')).toBeTruthy();
    expect(screen.getByDisplayValue('Customers (Stock)')).toBeTruthy();
    // The Min / Max number inputs took the proposed range.
    const nums = Array.from(document.querySelectorAll('input[type=number]')).map(i => i.value);
    expect(nums).toContain('0.01');
    expect(nums).toContain('0.06');
  });

  test('auto-runs the sweep once, with a run per step', async () => {
    render(<SensitivityPanel model={model} initialExperiment={experiment} />);
    await waitFor(() => expect(runSpy).toHaveBeenCalledTimes(1));
    expect(runSpy.mock.calls[0][0]).toHaveLength(5);
    expect(runSpy.mock.calls[0][0][0].label).toContain('p = 0.01');
  });

  test('calls onExperimentApplied after seeding', async () => {
    const onExperimentApplied = vi.fn();
    render(<SensitivityPanel model={model} initialExperiment={experiment} onExperimentApplied={onExperimentApplied} />);
    await waitFor(() => expect(onExperimentApplied).toHaveBeenCalled());
  });

  test('no auto-run without an initialExperiment', () => {
    render(<SensitivityPanel model={model} />);
    expect(runSpy).not.toHaveBeenCalled();
  });
});

describe('ScenarioPanel — 5B seeded scenario', () => {
  const scenario = { kind: 'scenario', name: 'Fast adoption', description: 'p doubled', overridesById: { c_p: 0.06 }, overrides: [{ id: 'c_p', name: 'p', value: 0.06 }] };

  test('opens the New Scenario form prefilled from the experiment', async () => {
    render(<ScenarioPanel model={model} modelId="m1" userId="u1" initialScenario={scenario} />);
    await waitFor(() => expect(screen.getByDisplayValue('Fast adoption')).toBeTruthy());
    expect(screen.getByDisplayValue('p doubled')).toBeTruthy();
    // p's override checkbox is checked with the proposed value.
    expect(screen.getByDisplayValue('0.06')).toBeTruthy();
  });

  test('calls onScenarioApplied after seeding', async () => {
    const onScenarioApplied = vi.fn();
    render(<ScenarioPanel model={model} modelId="m1" userId="u1" initialScenario={scenario} onScenarioApplied={onScenarioApplied} />);
    await waitFor(() => expect(onScenarioApplied).toHaveBeenCalled());
  });

  test('does not open the form without an initialScenario', async () => {
    render(<ScenarioPanel model={model} modelId="m1" userId="u1" />);
    await waitFor(() => expect(screen.getByText('No scenarios yet. Create one to compare against the baseline.')).toBeTruthy());
    expect(screen.queryByDisplayValue('Fast adoption')).toBeNull();
  });
});
