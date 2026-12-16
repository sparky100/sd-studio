import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

// On/off switch constants (isBoolean) have no range to sweep.

vi.mock('../../src/db/supabase.js', () => ({ supabase: { from: vi.fn() } }));
vi.mock('../../src/ui/execute/useBatchSimulation.js', () => ({
  useBatchSimulation: () => ({ run: vi.fn(), cancel: vi.fn(), status: 'idle', results: null, progress: { done: 0, total: 0 }, error: null }),
}));

const { default: SensitivityPanel, sweepableVariables } = await import('../../src/ui/execute/SensitivityPanel.jsx');

afterEach(cleanup);

const model = ({ constants, stocks = [] }) => ({
  name: 'Switches',
  stocks, flows: [], auxiliaries: [], constants,
  causalLinks: [], goals: [],
  experimentDefaults: { stopTime: 10, dt: 1, integrationMethod: 'euler', outputVariables: [] },
});

describe('sweepableVariables', () => {
  test('leaves out boolean constants and keeps numeric constants and stock initials', () => {
    const m = model({
      constants: [
        { id: 'rate', name: 'Rate', value: 2 },
        { id: 'policy_on', name: 'Policy on', value: 1, isBoolean: true },
      ],
      stocks: [{ id: 's', name: 'S', units: 'u', initialEquation: '5' }],
    });
    expect(sweepableVariables(m).map(v => v.id)).toEqual(['rate', 's']);
  });
});

describe('SensitivityPanel with boolean constants', () => {
  test('the parameter picker does not offer a boolean constant', () => {
    render(<SensitivityPanel model={model({ constants: [
      { id: 'rate', name: 'Rate', value: 2 },
      { id: 'policy_on', name: 'Policy on', value: 1, isBoolean: true },
    ] })} />);
    const optionTexts = screen.getAllByRole('option').map(o => o.textContent);
    expect(optionTexts.some(t => t.startsWith('Rate'))).toBe(true);
    expect(optionTexts.some(t => t.startsWith('Policy on'))).toBe(false);
  });

  test('a model with only switches explains that a switch cannot be swept', () => {
    render(<SensitivityPanel model={model({ constants: [
      { id: 'policy_on', name: 'Policy on', value: 1, isBoolean: true },
    ] })} />);
    expect(screen.getByText(/Only on\/off switches here/)).toBeTruthy();
  });
});
