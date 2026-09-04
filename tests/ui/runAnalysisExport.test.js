import { describe, test, expect } from 'vitest';
import { buildRunAnalysisBundle, buildRunAnalysisJson, buildRunAnalysisMarkdown } from '../../src/reports/runAnalysisExport.js';

function model(constantValue = 5) {
  return {
    stocks: [{ id: 's1', name: 'Inventory', units: 'units' }],
    flows: [], auxiliaries: [],
    constants: [{ id: 'c1', name: 'Growth Rate', value: constantValue }],
  };
}

function result() {
  return { timeAxis: [0, 1, 2], timeSeries: { s1: [10, 12, 14] } };
}

// A slightly richer model than model() — a stock fed by one flow, plus a
// constant the flow's equation references — for exercising the Model
// section's formula/inflows/outflows/dependents/influences columns.
function modelWithFlow() {
  return {
    stocks: [{ id: 's1', name: 'Inventory', units: 'units' }],
    flows: [{ id: 'f1', name: 'Shipment Rate', equation: '"Growth Rate" * 2', destStockId: 's1', units: 'units/year' }],
    auxiliaries: [],
    constants: [{ id: 'c1', name: 'Growth Rate', value: 5 }],
  };
}

function baseRun(overrides = {}) {
  return {
    id: 'r1', label: 'Run A', runAt: '2026-01-01T00:00:00.000Z', seed: 42,
    config: { integrationMethod: 'rk4', dt: 0.25, stopTime: 10, warmupPeriod: 0, stochasticTerms: false, timeUnit: 'years', startDate: null },
    model: model(), result: result(),
    ...overrides,
  };
}

describe('buildRunAnalysisBundle', () => {
  test('one entry per run, carrying label/runAt/seed/settings', () => {
    const bundle = buildRunAnalysisBundle([baseRun()]);
    expect(bundle.runs).toHaveLength(1);
    const run = bundle.runs[0];
    expect(run.label).toBe('Run A');
    expect(run.seed).toBe(42);
    expect(run.settings.integrationMethod).toBe('rk4');
    expect(run.settings.dt).toBe(0.25);
  });

  test('parameters come from that run\'s OWN model, via listOverridableVariables (constants + stock initials)', () => {
    const bundle = buildRunAnalysisBundle([baseRun({ model: model(7) })]);
    expect(bundle.runs[0].parameters).toEqual(
      expect.arrayContaining([{ name: 'Growth Rate', value: 7 }]),
    );
  });

  test('two runs with different parameter values are kept separate, not merged', () => {
    const bundle = buildRunAnalysisBundle([
      baseRun({ id: 'r1', label: 'Low', model: model(1) }),
      baseRun({ id: 'r2', label: 'High', model: model(99) }),
    ]);
    const low = bundle.runs.find(r => r.label === 'Low');
    const high = bundle.runs.find(r => r.label === 'High');
    expect(low.parameters.find(p => p.name === 'Growth Rate').value).toBe(1);
    expect(high.parameters.find(p => p.name === 'Growth Rate').value).toBe(99);
  });

  // Same reuse-oriented design as parameters: a run's MODEL STRUCTURE
  // (formula, physical flow topology, causal links — not just values) rides
  // alongside its parameters/results, via the same row builder TableTab.jsx's
  // own "Download CSV" button already uses (modelDefinitionRows.js).
  test('variables carry each row\'s formula/equation, units, and stock inflow/outflow topology', () => {
    const bundle = buildRunAnalysisBundle([baseRun({ model: modelWithFlow() })]);
    const vars = bundle.runs[0].variables;
    const flow = vars.find(v => v.name === 'Shipment Rate');
    const stock = vars.find(v => v.name === 'Inventory');
    const constant = vars.find(v => v.name === 'Growth Rate');
    expect(flow.formula).toBe('"Growth Rate" * 2');
    expect(flow.dependents).toEqual(['Growth Rate']);
    expect(flow.units).toBe('units/year');
    expect(stock.inflows).toEqual(['Shipment Rate']);
    expect(constant.influences).toEqual(['Shipment Rate']);
  });

  test('two runs with different models get their own independent variables lists, not merged', () => {
    const other = modelWithFlow();
    other.constants[0].name = 'Decay Rate';
    const bundle = buildRunAnalysisBundle([
      baseRun({ id: 'r1', label: 'A', model: modelWithFlow() }),
      baseRun({ id: 'r2', label: 'B', model: other }),
    ]);
    const a = bundle.runs.find(r => r.label === 'A');
    const b = bundle.runs.find(r => r.label === 'B');
    expect(a.variables.map(v => v.name)).toContain('Growth Rate');
    expect(b.variables.map(v => v.name)).toContain('Decay Rate');
    expect(b.variables.map(v => v.name)).not.toContain('Growth Rate');
  });

  test('results rows use the same "Label (unit)" column keys as the CSV export, one row per time step', () => {
    const bundle = buildRunAnalysisBundle([baseRun()]);
    const rows = bundle.runs[0].results.rows;
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual({ time: 0, 'Inventory (units)': 10 });
    expect(rows[2]).toEqual({ time: 2, 'Inventory (units)': 14 });
  });

  test('adds a date field per row when the run\'s config is calendar-mode capable', () => {
    const run = baseRun({ config: { timeUnit: 'years', startDate: '1950-01-01' } });
    const bundle = buildRunAnalysisBundle([run]);
    expect(bundle.runs[0].results.rows[0].date).toBe('1950-01-01');
    expect(bundle.runs[0].results.rows[2].date).toBe('1952-01-01');
  });

  test('omits the date field when the run has no usable Start Date/time unit', () => {
    const bundle = buildRunAnalysisBundle([baseRun()]);
    expect(bundle.runs[0].results.rows[0].date).toBeUndefined();
  });

  test('skips a run with no result (e.g. a comparison run still loading)', () => {
    const bundle = buildRunAnalysisBundle([baseRun(), { id: 'r2', label: 'Loading', result: null }]);
    expect(bundle.runs).toHaveLength(1);
  });

  test('empty/missing runs list produces an empty runs array, not a crash', () => {
    expect(buildRunAnalysisBundle([]).runs).toEqual([]);
    expect(buildRunAnalysisBundle(undefined).runs).toEqual([]);
  });
});

describe('buildRunAnalysisJson', () => {
  test('round-trips through JSON.parse with full (unrounded) precision', () => {
    const run = baseRun({ result: { timeAxis: [0], timeSeries: { s1: [10.123456] } } });
    const parsed = JSON.parse(buildRunAnalysisJson([run]));
    expect(parsed.runs[0].results.rows[0]['Inventory (units)']).toBe(10.123456);
  });

  test('includes an exportedAt timestamp', () => {
    const parsed = JSON.parse(buildRunAnalysisJson([baseRun()]));
    expect(typeof parsed.exportedAt).toBe('string');
    expect(new Date(parsed.exportedAt).toString()).not.toBe('Invalid Date');
  });
});

describe('buildRunAnalysisMarkdown', () => {
  test('includes a heading per run and its model/parameters/results tables', () => {
    const md = buildRunAnalysisMarkdown([baseRun({ model: modelWithFlow() })]);
    expect(md).toContain('## Run A');
    expect(md).toContain('### Model');
    expect(md).toContain('| Name | Type | Formula / Initial | Inflows | Outflows | Influences (Outputs) | Dependents (Inputs) | Units | Description | Min | Max |');
    expect(md).toContain('"Growth Rate" * 2'); // the flow's own formula
    expect(md).toContain('### Parameters');
    expect(md).toContain('| Growth Rate | 5.0 |'); // formatDisplayNumber: 1dp in the 1..10 range
    expect(md).toContain('### Results');
    expect(md).toContain('Inventory (units)');
  });

  test('one section per run for a multi-run export', () => {
    const md = buildRunAnalysisMarkdown([baseRun({ id: 'r1', label: 'Run A' }), baseRun({ id: 'r2', label: 'Run B' })]);
    expect(md).toContain('## Run A');
    expect(md).toContain('## Run B');
  });

  test('rounds results values for readability (unlike the JSON export)', () => {
    const run = baseRun({ result: { timeAxis: [0], timeSeries: { s1: [4.123456] } } });
    const md = buildRunAnalysisMarkdown([run]);
    expect(md).toContain('| 0 | 4.1 |'); // formatDisplayNumber: 1dp in the 1..10 range
  });
});
