import { describe, test, expect } from 'vitest';
import {
  differingParameterIds, labelParameters, overriddenParameterIds, parameterValueMap,
} from '../../src/ui/execute/parameterOverrides.js';

const base = {
  constants: [
    { id: 'c1', name: 'Growth', value: 0.1 },
    { id: 'c2', name: 'Rate', value: 5 },
    { id: 'ce', name: 'Per segment', value: { East: 1, West: 2 }, subscript: 'seg' },
  ],
  stocks: [{ id: 's1', name: 'Customers', initialEquation: '100' }],
  subscriptRanges: [{ id: 'seg', name: 'Segment', elements: ['East', 'West'] }],
};

describe('parameterOverrides — what a run used vs the model now', () => {
  test('reads every overridable row, including stock initials and element keys', () => {
    const map = parameterValueMap(base);
    expect(map.get('c1')).toBe(0.1);
    expect(map.get('s1')).toBe(100);
    expect(map.get('ce::East')).toBe(1);
    expect(map.get('ce::West')).toBe(2);
  });

  test('reports only the rows whose value differs, within a float tolerance', () => {
    const changed = {
      ...base,
      constants: [
        { id: 'c1', name: 'Growth', value: 0.1 + 1e-12 }, // noise, not a change
        { id: 'c2', name: 'Rate', value: 7 },
        { id: 'ce', name: 'Per segment', value: { East: 1, West: 4 }, subscript: 'seg' },
      ],
    };
    expect([...differingParameterIds(base, changed)].sort()).toEqual(['c2', 'ce::West']);
    expect([...differingParameterIds(base, base)]).toEqual([]);
  });

  test('reports rows added or removed between the two models', () => {
    const removed = { ...base, constants: base.constants.slice(1) };
    expect(differingParameterIds(base, removed).has('c1')).toBe(true);
    const added = { ...base, constants: [...base.constants, { id: 'c3', name: 'New', value: 1 }] };
    expect(differingParameterIds(base, added).has('c3')).toBe(true);
  });

  test('slider overrides mark only values that actually moved', () => {
    // LiveParameterSliders passes every slider's value, seeded or not.
    const overrides = { c1: 0.1, c2: 9, s1: 100, 'ce::East': 3 };
    expect([...overriddenParameterIds(base, overrides)].sort()).toEqual(['c2', 'ce::East']);
  });

  test('labels are a Map of row id -> text, or null when there is nothing to say', () => {
    expect(labelParameters(new Set(['c1', 'c2']), 'Set by the Parameters slider')).toEqual(
      new Map([['c1', 'Set by the Parameters slider'], ['c2', 'Set by the Parameters slider']]),
    );
    expect(labelParameters(new Set(), 'x')).toBeNull();
    expect(labelParameters(null, 'x')).toBeNull();
  });
});
