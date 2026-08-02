import { describe, test, expect } from 'vitest';
import { computeDefaultHiddenKeys } from '../../src/ui/execute/resultsSeries.js';

const seriesList = [
  { key: 's1', id: 's1' }, { key: 'f1', id: 'f1' }, { key: 'a1', id: 'a1' },
  { key: 'sub::east', id: 'sub' }, { key: 'sub::west', id: 'sub' },
];

describe('computeDefaultHiddenKeys', () => {
  test('hides every series whose id is not in outputVariables', () => {
    const hidden = computeDefaultHiddenKeys(seriesList, ['s1']);
    expect(hidden).toEqual(new Set(['f1', 'a1', 'sub::east', 'sub::west']));
  });

  test('keeps every element of a subscripted variable together when its id is in outputVariables', () => {
    const hidden = computeDefaultHiddenKeys(seriesList, ['sub']);
    expect(hidden.has('sub::east')).toBe(false);
    expect(hidden.has('sub::west')).toBe(false);
    expect(hidden.has('s1')).toBe(true);
  });

  test('falls back to nothing hidden when outputVariables is absent', () => {
    expect(computeDefaultHiddenKeys(seriesList, undefined)).toEqual(new Set());
  });

  test('falls back to nothing hidden when outputVariables is empty', () => {
    expect(computeDefaultHiddenKeys(seriesList, [])).toEqual(new Set());
  });
});
