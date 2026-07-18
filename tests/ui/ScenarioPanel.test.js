import { describe, test, expect, vi } from 'vitest';

// ScenarioPanel.jsx imports src/db/models.js, which imports the real Supabase
// singleton client — that throws at import time without VITE_SUPABASE_URL set.
// Mock it the same way tests/ui/db.test.js does so this file can import the
// component's pure helper exports without needing live env vars.
vi.mock('../../src/db/supabase.js', () => ({
  supabase: { from: vi.fn(() => ({ select: vi.fn().mockReturnThis(), insert: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(), delete: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), single: vi.fn().mockResolvedValue({ data: null, error: null }) })) },
}));

import { staleOverrideIds, buildScenarioRuns, buildOverlayChartData } from '../../src/ui/execute/ScenarioPanel.jsx';

const model = {
  stocks: [{ id: 's1', name: 'S', initialEquation: '10' }],
  flows: [], auxiliaries: [],
  constants: [{ id: 'c1', name: 'rate', value: 0.1 }],
};

describe('staleOverrideIds', () => {
  const overridables = [{ id: 'c1' }, { id: 's1' }];

  test('returns empty when every override targets a live variable', () => {
    expect(staleOverrideIds({ overrides: { c1: 1 } }, overridables)).toEqual([]);
  });

  test('flags an override whose variable id no longer exists', () => {
    expect(staleOverrideIds({ overrides: { c1: 1, deleted_id: 5 } }, overridables)).toEqual(['deleted_id']);
  });

  test('handles a scenario with no overrides', () => {
    expect(staleOverrideIds({}, overridables)).toEqual([]);
  });
});

describe('buildScenarioRuns', () => {
  const config = { stopTime: 10, dt: 0.1 };

  test('always includes a Baseline run first, using the unmodified model', () => {
    const runs = buildScenarioRuns(model, config, []);
    expect(runs).toHaveLength(1);
    expect(runs[0].label).toBe('Baseline');
    expect(runs[0].modelJson).toBe(model);
  });

  test('appends one run per scenario with overrides applied', () => {
    const scenarios = [{ name: 'High rate', overrides: { c1: 0.5 } }];
    const runs = buildScenarioRuns(model, config, scenarios);
    expect(runs).toHaveLength(2);
    expect(runs[1].label).toBe('High rate');
    expect(runs[1].modelJson.constants[0].value).toBe(0.5);
    // Baseline is untouched by the scenario's override.
    expect(runs[0].modelJson.constants[0].value).toBe(0.1);
  });
});

describe('buildOverlayChartData (Scenario)', () => {
  test('merges Baseline and scenario time series onto a shared time axis', () => {
    const runResults = [
      { label: 'Baseline', result: { timeAxis: [0, 1], timeSeries: { s1: [10, 11] } } },
      { label: 'High rate', result: { timeAxis: [0, 1], timeSeries: { s1: [10, 15] } } },
    ];
    expect(buildOverlayChartData(runResults, 's1')).toEqual([
      { time: 0, Baseline: 10, 'High rate': 10 },
      { time: 1, Baseline: 11, 'High rate': 15 },
    ]);
  });
});
