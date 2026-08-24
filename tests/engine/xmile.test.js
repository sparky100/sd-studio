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
    tableFunctions: [{ id: 'tf1', name: 'TableFunc', inputVariableId: 'a1', outputUnits: '', description: 'Lookup curve', xyData: [{ x: 0, y: 0 }, { x: 1, y: 2 }, { x: 2, y: 5 }], interpolation: 'linear' }],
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
    expect(tf.description).toBe('Lookup curve');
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

describe('XMILE import — dialect translation end-to-end (Phase 4)', () => {
  function xmlWithVendor(vendor, auxEqn) {
    return `<?xml version="1.0"?><xmile version="1.0"><header><name>X</name>${vendor ? `<vendor>${vendor}</vendor>` : ''}</header><sim_specs><stop>10</stop><dt>1</dt></sim_specs><model><variables><aux name="a"><eqn>${auxEqn}</eqn></aux></variables></model></xmile>`;
  }

  test('a nested Vensim-style IF/THEN/ELSE auxiliary equation imports as valid, runnable Loop syntax', () => {
    const xml = xmlWithVendor('Ventana Systems (Vensim)', 'IF Time &gt; 20 THEN 10 ELSE IF Time &gt; 10 THEN 5 ELSE 0');
    const { model, warnings } = xmileToModelJson(xml);
    const a = byName(model.auxiliaries, 'a');
    expect(a.equation).toContain('IF_THEN_ELSE');
    expect(warnings.some(w => /Could not translate/.test(w))).toBe(false);
    const engine = buildModel({ ...model, experimentDefaults: { ...model.experimentDefaults, outputVariables: [a.id] } }, { stopTime: 5, dt: 1, integrationMethod: 'euler' });
    const result = engine.run();
    expect(result.timeSeries[a.id]).toEqual([0, 0, 0, 0, 0, 0]); // Time never exceeds 10 within the 5-step run
  });

  test(':AND:/:OR: rewriting imports as a runnable equation', () => {
    const xml = xmlWithVendor('Ventana Systems (Vensim)', 'IF Time &gt; 2 :AND: Time &lt; 8 THEN 1 ELSE 0');
    const { model } = xmileToModelJson(xml);
    const a = byName(model.auxiliaries, 'a');
    expect(a.equation).toMatch(/\bAND\b/);
    const engine = buildModel({ ...model, experimentDefaults: { ...model.experimentDefaults, outputVariables: [a.id] } }, { stopTime: 10, dt: 1, integrationMethod: 'euler' });
    const result = engine.run();
    expect(result.timeSeries[a.id]).toEqual([0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0]);
  });

  test('a Vensim-header 2-argument PULSE is remapped and warns about the assumed height', () => {
    const xml = xmlWithVendor('Ventana Systems (Vensim)', 'PULSE(3, 2)');
    const { model, warnings } = xmileToModelJson(xml);
    const a = byName(model.auxiliaries, 'a');
    expect(a.equation).toBe('PULSE(1, 3, 2)');
    expect(warnings.some(w => /assumed Vensim/i.test(w))).toBe(true);
  });

  test('a Stella-header 2-argument PULSE is left unchanged and warns, rather than guessing', () => {
    const xml = xmlWithVendor('isee systems, inc. (Stella)', 'PULSE(3, 2)');
    const { model, warnings } = xmileToModelJson(xml);
    const a = byName(model.auxiliaries, 'a');
    expect(a.equation).toBe('PULSE(3, 2)');
    expect(warnings.some(w => /confident mapping/i.test(w))).toBe(true);
  });

  test('a file with no dialect markers at all (e.g. this app\'s own round-tripped export) imports with no dialect warnings', () => {
    const xml = xmlWithVendor('Loop', 'rate * 2');
    const { model, warnings } = xmileToModelJson(xml);
    expect(byName(model.auxiliaries, 'a').equation).toBe('rate * 2');
    expect(warnings).toEqual([]);
  });

  test('a genuinely untranslatable construct (WITH LOOKUP) imports as-is with a warning, not a hard failure', () => {
    const xml = xmlWithVendor('Ventana Systems (Vensim)', 'WITH LOOKUP(Price, ((0,0),(10,5)))');
    expect(() => xmileToModelJson(xml)).not.toThrow();
    const { model, warnings } = xmileToModelJson(xml);
    expect(byName(model.auxiliaries, 'a').equation).toBe('WITH LOOKUP(Price, ((0,0),(10,5)))');
    expect(warnings.some(w => /Could not translate/.test(w))).toBe(true);
  });
});

describe('XMILE import — unsupported constructs fail loudly', () => {
  // 4H (FN-20): 1-D arrays are now accepted (see the "1-D arrayed import"
  // describe block below) — a subscripted variable is only rejected when
  // its dimension is genuinely unresolvable (not declared in the file's
  // own <dimensions> block) or uses 2+ dimensions.
  test('rejects a variable whose dimension is not declared anywhere in the file', () => {
    const xml = `<?xml version="1.0"?><xmile version="1.0"><header><name>X</name></header><sim_specs><stop>10</stop><dt>1</dt></sim_specs><model><variables><stock name="S" dims="region"><eqn>0</eqn></stock></variables></model></xmile>`;
    expect(() => xmileToModelJson(xml)).toThrow(/'region'.*declared/i);
  });

  test('rejects a 2-dimensional variable with a specific error', () => {
    const xml = `<?xml version="1.0"?><xmile version="1.0"><header><name>X</name></header><sim_specs><stop>10</stop><dt>1</dt></sim_specs><dimensions><dim name="region"><elem name="North"/></dim><dim name="product"><elem name="A"/></dim></dimensions><model><variables><aux name="X"><dimensions><dim name="region"/><dim name="product"/></dimensions><eqn>1</eqn></aux></variables></model></xmile>`;
    expect(() => xmileToModelJson(xml)).toThrow(/2\+ subscript dimensions/i);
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
