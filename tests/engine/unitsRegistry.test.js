import { describe, test, expect } from 'vitest';
import {
  parseUnitString,
  unitsEqual,
  compareUnits,
  convertUnits,
  dimensionOf,
  scaleOf,
  formatUnitFactor,
  unitRegistryEntry,
  UNKNOWN,
} from '../../src/engine/units.js';

// ADR-038: the unit registry — dimensions and conversion factors.
//
// The point of the registry is that "people/month" and "people/year" are
// the same DIMENSION with a different SCALE, which is a different kind of
// problem from "people" and "GW", which are different dimensions
// altogether. Before the registry there was only one kind of message, and
// the first case read as if it were the second.

describe('the unit registry', () => {
  test('known symbols have an entry; unknown ones do not', () => {
    expect(unitRegistryEntry('people')).toBeTruthy();
    expect(unitRegistryEntry('week')).toBeTruthy();
    expect(unitRegistryEntry('flurble')).toBeNull();
  });

  test('an unregistered symbol poisons the whole dimension rather than being dropped', () => {
    // "people/thing" is not "people" — guessing that "thing" does not
    // exist would compare it as a bare count and hide a real difference.
    expect(dimensionOf(parseUnitString('people/thing'))).toBe(UNKNOWN);
    expect(dimensionOf(parseUnitString('people'))).not.toBe(UNKNOWN);
  });

  test('dimensionless expressions have an empty dimension', () => {
    expect(dimensionOf({})).toEqual({});
    expect(dimensionOf(parseUnitString('dmnl'))).toEqual({});
  });
});

describe('compareUnits', () => {
  test('identical units are equal', () => {
    expect(compareUnits(parseUnitString('people'), parseUnitString('people')).status).toBe('equal');
  });

  test('the same dimension on a different scale is a scale difference, with the factor', () => {
    const cmp = compareUnits(parseUnitString('people/month'), parseUnitString('people/year'));
    expect(cmp.status).toBe('scale');
    // A year is 12 months, so one people/month is 12 people/year.
    expect(cmp.factor).toBeCloseTo(12, 6);
  });

  test('different dimensions are incompatible', () => {
    expect(compareUnits(parseUnitString('people'), parseUnitString('GW')).status).toBe('incompatible');
    expect(compareUnits(parseUnitString('people'), parseUnitString('month')).status).toBe('incompatible');
  });

  test('power units of different magnitude are the same dimension', () => {
    const cmp = compareUnits(parseUnitString('GW'), parseUnitString('MW'));
    expect(cmp.status).toBe('scale');
    expect(cmp.factor).toBeCloseTo(1000, 6);
  });

  test('currencies are separate dimensions — adding dollars to pounds is not a scale error', () => {
    expect(compareUnits(parseUnitString('dollar'), parseUnitString('pound')).status).toBe('incompatible');
  });

  test('an unregistered symbol leaves the comparison unknown rather than wrong', () => {
    const cmp = compareUnits(parseUnitString('flurble'), parseUnitString('people'));
    expect(cmp.status).toBe('unknown');
  });

  test('an unknown expression on one side leaves the comparison unknown', () => {
    expect(compareUnits(UNKNOWN, parseUnitString('people')).status).toBe('unknown');
  });

  test('unitsEqual is unchanged — it stays a symbolic comparison', () => {
    // The registry adds a dimension layer; it does not redefine the
    // primitive the existing checks are built on.
    expect(unitsEqual(parseUnitString('people/week'), parseUnitString('people/month'))).toBe(false);
    expect(unitsEqual(parseUnitString('People/Weeks'), parseUnitString('people/week'))).toBe(true);
  });
});

describe('convertUnits', () => {
  test('converts a rate between time bases', () => {
    // 12 people/year is 1 people/month.
    const v = convertUnits(12, parseUnitString('people/year'), parseUnitString('people/month'));
    expect(v).toBeCloseTo(1, 9);
  });

  test('converts power between magnitudes', () => {
    expect(convertUnits(1, parseUnitString('GW'), parseUnitString('MW'))).toBeCloseTo(1000, 6);
    expect(convertUnits(2500, parseUnitString('MW'), parseUnitString('GW'))).toBeCloseTo(2.5, 6);
  });

  test('converts length and mass', () => {
    expect(convertUnits(1, parseUnitString('km'), parseUnitString('m'))).toBeCloseTo(1000, 6);
    expect(convertUnits(1, parseUnitString('tonne'), parseUnitString('kg'))).toBeCloseTo(1000, 6);
  });

  test('refuses to convert between different dimensions', () => {
    expect(convertUnits(1, parseUnitString('people'), parseUnitString('GW'))).toBeNull();
  });

  test('refuses to convert when a symbol is not in the registry', () => {
    expect(convertUnits(1, parseUnitString('flurble'), parseUnitString('people'))).toBeNull();
  });

  test('a conversion factor is the ratio of the two scales', () => {
    const from = scaleOf(parseUnitString('month'));
    const to = scaleOf(parseUnitString('year'));
    expect(from / to).toBeCloseTo(1 / 12, 9);
  });
});

describe('formatUnitFactor', () => {
  test('a whole number reads as a whole number', () => {
    expect(formatUnitFactor(12)).toBe('12');
  });

  test('a fraction reads as one over n', () => {
    expect(formatUnitFactor(1 / 12)).toBe('1/12');
  });

  test('one reads as one', () => {
    expect(formatUnitFactor(1)).toBe('1');
  });

  test('an unrounded value is trimmed to six significant figures', () => {
    expect(formatUnitFactor(0.123456789)).toBe('0.123457');
  });
});

// Review fixes (October 2026). One shared "count" dimension made people,
// cars and orders compare as EQUAL, silencing warnings the old symbolic
// check gave; and case-folding made MW equal to mW and read Mt (megatonnes)
// as a single tonne.
describe('counted nouns are each their own dimension', () => {
  const p = parseUnitString;
  test('people and cars are different dimensions', () => {
    expect(compareUnits(p('car/year'), p('people/year')).status).toBe('incompatible');
    expect(compareUnits(p('orders'), p('customer')).status).toBe('incompatible');
  });
  test('the same noun on a different time scale is still a factor, not an error', () => {
    const cmp = compareUnits(p('people/month'), p('people/year'));
    expect(cmp.status).toBe('scale');
    expect(formatUnitFactor(cmp.factor)).toBe('12');
  });
  test('person and people are the same thing', () => {
    expect(compareUnits(p('person'), p('People')).status).toBe('equal');
  });
});

describe('SI prefixes are case-sensitive', () => {
  const p = parseUnitString;
  test('a megawatt is not a milliwatt', () => {
    const cmp = compareUnits(p('MW'), p('mW'));
    expect(cmp.status).toBe('scale');
    expect(cmp.factor).toBeCloseTo(1e9);
  });
  test('lowercase mw still reads as megawatts, as typed casually', () => {
    expect(compareUnits(p('mw'), p('MW')).status).toBe('equal');
  });
  test('Mt is a megatonne — a million tonnes, not one', () => {
    const cmp = compareUnits(p('Mt'), p('tonne'));
    expect(cmp.status).toBe('scale');
    expect(cmp.factor).toBeCloseTo(1e6);
    expect(compareUnits(p('kt'), p('tonne')).factor).toBeCloseTo(1000);
    expect(compareUnits(p('Gt'), p('Mt')).factor).toBeCloseTo(1000);
  });
  test('an ambiguous lowercase "mt" is not guessed at', () => {
    expect(unitRegistryEntry('mt')).toBeNull();
    expect(compareUnits(p('mt'), p('tonne')).status).toBe('unknown');
  });
  test('other symbols are still case-folded', () => {
    expect(compareUnits(p('GW'), p('gw')).status).toBe('equal');
    expect(compareUnits(p('Year'), p('year')).status).toBe('equal');
  });
});
