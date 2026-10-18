import { describe, test, expect } from 'vitest';
import { computeSliderRange, groupSliderParams } from '../../src/ui/execute/sliderUtils.js';

describe('computeSliderRange', () => {
  test('uses explicit min/max when both are present and valid', () => {
    expect(computeSliderRange({ value: 5, min: 0, max: 10 })).toEqual({ min: 0, max: 10 });
  });

  test('reverts to fallback when min and max are equal', () => {
    const r = computeSliderRange({ value: 5, min: 5, max: 5 });
    expect(r.min).toBeLessThan(r.max);
  });

  test('fallback: positive value gives 50% above and below', () => {
    const r = computeSliderRange({ value: 100, min: null, max: null });
    expect(r.min).toBe(50);
    expect(r.max).toBe(150);
  });

  test('fallback: value of 0 gives range 0–10', () => {
    const r = computeSliderRange({ value: 0, min: null, max: null });
    expect(r.min).toBe(0);
    expect(r.max).toBe(10);
  });

  test('fallback: negative value mirrors around zero', () => {
    const r = computeSliderRange({ value: -100, min: null, max: null });
    expect(r.min).toBe(-150);
    expect(r.max).toBe(-50);
  });
});

describe('groupSliderParams', () => {
  const model = {
    subModels: [{ id: 'sm_a', name: 'Pathway' }, { id: 'sm_b', name: 'Options' }, { id: 'sm_empty', name: 'Empty' }],
    constants: [
      { id: 'c1', name: 'zeta', subModelId: 'sm_b' },
      { id: 'c2', name: 'Alpha', subModelId: 'sm_b' },
      { id: 'c3', name: 'loose' },
      { id: 'c4', name: 'beta', subModelId: 'sm_a' },
      { id: 'c5', name: 'gone', subModelId: 'sm_deleted' },
      { id: 'c6', name: 'rate', subModelId: 'sm_a' },
    ],
  };
  const params = model.constants.map(c => ({ id: c.id, baseId: c.id, name: c.name }));

  test('groups by sub-model in the model\'s sub-model order, A-Z within each group, unassigned last', () => {
    const groups = groupSliderParams(params, model);
    expect(groups.map(g => g.name)).toEqual(['Pathway', 'Options', 'Not in a sub-model']);
    expect(groups.map(g => g.items.map(p => p.name))).toEqual([['beta', 'rate'], ['Alpha', 'zeta'], ['gone', 'loose']]);
  });

  test('a model without sub-models gets one unnamed group, A-Z', () => {
    const groups = groupSliderParams(params, { constants: model.constants.map(({ subModelId, ...c }) => c) });
    expect(groups).toHaveLength(1);
    expect(groups[0].name).toBeNull();
    expect(groups[0].items.map(p => p.name)).toEqual(['Alpha', 'beta', 'gone', 'loose', 'rate', 'zeta']);
  });

  test('expanded subscript rows follow their base constant via baseId', () => {
    const groups = groupSliderParams([{ id: 'c4::x', baseId: 'c4', name: 'beta[x]' }], model);
    expect(groups.map(g => g.name)).toEqual(['Pathway']);
  });
});
