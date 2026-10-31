import { describe, test, expect } from 'vitest';
import { modelJsonToXmile, xmileToModelJson } from '../../src/engine/xmile.js';

function model() {
  return {
    name: 'Fidelity', description: '',
    stocks: [{ id: 's1', name: 'Cash', units: 'GBP', initialEquation: '100', nonNegative: false, description: '' }],
    flows: [
      { id: 'f1', name: 'Income', units: 'GBP/year', equation: '10', sourceStockId: null, destStockId: 's1', biflow: false, description: 'Money in' },
      { id: 'f2', name: 'Net transfer', units: 'GBP/year', equation: 'IF_THEN_ELSE(TIME > 5, -3, 3)', sourceStockId: 's1', destStockId: null, biflow: true },
    ],
    auxiliaries: [],
    constants: [
      { id: 'c1', name: 'rate', units: '1/year', value: 0.2, min: 0, max: 1, description: 'Growth rate' },
      { id: 'c2', name: 'cap', units: '', value: 5, min: null, max: null },
    ],
    tableFunctions: [], causalLinks: [], goals: [], graph: { nodes: {}, edges: [] },
    experimentDefaults: { startTime: 2026, stopTime: 2050, dt: 0.25, timeUnit: 'years', integrationMethod: 'euler' },
  };
}

const wrap = (body, extra = '') => `<?xml version="1.0"?>
<xmile version="1.0" xmlns="http://docs.oasis-open.org/xmile/ns/XMILE/v1.0">
<header><vendor>isee systems, inc.</vendor></header>
<sim_specs method="Euler" time_units="Months"><start>0</start><stop>10</stop><dt>1</dt></sim_specs>
${extra}<model><variables>${body}</variables></model></xmile>`;

describe('XMILE flow direction (biflow <-> non_negative)', () => {
  const xml = modelJsonToXmile(model());
  const { model: back } = xmileToModelJson(xml);
  const flow = (m, n) => m.flows.find(f => f.name === n);

  test('a one-way flow exports with <non_negative/>, a biflow without it', () => {
    expect(xml).toMatch(/<flow name="Income">[\s\S]*?<non_negative><\/non_negative>[\s\S]*?<\/flow>|<flow name="Income">[\s\S]*?<non_negative\/>[\s\S]*?<\/flow>/);
    const net = xml.match(/<flow name="Net transfer">[\s\S]*?<\/flow>/)[0];
    expect(net).not.toContain('non_negative');
  });

  test('round-trips biflow both ways', () => {
    expect(flow(back, 'Income').biflow).toBe(false);
    expect(flow(back, 'Net transfer').biflow).toBe(true);
  });

  test('an XMILE flow without <non_negative/> imports as two-way', () => {
    const { model: m } = xmileToModelJson(wrap('<flow name="f"><eqn>-1</eqn></flow><flow name="g"><eqn>1</eqn><non_negative/></flow>'));
    expect(flow(m, 'f').biflow).toBe(true);
    expect(flow(m, 'g').biflow).toBe(false);
  });

  test('a <behavior> non_negative default makes flows one-way', () => {
    const { model: m } = xmileToModelJson(wrap('<flow name="f"><eqn>1</eqn></flow>', '<behavior><flow><non_negative/></flow></behavior>'));
    expect(flow(m, 'f').biflow).toBe(false);
  });
});

describe('XMILE field mappings', () => {
  const xml = modelJsonToXmile(model());
  const { model: back } = xmileToModelJson(xml);

  test('flow and constant descriptions round-trip', () => {
    expect(back.flows.find(f => f.name === 'Income').description).toBe('Money in');
    expect(back.constants.find(c => c.name === 'rate').description).toBe('Growth rate');
  });

  test('constant min/max round-trip through <range>', () => {
    const rate = back.constants.find(c => c.name === 'rate');
    expect([rate.min, rate.max]).toEqual([0, 1]);
    const cap = back.constants.find(c => c.name === 'cap');
    expect([cap.min, cap.max]).toEqual([null, null]);
    expect(xml).not.toContain('undefined');
  });

  test('time unit round-trips through sim_specs time_units', () => {
    expect(xml).toContain('time_units="Years"');
    expect(back.experimentDefaults.timeUnit).toBe('years');
    expect(xmileToModelJson(wrap('')).model.experimentDefaults.timeUnit).toBe('months');
  });
});

describe('XMILE unsupported Stella constructs are rejected, not silently imported', () => {
  test('queue stock', () => {
    expect(() => xmileToModelJson(wrap('<stock name="Q"><eqn>0</eqn><queue/></stock>'))).toThrow(/Queue stocks are not supported/);
  });
  test('leakage flow', () => {
    expect(() => xmileToModelJson(wrap('<flow name="L"><eqn>0</eqn><leak/></flow>'))).toThrow(/Leakage flows are not supported/);
  });
});
