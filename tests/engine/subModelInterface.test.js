import { describe, test, expect } from 'vitest';
import { buildModel } from '../../src/engine/index.js';
import { validateModel } from '../../src/engine/validator.js';
import { explainSubModel } from '../../src/engine/modelExplanation.js';
import {
  declareSubModelInterface,
  subModelInterfaceIssues,
  subModelPorts,
} from '../../src/engine/subModelInterface.js';

// ADR-042 phase 1: declared sub-model interfaces.
//
// "Demand" reads two outside variables (a constant with a space in its
// name, read in a flow and in a stock's initial equation, and an outside
// stock), an outside
// flow drains its stock, one of its flows drains an outside stock, and an
// outside auxiliary reads one of its members. That covers every kind of
// crossing the declare action has to handle.
function demandModel(integrationMethod = 'rk4') {
  return {
    stocks: [
      { id: 's_orders', name: 'Orders', units: 'widgets', initialEquation: '2 * "Unit price"', nonNegative: false, subModelId: 'sm_demand' },
      { id: 's_cash', name: 'Cash', units: 'GBP', initialEquation: '1000', nonNegative: false },
    ],
    flows: [
      { id: 'f_order', name: 'ordering', units: 'widgets/year', equation: '50 / "Unit price"', sourceStockId: null, destStockId: 's_orders', biflow: false, subModelId: 'sm_demand' },
      { id: 'f_spend', name: 'spending', units: 'GBP/year', equation: '0.02 * Cash * Orders / (Orders + 1)', sourceStockId: 's_cash', destStockId: null, biflow: false, subModelId: 'sm_demand' },
      { id: 'f_ship', name: 'shipping', units: 'widgets/year', equation: 'Orders / 2', sourceStockId: 's_orders', destStockId: null, biflow: false },
    ],
    auxiliaries: [
      { id: 'a_backlog', name: 'Backlog ratio', units: 'dmnl', equation: 'Orders / 100' },
    ],
    constants: [
      { id: 'c_price', name: 'Unit price', units: 'GBP/widgets', value: 5 },
    ],
    tableFunctions: [],
    causalLinks: [
      { id: 'cl1', fromId: 'c_price', toId: 'f_order', polarity: '-', delay: 'none', confidence: 1 },
      { id: 'cl2', fromId: 's_orders', toId: 'a_backlog', polarity: '+', delay: 'none', confidence: 1 },
    ],
    goals: [],
    subModels: [{ id: 'sm_demand', name: 'Demand', color: '#3498DB', headlineVariableId: 's_orders' }],
    graph: { nodes: { s_orders: { x: 400, y: 100 }, f_order: { x: 300, y: 100 }, f_spend: { x: 400, y: 250 } } },
    experimentDefaults: { stopTime: 10, dt: 0.25, integrationMethod, warmupPeriod: 0, seed: 1, stochasticTerms: false },
  };
}

const run = m => {
  const errors = validateModel(m).errors;
  if (errors.length) throw new Error(errors.join(' | '));
  return buildModel(m, m.experimentDefaults).run();
};

describe('declareSubModelInterface', () => {
  test('creates one input port per outside source, named after the sub-model and the source', () => {
    const { model, created } = declareSubModelInterface(demandModel(), 'sm_demand');
    const ports = model.auxiliaries.filter(a => a.port === 'in');
    expect(ports.map(p => p.name).sort()).toEqual(['Demand Cash', 'Demand Unit price']);
    expect(created).toHaveLength(2);
    const price = ports.find(p => p.name === 'Demand Unit price');
    expect(price).toMatchObject({ subModelId: 'sm_demand', units: 'GBP/widgets', equation: '"Unit price"' });
  });

  test('rewrites inside equations to read the ports, and leaves outside equations alone', () => {
    const { model } = declareSubModelInterface(demandModel(), 'sm_demand');
    const byId = id => [...model.stocks, ...model.flows, ...model.auxiliaries].find(v => v.id === id);
    expect(byId('f_order').equation).toBe('50 / "Demand Unit price"');
    expect(byId('s_orders').initialEquation).toBe('2 * "Demand Unit price"');
    expect(byId('f_spend').equation).toBe('0.02 * "Demand Cash" * Orders / (Orders + 1)');
    expect(byId('a_backlog').equation).toBe('Orders / 100');
  });

  test('flags outputs and flow crossings, and marks the interface declared', () => {
    const { model, outputs, flowPorts } = declareSubModelInterface(demandModel(), 'sm_demand');
    // Orders is read from outside AND drained by an outside flow: a flow
    // port is already on the boundary, so outside equations may read it.
    expect(model.stocks.find(s => s.id === 's_orders').port).toBe('flow');
    expect(model.flows.find(f => f.id === 'f_spend').port).toBe('flow');
    expect(model.flows.find(f => f.id === 'f_ship').port).toBeUndefined();
    expect(flowPorts.sort()).toEqual(['f_spend', 's_orders']);
    expect(outputs).toEqual([]);
    expect(model.subModels[0].interface).toBe('declared');
  });

  test('re-points causal links at the port and links each source to its port', () => {
    const { model } = declareSubModelInterface(demandModel(), 'sm_demand');
    const pricePort = model.auxiliaries.find(a => a.name === 'Demand Unit price');
    expect(model.causalLinks.find(l => l.id === 'cl1')).toMatchObject({ fromId: pricePort.id, toId: 'f_order', polarity: '-' });
    expect(model.causalLinks.some(l => l.fromId === 'c_price' && l.toId === pricePort.id && l.polarity === '+')).toBe(true);
  });

  test('places new ports just left of the members', () => {
    const { model, created } = declareSubModelInterface(demandModel(), 'sm_demand');
    for (const id of created) expect(model.graph.nodes[id].x).toBe(140);
  });

  test.each(['rk4', 'euler'])('leaves the run bit-identical (%s)', method => {
    const before = demandModel(method);
    const { model: after, created } = declareSubModelInterface(before, 'sm_demand');
    const rBefore = run(before);
    const rAfter = run(after);
    for (const id of Object.keys(rBefore.timeSeries)) {
      expect(rAfter.timeSeries[id]).toEqual(rBefore.timeSeries[id]);
    }
    expect(rAfter.timeAxis).toEqual(rBefore.timeAxis);
    expect(created.length).toBeGreaterThan(0);
  });

  test('is idempotent: declaring twice changes nothing more', () => {
    const once = declareSubModelInterface(demandModel(), 'sm_demand').model;
    const twice = declareSubModelInterface(once, 'sm_demand');
    expect(twice.created).toEqual([]);
    expect(twice.model.auxiliaries).toEqual(once.auxiliaries);
    expect(twice.model.causalLinks).toEqual(once.causalLinks);
  });

  test('avoids a name already taken', () => {
    const m = demandModel();
    m.auxiliaries.push({ id: 'a_clash', name: 'Demand Cash', units: 'GBP', equation: '1' });
    const { model } = declareSubModelInterface(m, 'sm_demand');
    expect(model.auxiliaries.some(a => a.port === 'in' && a.name === 'Demand Cash 2')).toBe(true);
  });

  test('copies the source\'s subscripts onto its port', () => {
    const m = demandModel();
    m.subscriptRanges = [{ id: 'region', name: 'Region', elements: ['East', 'West'] }];
    m.constants.push({ id: 'c_share', name: 'share', units: 'dmnl', value: { East: 0.4, West: 0.6 }, subscript: 'region' });
    m.auxiliaries.push({ id: 'a_split', name: 'split', units: 'widgets', equation: 'Orders * share', subscript: 'region', subModelId: 'sm_demand' });
    const { model } = declareSubModelInterface(m, 'sm_demand');
    const port = model.auxiliaries.find(a => a.name === 'Demand share');
    expect(port).toMatchObject({ subscript: 'region', subscripts: ['region'], equation: 'share' });
    const rBefore = run(m);
    const rAfter = run(model);
    expect(rAfter.timeSeries.a_split).toEqual(rBefore.timeSeries.a_split);
  });

  test('an unknown sub-model returns the model unchanged', () => {
    const m = demandModel();
    expect(declareSubModelInterface(m, 'nope').model).toBe(m);
  });
});

describe('subModelInterfaceIssues', () => {
  test('an open sub-model has no interface issues', () => {
    expect(subModelInterfaceIssues(demandModel(), 'sm_demand')).toEqual([]);
  });

  test('a declared sub-model reports every crossing that skips a port', () => {
    const m = demandModel();
    m.subModels[0].interface = 'declared';
    const types = subModelInterfaceIssues(m, 'sm_demand').map(i => `${i.type}:${i.variableId}`).sort();
    expect(types).toEqual([
      'undeclared-flow:f_spend',
      'undeclared-flow:s_orders',
      'undeclared-input:f_order',
      'undeclared-input:f_spend',
      'undeclared-input:s_orders',
      // Read from outside twice: by Backlog ratio and by shipping.
      'undeclared-output:s_orders',
      'undeclared-output:s_orders',
    ]);
  });

  test('after declaring, the boundary is clean', () => {
    const { model } = declareSubModelInterface(demandModel(), 'sm_demand');
    expect(subModelInterfaceIssues(model, 'sm_demand')).toEqual([]);
  });

  test('an input port on a stock is the wrong kind', () => {
    const m = demandModel();
    m.subModels[0].interface = 'declared';
    m.stocks[0].port = 'in';
    expect(subModelInterfaceIssues(m, 'sm_demand').some(i => i.type === 'port-kind' && i.variableId === 's_orders')).toBe(true);
  });
});

describe('validator and explanation', () => {
  test('interface findings are warnings, never errors', () => {
    const m = demandModel();
    const plain = validateModel(m);
    m.subModels[0].interface = 'declared';
    const declared = validateModel(m);
    expect(declared.errors).toEqual(plain.errors);
    expect(declared.warnings.some(w => w.includes("'ordering' reads 'Unit price' from outside without an input port"))).toBe(true);
  });

  test('a port whose units differ from its source gets a units warning', () => {
    const { model } = declareSubModelInterface(demandModel(), 'sm_demand');
    model.auxiliaries.find(a => a.name === 'Demand Cash').units = 'widgets';
    const { warnings } = validateModel(model);
    expect(warnings).toContain("Sub-model 'Demand': input port 'Demand Cash' is in 'widgets' but its source 'Cash' is in 'GBP'.");
  });

  test('a port in a different scale of the same dimension names the factor', () => {
    const m = demandModel();
    m.constants.push({ id: 'c_lead', name: 'Lead time', units: 'month', value: 6 });
    m.flows[0].equation = '50 / "Unit price" / "Lead time"';
    const { model } = declareSubModelInterface(m, 'sm_demand');
    model.auxiliaries.find(a => a.name === 'Demand Lead time').units = 'year';
    const issue = subModelInterfaceIssues(model, 'sm_demand').find(i => i.type === 'port-units');
    expect(issue.message).toMatch(/factor of 12/);
  });

  test('explainSubModel reports the interface and its ports', () => {
    const { model } = declareSubModelInterface(demandModel(), 'sm_demand');
    const ex = explainSubModel(model, 'sm_demand');
    expect(ex.interface).toBe('declared');
    expect(ex.ports.map(p => p.port).sort()).toEqual(['flow', 'flow', 'in', 'in']);
    expect(ex.ports).toEqual(subModelPorts(model, 'sm_demand'));
    expect(explainSubModel(demandModel(), 'sm_demand').interface).toBe('open');
  });
});
