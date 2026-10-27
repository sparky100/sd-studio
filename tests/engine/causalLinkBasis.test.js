import { describe, test, expect } from 'vitest';
import { causalLinkBasis } from '../../src/engine/causalLinkBasis.js';
import { findVariableReferenceSpans } from '../../src/engine/equations.js';

const model = {
  constants: [{ id: 'source-id', name: 'rate' }, { id: 'other-id', name: 'rate_extra' }],
  stocks: [{ id: 'stock-id', name: 'Reservoir', initialEquation: 'rate', exceptEquations: { East: '2 * rate' } }],
  auxiliaries: [{ id: 'dest-id', name: 'Demand', equation: ' rate + rate_extra + rate ', exceptEquations: { East: 'rate * 2', West: 'rate_extra' } }],
};
const link = { fromId: 'source-id', toId: 'dest-id' };

describe('causal link basis', () => {
  test('includes every referencing field and occurrence, excluding similar names', () => {
    const basis = causalLinkBasis(model, link);
    expect(basis.label).toBe('Equation dependency');
    expect(basis.locations.map(l => [l.destinationName, l.field, l.element])).toEqual([
      ['Demand', 'equation', undefined], ['Demand', 'exceptEquations', 'East'],
    ]);
    expect(basis.locations[0].spans).toEqual([{ start: 1, end: 5 }, { start: 21, end: 25 }]);
    for (const location of basis.locations) for (const span of location.spans) {
      expect(location.formula.slice(span.start, span.end)).toBe('rate');
    }
  });
  test('finds stock initial equations and initial overrides', () => {
    const basis = causalLinkBasis(model, { ...link, toId: 'stock-id' });
    expect(basis.locations.map(l => l.label)).toEqual(['Initial equation', 'Initial equation — East override']);
  });
  test('does not fabricate manual provenance for an unsupported link or mutate data', () => {
    const snapshot = JSON.stringify(model);
    const basis = causalLinkBasis(model, { ...link, fromId: 'stock-id' });
    expect(basis.label).toBe('Check relationship');
    expect(basis.explanation).toMatch(/does not record.*manually/);
    expect(basis.locations).toEqual([]);
    expect(JSON.stringify(model)).toBe(snapshot);
  });
  test('reports unparseable formulas without claiming support or stale provenance', () => {
    const broken = { ...model, auxiliaries: [{ id: 'dest-id', name: 'Demand', equation: 'rate +' }] };
    expect(causalLinkBasis(broken, link)).toMatchObject({ label: 'Unverified relationship', consistency: 'unknown', locations: [], explanation: expect.stringMatching(/cannot be parsed/) });
  });
  test('handles missing endpoints without displaying their IDs', () => {
    const basis = causalLinkBasis(model, { fromId: 'private-source-id', toId: 'private-target-id' });
    expect(JSON.stringify(basis)).not.toContain('private-');
  });
  test('recognises quoted names, LOOKUP targets, and excludes index labels and function names', () => {
    const names = new Set(['East', 'array', 'MAX', 'table name']);
    const formula = 'MAX(East, array[East]) + MAX + LOOKUP("table name", East)';
    const east = findVariableReferenceSpans(formula, 'East', names);
    expect(east.map(s => s.start)).toEqual([4, 52]);
    expect(findVariableReferenceSpans(formula, 'MAX', names).map(s => s.start)).toEqual([25]);
    expect(findVariableReferenceSpans(formula, 'table name', names).map(s => formula.slice(s.start, s.end))).toEqual(['"table name"']);
  });
});
