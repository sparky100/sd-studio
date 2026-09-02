import { describe, test, expect, vi } from 'vitest';

// ScenarioPanel.jsx imports src/db/models.js, which imports the real Supabase
// singleton client — that throws at import time without VITE_SUPABASE_URL set.
// Mock it the same way tests/ui/db.test.js does so this file can import the
// component's pure helper exports without needing live env vars.
vi.mock('../../src/db/supabase.js', () => ({
  supabase: { from: vi.fn(() => ({ select: vi.fn().mockReturnThis(), insert: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(), delete: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), single: vi.fn().mockResolvedValue({ data: null, error: null }) })) },
}));

import { staleOverrideIds, buildScenarioRuns, buildComparisonRuns } from '../../src/ui/execute/ScenarioPanel.jsx';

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

// A: buildComparisonRuns replaces buildOverlayChartData — instead of one
// series-per-run-label chart for a single dropdown-picked output variable,
// it produces the {id, label, chartData} shape ResultsPerVariableGrid's
// comparisonRuns prop expects, covering every output variable at once.
describe('buildComparisonRuns', () => {
  const seriesList = [{ key: 's1', id: 's1', element: null, label: 'S', unit: '' }];
  const results = [
    { label: 'Baseline', result: { timeAxis: [0, 1], timeSeries: { s1: [10, 11] } } },
    { label: 'High rate', result: { timeAxis: [0, 1], timeSeries: { s1: [10, 15] } } },
  ];

  test('a baseline-only run (no scenarios ran) produces no comparison entries', () => {
    expect(buildComparisonRuns(results, [], seriesList, {})).toEqual([]);
  });

  test('one ran scenario produces one entry, built from results[1] not results[0]', () => {
    const ranScenarios = [{ id: 'sc1', name: 'High rate' }];
    const out = buildComparisonRuns(results, ranScenarios, seriesList, {});
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe('sc1');
    expect(out[0].label).toBe('High rate');
    expect(out[0].chartData).toEqual([{ time: 0, s1: 10 }, { time: 1, s1: 15 }]);
  });

  test('a scenario whose run failed (no .result) is skipped, not pushed with undefined chartData', () => {
    const failedResults = [
      { label: 'Baseline', result: { timeAxis: [0], timeSeries: { s1: [10] } } },
      { label: 'Bad scenario', error: 'validation failed' },
    ];
    const ranScenarios = [{ id: 'sc1', name: 'Bad scenario' }];
    expect(buildComparisonRuns(failedResults, ranScenarios, seriesList, {})).toEqual([]);
  });

  test('entry id comes from the scenario\'s real id, not its name — avoids merge-key collisions when two scenarios share a display name', () => {
    const ranScenarios = [{ id: 'sc-real-id-123', name: 'High rate' }];
    const out = buildComparisonRuns(results, ranScenarios, seriesList, {});
    expect(out[0].id).toBe('sc-real-id-123');
  });

  test('no results yet returns []', () => {
    expect(buildComparisonRuns(null, [{ id: 'sc1', name: 'X' }], seriesList, {})).toEqual([]);
  });

  // User report: "this should have both runs in the JSON files" — a
  // downloaded JSON/Markdown export only ever had Baseline, since
  // ResultsTable.jsx's export builder requires each comparison entry to
  // carry a `.result` (it filters `comparisons.filter(c => c.result)`),
  // which this function never attached until `runsMeta` was added.
  describe('with runsMeta (JSON/Markdown export fields)', () => {
    const runsMeta = [
      { label: 'Baseline', modelJson: { name: 'base model' }, config: { seed: 1, dt: 0.25 } },
      { label: 'High rate', modelJson: { name: 'high rate model' }, config: { seed: 1, dt: 0.25 } },
    ];

    test('attaches result/model/config/seed so the entry survives ResultsTable.jsx\'s own `.result` filter', () => {
      const ranScenarios = [{ id: 'sc1', name: 'High rate' }];
      const out = buildComparisonRuns(results, ranScenarios, seriesList, {}, runsMeta);
      expect(out).toHaveLength(1);
      expect(out[0].result).toBe(results[1].result);
      expect(out[0].model).toBe(runsMeta[1].modelJson);
      expect(out[0].config).toBe(runsMeta[1].config);
      expect(out[0].seed).toBe(1);
    });

    test('omitting runsMeta (existing callers) still returns a valid entry — result comes from `results` regardless, model/config/seed are simply absent', () => {
      const ranScenarios = [{ id: 'sc1', name: 'High rate' }];
      const out = buildComparisonRuns(results, ranScenarios, seriesList, {});
      expect(out).toHaveLength(1);
      expect(out[0].result).toBe(results[1].result);
      expect(out[0].model).toBeUndefined();
      expect(out[0].config).toBeUndefined();
      expect(out[0].seed).toBeUndefined();
    });
  });
});
