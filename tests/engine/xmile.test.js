import { describe, test, expect } from 'vitest';
import { modelJsonToXmile, xmileToModelJson } from '../../src/engine/xmile.js';
import { buildModel } from '../../src/engine/index.js';

function richModel() {
  return {
    name: 'Inventory Model',
    description: 'A simple inventory system.',
    stocks: [{ id: 's1', name: 'Inventory', units: 'units', initialEquation: '100', nonNegative: true, description: 'stock desc' }],
    flows: [
      { id: 'f1', name: 'Production', units: 'units/month', equation: 'rate * TableFunc', sourceStockId: null, destStockId: 's1', biflow: false },
      { id: 'f2', name: 'Shipments', units: 'units/month', equation: '0.1 * Inventory', sourceStockId: 's1', destStockId: null, biflow: false },
    ],
    auxiliaries: [{ id: 'a1', name: 'utilization', units: '', equation: 'Inventory / 100', description: '' }],
    constants: [{ id: 'c1', name: 'rate', units: '1/month', value: 5, min: null, max: null }],
    tableFunctions: [{ id: 'tf1', name: 'TableFunc', inputVariableId: 'a1', outputUnits: '', xyData: [{ x: 0, y: 0 }, { x: 1, y: 2 }, { x: 2, y: 5 }], interpolation: 'linear' }],
    causalLinks: [], goals: [],
    graph: { nodes: { s1: { x: 100, y: 200 } }, edges: [] },
    experimentDefaults: { stopTime: 50, dt: 0.5, integrationMethod: 'euler', warmupPeriod: 0, seed: null, stochasticTerms: false, outputVariables: ['s1'] },
  };
}

function byName(list, name) { return list.find(v => v.name === name); }

describe('XMILE round-trip', () => {
  const original = richModel();
  const xml = modelJsonToXmile(original);
  const { model: imported, warnings } = xmileToModelJson(xml);

  test('produces well-formed XML with the xmile root element', () => {
    expect(xml).toContain('<xmile');
    expect(xml).toContain('</xmile>');
  });

  test('round-trips header name and description', () => {
    expect(imported.name).toBe('Inventory Model');
    expect(imported.description).toBe('A simple inventory system.');
  });

  test('round-trips a stock with units, initial equation, and nonNegative', () => {
    const s = byName(imported.stocks, 'Inventory');
    expect(s).toBeDefined();
    expect(s.units).toBe('units');
    expect(s.initialEquation).toBe('100');
    expect(s.nonNegative).toBe(true);
  });

  test('round-trips flows and reconnects inflow/outflow to the (regenerated) stock id', () => {
    const s = byName(imported.stocks, 'Inventory');
    const inflow = byName(imported.flows, 'Production');
    const outflow = byName(imported.flows, 'Shipments');
    expect(inflow.destStockId).toBe(s.id);
    expect(inflow.sourceStockId).toBeNull();
    expect(outflow.sourceStockId).toBe(s.id);
    expect(inflow.equation).toBe('rate * TableFunc');
  });

  test('round-trips a constant by detecting a numeric-literal aux equation', () => {
    const c = byName(imported.constants, 'rate');
    expect(c).toBeDefined();
    expect(c.value).toBe(5);
    expect(imported.auxiliaries.find(a => a.name === 'rate')).toBeUndefined();
  });

  test('round-trips a formula auxiliary as an auxiliary, not a constant', () => {
    const a = byName(imported.auxiliaries, 'utilization');
    expect(a).toBeDefined();
    expect(a.equation).toBe('Inventory / 100');
    expect(imported.constants.find(c => c.name === 'utilization')).toBeUndefined();
  });

  test('round-trips a table function with xyData and resolves its input variable by name', () => {
    const tf = byName(imported.tableFunctions, 'TableFunc');
    expect(tf).toBeDefined();
    expect(tf.xyData).toEqual([{ x: 0, y: 0 }, { x: 1, y: 2 }, { x: 2, y: 5 }]);
    expect(tf.interpolation).toBe('linear');
    const utilization = byName(imported.auxiliaries, 'utilization');
    expect(tf.inputVariableId).toBe(utilization.id);
  });

  test('round-trips graph layout positions', () => {
    const s = byName(imported.stocks, 'Inventory');
    expect(imported.graph.nodes[s.id]).toEqual({ x: 100, y: 200 });
  });

  test('round-trips sim_specs (stop time, dt, integration method)', () => {
    expect(imported.experimentDefaults.stopTime).toBe(50);
    expect(imported.experimentDefaults.dt).toBe(0.5);
    expect(imported.experimentDefaults.integrationMethod).toBe('euler');
  });

  test('produces no warnings for a fully-representable model', () => {
    expect(warnings).toEqual([]);
  });

  test('the imported model validates and runs through buildModel()', () => {
    const engine = buildModel(imported, imported.experimentDefaults);
    const { errors } = engine.validate();
    expect(errors).toEqual([]);
    const result = engine.run();
    expect(result.timeSeries[byName(imported.stocks, 'Inventory').id].length).toBeGreaterThan(0);
  });
});

describe('XMILE export — multi-dimensional subscripts fail loudly (Phase 3)', () => {
  test('rejects a variable with 2+ subscript dimensions', () => {
    const m = richModel();
    m.subscriptRanges = [{ id: 'region', name: 'Region', elements: ['East', 'West'] }, { id: 'product', name: 'Product', elements: ['Widget'] }];
    m.stocks[0].subscripts = ['region', 'product'];
    expect(() => modelJsonToXmile(m)).toThrow(/2 subscript dimensions/);
  });

  test('rejects a variable with a per-element equation override (exceptEquations)', () => {
    const m = richModel();
    m.subscriptRanges = [{ id: 'region', name: 'Region', elements: ['East', 'West'] }];
    m.stocks[0].subscript = 'region';
    m.stocks[0].exceptEquations = { East: '999' };
    expect(() => modelJsonToXmile(m)).toThrow(/per-element equation overrides/);
  });

  test('a single-dimension subscripted model is unaffected by the multi-dim guard (pre-existing gap, not this check)', () => {
    const m = richModel();
    m.subscriptRanges = [{ id: 'region', name: 'Region', elements: ['East', 'West'] }];
    m.stocks[0].subscript = 'region';
    expect(() => modelJsonToXmile(m)).not.toThrow();
  });

  test('an ordinary scalar model is unaffected', () => {
    expect(() => modelJsonToXmile(richModel())).not.toThrow();
  });
});

describe('XMILE import — unsupported constructs fail loudly', () => {
  test('rejects a subscripted/array variable with a specific error', () => {
    const xml = `<?xml version="1.0"?><xmile version="1.0"><header><name>X</name></header><sim_specs><stop>10</stop><dt>1</dt></sim_specs><model><variables><stock name="S" dims="region"><eqn>0</eqn></stock></variables></model></xmile>`;
    expect(() => xmileToModelJson(xml)).toThrow(/subscript/i);
  });

  test('rejects a conveyor stock with a specific error', () => {
    const xml = `<?xml version="1.0"?><xmile version="1.0"><header><name>X</name></header><sim_specs><stop>10</stop><dt>1</dt></sim_specs><model><variables><stock name="S"><eqn>0</eqn><conveyor/></stock></variables></model></xmile>`;
    expect(() => xmileToModelJson(xml)).toThrow(/conveyor/i);
  });

  test('rejects a macro definition with a specific error', () => {
    const xml = `<?xml version="1.0"?><xmile version="1.0"><header><name>X</name></header><macro name="M"><eqn>0</eqn></macro><sim_specs><stop>10</stop><dt>1</dt></sim_specs><model><variables/></model></xmile>`;
    expect(() => xmileToModelJson(xml)).toThrow(/macro/i);
  });

  test('rejects a multi-module file (more than one top-level <model>) with a specific error', () => {
    const xml = `<?xml version="1.0"?><xmile version="1.0"><header><name>X</name></header><sim_specs><stop>10</stop><dt>1</dt></sim_specs><model><variables/></model><model><variables/></model></xmile>`;
    expect(() => xmileToModelJson(xml)).toThrow(/multi-module/i);
  });

  test('rejects completely malformed input with a clear error, not a crash', () => {
    expect(() => xmileToModelJson('not xml at all { }')).toThrow();
  });

  test('rejects a file with no <model> element', () => {
    const xml = `<?xml version="1.0"?><xmile version="1.0"><header><name>X</name></header></xmile>`;
    expect(() => xmileToModelJson(xml)).toThrow(/model/i);
  });
});

describe('XMILE import — orphaned reference warnings', () => {
  test('warns, but does not throw, when a stock references an inflow that does not exist', () => {
    const xml = `<?xml version="1.0"?><xmile version="1.0"><header><name>X</name></header><sim_specs><stop>10</stop><dt>1</dt></sim_specs><model><variables><stock name="S"><eqn>0</eqn><inflow>Ghost</inflow></stock></variables></model></xmile>`;
    const { warnings } = xmileToModelJson(xml);
    expect(warnings.some(w => /Ghost/.test(w))).toBe(true);
  });
});
