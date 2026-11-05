import { describe, test, expect } from 'vitest';
import { modelJsonToXmile, xmileToModelJson } from '../../src/engine/xmile.js';
import { buildModel } from '../../src/engine/index.js';

// 4H (FN-20): 1-D arrayed XMILE — closes the exporter's own acknowledged
// gap (a subscripted constant used to export as the literal string
// "[object Object]") and extends the importer past its previous blanket
// "arrays are not supported" rejection for the single-dimension case.

function arrayedModel() {
  return {
    name: 'Array Test',
    stocks: [{ id: 's1', name: 'inv', units: '', subscripts: ['region'], initialEquation: '10' }],
    flows: [{ id: 'f1', name: 'fill', units: '', subscripts: ['region'], equation: 'rate', sourceStockId: null, destStockId: 's1', biflow: false }],
    auxiliaries: [{ id: 'a1', name: 'doubled', units: '', subscripts: ['region'], equation: 'pop * 2' }],
    constants: [
      { id: 'c1', name: 'pop', units: '', subscripts: ['region'], value: { North: 10, South: 20, East: 30 } },
      { id: 'c2', name: 'rate', units: '', value: 5 },
    ],
    subscriptRanges: [{ id: 'region', name: 'Region', elements: ['North', 'South', 'East'] }],
    causalLinks: [], goals: [], tableFunctions: [],
    graph: { nodes: {} },
    experimentDefaults: { stopTime: 10, dt: 1, integrationMethod: 'euler', startTime: 0 },
  };
}

describe('modelJsonToXmile — 1-D array export', () => {
  test('a subscripted constant no longer stringifies to "[object Object]"', () => {
    const xml = modelJsonToXmile(arrayedModel());
    expect(xml).not.toContain('[object Object]');
  });

  test('emits a top-level <dimensions> block with the element names', () => {
    const xml = modelJsonToXmile(arrayedModel());
    expect(xml).toContain('<dim name="Region">');
    expect(xml).toContain('<elem name="North"');
    expect(xml).toContain('<elem name="South"');
    expect(xml).toContain('<elem name="East"');
  });

  test('a subscripted constant emits one <element> per value', () => {
    const xml = modelJsonToXmile(arrayedModel());
    expect(xml).toContain('subscript="North"');
    expect(xml).toContain('<eqn>10</eqn>');
    expect(xml).toContain('subscript="South"');
    expect(xml).toContain('<eqn>20</eqn>');
  });

  test('a 2-dimensional constant exports one <element> per element pair', () => {
    const m = arrayedModel();
    m.subscriptRanges.push({ id: 'product', name: 'Product', elements: ['A', 'B'] });
    m.constants[0].subscripts = ['region', 'product'];
    m.constants[0].value = { 'North|A': 1, 'North|B': 2, 'South|A': 3, 'South|B': 4, 'East|A': 5, 'East|B': 6 };
    const xml = modelJsonToXmile(m);
    expect(xml).toContain('subscript="North, B"');
    const { model } = xmileToModelJson(xml);
    expect(model.constants.find(c => c.name === 'pop').value).toEqual(m.constants[0].value);
  });

  test('a per-element equation override exports as <element>s and round-trips', () => {
    const m = arrayedModel();
    m.auxiliaries[0].exceptEquations = { North: 'pop * 5' };
    const { model } = xmileToModelJson(modelJsonToXmile(m));
    const doubled = model.auxiliaries.find(a => a.name === 'doubled');
    expect(doubled.exceptEquations).toEqual({ North: 'pop * 5' });
  });
});

describe('xmileToModelJson — 1-D array import', () => {
  test('round-trips export -> import: stocks/flows/auxiliaries/constants all regain their subscript, byte-stable semantic fields', () => {
    const xml = modelJsonToXmile(arrayedModel());
    const { model, warnings } = xmileToModelJson(xml);
    expect(warnings).toEqual([]);

    expect(model.subscriptRanges).toHaveLength(1);
    expect(model.subscriptRanges[0].name).toBe('Region');
    expect(model.subscriptRanges[0].elements).toEqual(['North', 'South', 'East']);

    const rangeId = model.subscriptRanges[0].id;
    expect(model.stocks[0].subscripts).toEqual([rangeId]);
    expect(model.stocks[0].initialEquation).toBe('10');
    expect(model.flows[0].subscripts).toEqual([rangeId]);
    expect(model.flows[0].equation).toBe('rate');
    expect(model.auxiliaries[0].subscripts).toEqual([rangeId]);
    expect(model.auxiliaries[0].equation).toBe('pop * 2');
    expect(model.constants.find(c => c.name === 'pop').value).toEqual({ North: 10, South: 20, East: 30 });
    expect(model.constants.find(c => c.name === 'rate').value).toBe(5); // scalar, unaffected
  });

  test('the round-tripped model actually simulates correctly (end-to-end via buildModel)', () => {
    const xml = modelJsonToXmile(arrayedModel());
    const { model } = xmileToModelJson(xml);
    const config = { stopTime: 3, dt: 1, integrationMethod: 'euler', outputVariables: [] };
    const result = buildModel(model, config).run();
    const stockId = model.stocks[0].id, auxId = model.auxiliaries[0].id;
    expect(result.timeSeries[stockId].map(v => v.North)).toEqual([10, 15, 20, 25]);
    expect(result.timeSeries[auxId][0]).toEqual({ North: 20, South: 40, East: 60 });
  });

  test('a shared broadcasting <eqn> (no <element> children) with a numeric value expands uniformly to every element as a constant', () => {
    const xml = `<?xml version="1.0"?><xmile version="1.0"><header><name>T</name></header><sim_specs><start>0</start><stop>3</stop><dt>1</dt></sim_specs><dimensions><dim name="Region"><elem name="North"/><elem name="South"/></dim></dimensions><model><variables><aux name="frac"><dimensions><dim name="Region"/></dimensions><eqn>0.5</eqn></aux></variables></model></xmile>`;
    const { model, warnings } = xmileToModelJson(xml);
    expect(warnings).toEqual([]);
    expect(model.constants[0].value).toEqual({ North: 0.5, South: 0.5 });
  });

  test('genuinely differing per-element formulas: the majority becomes the base equation, the minority becomes exceptEquations', () => {
    const xml = `<?xml version="1.0"?><xmile version="1.0"><header><name>T</name></header><sim_specs><start>0</start><stop>3</stop><dt>1</dt></sim_specs><dimensions><dim name="Region"><elem name="North"/><elem name="South"/><elem name="East"/></dim></dimensions><model><variables><aux name="x"><eqn>5</eqn></aux><aux name="y"><dimensions><dim name="Region"/></dimensions><element subscript="North"><eqn>x*2</eqn></element><element subscript="South"><eqn>x*2</eqn></element><element subscript="East"><eqn>x*3</eqn></element></aux></variables></model></xmile>`;
    const { model, warnings } = xmileToModelJson(xml);
    expect(warnings).toEqual([]);
    const y = model.auxiliaries.find(a => a.name === 'y');
    expect(y.equation).toBe('x*2');
    expect(y.exceptEquations).toEqual({ East: 'x*3' });
  });

  test('a per-element numeric value map (genuinely differing values) becomes a subscripted constant', () => {
    const xml = `<?xml version="1.0"?><xmile version="1.0"><header><name>T</name></header><sim_specs><start>0</start><stop>3</stop><dt>1</dt></sim_specs><dimensions><dim name="Region"><elem name="North"/><elem name="South"/></dim></dimensions><model><variables><aux name="rate"><dimensions><dim name="Region"/></dimensions><element subscript="North"><eqn>0.1</eqn></element><element subscript="South"><eqn>0.2</eqn></element></aux></variables></model></xmile>`;
    const { model, warnings } = xmileToModelJson(xml);
    expect(warnings).toEqual([]);
    expect(model.auxiliaries).toEqual([]);
    expect(model.constants[0].value).toEqual({ North: 0.1, South: 0.2 });
  });

  test('a variable whose dimension is not declared anywhere in the file is rejected with a specific error', () => {
    const xml = `<?xml version="1.0"?><xmile version="1.0"><header><name>T</name></header><sim_specs><start>0</start><stop>3</stop><dt>1</dt></sim_specs><model><variables><aux name="x"><dimensions><dim name="Region"/></dimensions><eqn>1</eqn></aux></variables></model></xmile>`;
    expect(() => xmileToModelJson(xml)).toThrow(/'Region'.*declared/i);
  });

  test('a variable on 2 dimensions imports onto both, in declared order', () => {
    const xml = `<?xml version="1.0"?><xmile version="1.0"><header><name>T</name></header><sim_specs><start>0</start><stop>3</stop><dt>1</dt></sim_specs><dimensions><dim name="Region"><elem name="North"/></dim><dim name="Product"><elem name="A"/></dim></dimensions><model><variables><aux name="x"><dimensions><dim name="Region"/><dim name="Product"/></dimensions><eqn>1</eqn></aux></variables></model></xmile>`;
    const { model } = xmileToModelJson(xml);
    const x = model.constants.find(c => c.name === 'x');
    expect(x.subscripts).toEqual(['dim_region', 'dim_product']);
    expect(x.value).toEqual({ 'North|A': 1 });
  });

  test('the dims="…" attribute shorthand is accepted the same as a <dimensions> child, when declared', () => {
    const xml = `<?xml version="1.0"?><xmile version="1.0"><header><name>T</name></header><sim_specs><start>0</start><stop>3</stop><dt>1</dt></sim_specs><dimensions><dim name="Region"><elem name="North"/><elem name="South"/></dim></dimensions><model><variables><aux name="frac" dims="Region"><eqn>0.5</eqn></aux></variables></model></xmile>`;
    const { model, warnings } = xmileToModelJson(xml);
    expect(warnings).toEqual([]);
    expect(model.constants[0].value).toEqual({ North: 0.5, South: 0.5 });
  });
});
