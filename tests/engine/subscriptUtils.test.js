import { describe, test, expect } from 'vitest';
import {
  getSubscripts, hasSubscripts, subscriptsEqual, subscriptsEqualOrdered,
  composeElementKey, elementsOfSubscripts,
} from '../../src/engine/subscriptUtils.js';

describe('getSubscripts', () => {
  test('normalizes the legacy singular `subscript` field to a 1-element array', () => {
    expect(getSubscripts({ subscript: 'region' })).toEqual(['region']);
  });

  test('prefers the plural `subscripts` field when present', () => {
    expect(getSubscripts({ subscripts: ['region', 'product'] })).toEqual(['region', 'product']);
  });

  test('returns [] for a scalar (non-subscripted) variable', () => {
    expect(getSubscripts({})).toEqual([]);
    expect(getSubscripts({ subscript: null, subscripts: [] })).toEqual([]);
  });

  test('handles undefined/null input without throwing', () => {
    expect(getSubscripts(undefined)).toEqual([]);
    expect(getSubscripts(null)).toEqual([]);
  });
});

describe('hasSubscripts', () => {
  test('true for either shape, false for scalar', () => {
    expect(hasSubscripts({ subscript: 'region' })).toBe(true);
    expect(hasSubscripts({ subscripts: ['region', 'product'] })).toBe(true);
    expect(hasSubscripts({})).toBe(false);
  });
});

describe('subscriptsEqual (order-insensitive — flow/stock connection check)', () => {
  test('same dimensions in the same order are equal', () => {
    expect(subscriptsEqual(['region', 'product'], ['region', 'product'])).toBe(true);
  });

  test('same dimensions in a DIFFERENT order are still equal', () => {
    expect(subscriptsEqual(['region', 'product'], ['product', 'region'])).toBe(true);
  });

  test('different dimension sets are not equal', () => {
    expect(subscriptsEqual(['region'], ['region', 'product'])).toBe(false);
    expect(subscriptsEqual(['region'], ['product'])).toBe(false);
  });

  test('two scalars ([] vs []) are equal', () => {
    expect(subscriptsEqual([], [])).toBe(true);
  });
});

describe('subscriptsEqualOrdered (order-sensitive — bare-reference resolution)', () => {
  test('same dimensions in the same order are equal', () => {
    expect(subscriptsEqualOrdered(['region', 'product'], ['region', 'product'])).toBe(true);
  });

  test('same dimensions in a DIFFERENT order are NOT equal (strict semantics)', () => {
    expect(subscriptsEqualOrdered(['region', 'product'], ['product', 'region'])).toBe(false);
  });

  test('different lengths are not equal', () => {
    expect(subscriptsEqualOrdered(['region'], ['region', 'product'])).toBe(false);
  });
});

describe('composeElementKey', () => {
  test('a single value has no pipe — byte-identical to the pre-multi-dim element name', () => {
    expect(composeElementKey(['East'])).toBe('East');
  });

  test('multiple values join with |', () => {
    expect(composeElementKey(['East', 'Widget'])).toBe('East|Widget');
  });
});

describe('elementsOfSubscripts', () => {
  const rangeById = {
    region: { elements: ['East', 'West'] },
    product: { elements: ['Widget', 'Gadget', 'Gizmo'] },
  };

  test('a single dimension returns the bare element names, unchanged from single-dim behavior', () => {
    expect(elementsOfSubscripts(['region'], rangeById)).toEqual(['East', 'West']);
  });

  test('two dimensions return the cartesian product as composite keys, first-dimension-outer', () => {
    expect(elementsOfSubscripts(['region', 'product'], rangeById)).toEqual([
      'East|Widget', 'East|Gadget', 'East|Gizmo',
      'West|Widget', 'West|Gadget', 'West|Gizmo',
    ]);
  });

  test('dimension order changes the composite key order (not just element order)', () => {
    expect(elementsOfSubscripts(['product', 'region'], rangeById)).toEqual([
      'Widget|East', 'Widget|West',
      'Gadget|East', 'Gadget|West',
      'Gizmo|East', 'Gizmo|West',
    ]);
  });

  test('a scalar (no dimensions) returns an empty array', () => {
    expect(elementsOfSubscripts([], rangeById)).toEqual([]);
  });
});
