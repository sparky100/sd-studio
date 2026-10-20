import { describe, test, expect } from 'vitest';
import {
  buildModelDocumentation,
  modelDocumentationMarkdown,
  modelDocumentationHtml,
} from '../../src/reports/modelDocumentation.js';

const model = {
  name: 'UK energy pathways',
  description: 'A decarbonisation pathway model.',
  notes: 'Assumes a 2030 policy switch.',
  stocks: [
    { id: 's1', name: 'Capacity', units: 'GW', description: 'Installed capacity.', initialEquation: '10', subModelId: 'sm1' },
    { id: 's2', name: 'Emissions', units: 'tonnes/yr', initialEquation: '100' },
  ],
  flows: [
    { id: 'f1', name: 'Build rate', units: 'GW/yr', equation: '1', sourceStockId: null, destStockId: 's1' },
    { id: 'f2', name: 'Retirement', units: 'GW/yr', equation: '0.5', sourceStockId: 's1', destStockId: null },
  ],
  auxiliaries: [
    { id: 'a1', name: 'Utilisation', units: '%', equation: '80' },
  ],
  constants: [
    { id: 'c1', name: 'Cost', units: '£/MW', value: '50', min: '10', max: '100' },
  ],
  subModels: [{ id: 'sm1', name: 'Supply', color: '#ff0000' }],
  causalLinks: [
    { id: 'cl1', fromId: 's1', toId: 'f1', polarity: '+' },
  ],
  goals: [
    { id: 'g1', label: 'Net zero by 2050', variableId: 's2', metric: 'final', operator: '<', target: '5' },
  ],
  evidence: [
    { id: 'e1', type: 'data', description: 'Historical capacity data', source: 'National Grid', dateCaptured: '2026-01-01', dataPoints: [{ time: 0, value: 1 }] },
  ],
  assumptions: [
    { id: 'as1', text: 'Build rates are unconstrained', contested: true, confidence: 'low' },
  ],
  backingLinks: [
    { id: 'bl1', recordType: 'evidence', recordId: 'e1', targetType: 'stock', targetId: 's1' },
    { id: 'bl2', recordType: 'assumption', recordId: 'as1', targetType: 'variable', targetId: 'a1' },
  ],
};

describe('buildModelDocumentation', () => {
  test('lists every variable with its kind, units and equation', () => {
    const doc = buildModelDocumentation(model);
    expect(doc.variables).toHaveLength(6);
    const capacity = doc.variables.find(v => v.name === 'Capacity');
    expect(capacity.kind).toBe('stock');
    expect(capacity.units).toBe('GW');
    expect(capacity.equation).toBe('10');
    const build = doc.variables.find(v => v.name === 'Build rate');
    expect(build.equation).toBe('1');
    const cost = doc.variables.find(v => v.name === 'Cost');
    expect(cost.equation).toBe('50');
    expect(cost.min).toBe('10');
  });

  test('a stock lists its inflows and outflows by name', () => {
    const doc = buildModelDocumentation(model);
    const capacity = doc.variables.find(v => v.name === 'Capacity');
    expect(capacity.inflows).toEqual(['Build rate']);
    expect(capacity.outflows).toEqual(['Retirement']);
  });

  test('a variable shows the evidence and assumptions that back it', () => {
    const doc = buildModelDocumentation(model);
    const capacity = doc.variables.find(v => v.name === 'Capacity');
    expect(capacity.backing).toHaveLength(1);
    expect(capacity.backing[0].recordType).toBe('evidence');
    expect(capacity.backing[0].detail).toContain('Historical capacity data');

    const utilisation = doc.variables.find(v => v.name === 'Utilisation');
    expect(utilisation.backing[0].recordType).toBe('assumption');
    expect(utilisation.backing[0].detail).toContain('contested');
  });

  test('a variable with no backing shows none rather than being skipped', () => {
    const doc = buildModelDocumentation(model);
    const emissions = doc.variables.find(v => v.name === 'Emissions');
    expect(emissions.backing).toEqual([]);
  });

  test('reports how much of the model is backed', () => {
    const doc = buildModelDocumentation(model);
    // 6 variables (2 stocks, 2 flows, 1 auxiliary, 1 constant) + 1 causal
    // link = 7 targets; 2 of them are backed.
    expect(doc.coverage.total).toBe(7);
    expect(doc.coverage.backed).toBe(2);
  });

  test('a backing link pointing at a deleted record is ignored, not rendered as a gap', () => {
    const withGhost = { ...model, backingLinks: [...model.backingLinks, { id: 'bl9', recordType: 'evidence', recordId: 'missing', targetType: 'stock', targetId: 's2' }] };
    const doc = buildModelDocumentation(withGhost);
    const emissions = doc.variables.find(v => v.name === 'Emissions');
    expect(emissions.backing).toEqual([]);
  });

  test('causal links are listed by variable name with their polarity', () => {
    const doc = buildModelDocumentation(model);
    expect(doc.causalLinks).toHaveLength(1);
    expect(doc.causalLinks[0].from).toBe('Capacity');
    expect(doc.causalLinks[0].to).toBe('Build rate');
    expect(doc.causalLinks[0].polarity).toBe('+');
  });

  test('sub-models list their members', () => {
    const doc = buildModelDocumentation(model);
    expect(doc.subModels[0].name).toBe('Supply');
    expect(doc.subModels[0].members).toEqual(['Capacity']);
  });

  test('an empty model produces an empty document rather than throwing', () => {
    const doc = buildModelDocumentation({});
    expect(doc.variables).toEqual([]);
    expect(doc.coverage).toEqual({ backed: 0, total: 0 });
    expect(doc.name).toBe('Untitled model');
  });
});

describe('modelDocumentationMarkdown', () => {
  const doc = buildModelDocumentation(model);
  const md = modelDocumentationMarkdown(doc);

  test('names the model and carries its description', () => {
    expect(md).toContain('# UK energy pathways');
    expect(md).toContain('A decarbonisation pathway model.');
  });

  test('has a summary table with the counts', () => {
    expect(md).toContain('| Stocks | 2 |');
    expect(md).toContain('| Flows | 2 |');
    expect(md).toContain('| Evidence records | 1 |');
  });

  test('lists each variable with its equation and its backing', () => {
    expect(md).toContain('#### Capacity (GW)');
    expect(md).toContain('`10`');
    expect(md).toContain('Historical capacity data');
  });

  test('says so explicitly when a variable has no backing', () => {
    expect(md).toContain('_none recorded_');
  });

  test('lists goals, evidence and assumptions', () => {
    expect(md).toContain('## Goals');
    expect(md).toContain('Net zero by 2050');
    expect(md).toContain('## Evidence');
    expect(md).toContain('National Grid');
    expect(md).toContain('## Assumptions');
    expect(md).toContain('**(contested)**');
  });

  test('includes the model notes', () => {
    expect(md).toContain('Assumes a 2030 policy switch.');
  });
});

describe('modelDocumentationHtml', () => {
  const html = modelDocumentationHtml(buildModelDocumentation(model));

  test('is a complete HTML document with the model name in the title', () => {
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('<title>UK energy pathways — Model Documentation</title>');
  });

  test('shows the variables and their backing', () => {
    expect(html).toContain('Capacity');
    expect(html).toContain('Historical capacity data');
  });

  test('escapes user content so a name cannot inject markup', () => {
    const nasty = buildModelDocumentation({ name: '<script>alert(1)</script>', stocks: [] });
    const out = modelDocumentationHtml(nasty);
    expect(out).not.toContain('<script>');
    expect(out).toContain('&lt;script&gt;');
  });
});
