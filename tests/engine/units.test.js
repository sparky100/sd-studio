import { describe, test, expect } from 'vitest';
import { parseUnitString, unitsEqual, formatUnit, inferUnits, UNKNOWN } from '../../src/engine/units.js';
import { parseEquation } from '../../src/engine/equations.js';

describe('parseUnitString', () => {
  test('a single symbol', () => {
    expect(parseUnitString('people')).toEqual({ people: 1 });
  });

  test('a ratio "people/month"', () => {
    expect(parseUnitString('people/month')).toEqual({ people: 1, month: -1 });
  });

  test('"1/year" — bare 1 is dimensionless', () => {
    expect(parseUnitString('1/year')).toEqual({ year: -1 });
  });

  test('grouped denominator "1/(animals*time)"', () => {
    expect(parseUnitString('1/(animals*time)')).toEqual({ animals: -1, time: -1 });
  });

  test('exponent "people^2"', () => {
    expect(parseUnitString('people^2')).toEqual({ people: 2 });
  });

  test('blank or whitespace-only returns UNKNOWN', () => {
    expect(parseUnitString('')).toBe(UNKNOWN);
    expect(parseUnitString('   ')).toBe(UNKNOWN);
    expect(parseUnitString(undefined)).toBe(UNKNOWN);
  });

  test('unparseable text returns UNKNOWN, never throws', () => {
    expect(() => parseUnitString('!!! not units')).not.toThrow();
    expect(parseUnitString('!!! not units')).toBe(UNKNOWN);
  });

  test('same dimension cancels out to dimensionless', () => {
    expect(parseUnitString('month/month')).toEqual({});
  });
});

describe('unitsEqual', () => {
  test('identical maps are equal', () => {
    expect(unitsEqual({ people: 1 }, { people: 1 })).toBe(true);
  });

  test('different exponents are not equal', () => {
    expect(unitsEqual({ people: 1 }, { people: 2 })).toBe(false);
  });

  test('different symbols are not equal', () => {
    expect(unitsEqual({ people: 1 }, { month: 1 })).toBe(false);
  });

  test('UNKNOWN never registers as unequal (can\'t compare)', () => {
    expect(unitsEqual(UNKNOWN, { people: 1 })).toBe(true);
    expect(unitsEqual({ people: 1 }, UNKNOWN)).toBe(true);
  });
});

describe('formatUnit', () => {
  test('empty map formats as dimensionless', () => { expect(formatUnit({})).toBe('dimensionless'); });
  test('UNKNOWN formats as "?"', () => { expect(formatUnit(UNKNOWN)).toBe('?'); });
  test('exponent 1 omits the caret', () => { expect(formatUnit({ people: 1 })).toBe('people'); });
  test('non-1 exponent is shown', () => { expect(formatUnit({ people: -1 })).toBe('people^-1'); });
});

function ast(expr, names) { return parseEquation(expr, new Set(names)).ast; }

describe('inferUnits', () => {
  test('a bare variable reference resolves from unitScope', () => {
    const { unit, mismatches } = inferUnits(ast('Population', ['Population']), { Population: { people: 1 } });
    expect(unit).toEqual({ people: 1 });
    expect(mismatches).toEqual([]);
  });

  test('multiplication combines units', () => {
    const { unit } = inferUnits(ast('rate * Population', ['rate', 'Population']), { rate: { year: -1 }, Population: { people: 1 } });
    expect(unit).toEqual({ people: 1, year: -1 });
  });

  test('division subtracts exponents', () => {
    const { unit } = inferUnits(ast('Population / area', ['Population', 'area']), { Population: { people: 1 }, area: { km: 2 } });
    expect(unit).toEqual({ people: 1, km: -2 });
  });

  test('addition of matching units is fine, no mismatch', () => {
    const { unit, mismatches } = inferUnits(ast('a + b', ['a', 'b']), { a: { people: 1 }, b: { people: 1 } });
    expect(unit).toEqual({ people: 1 });
    expect(mismatches).toEqual([]);
  });

  test('addition of mismatched units is flagged', () => {
    const { mismatches } = inferUnits(ast('Population + rate', ['Population', 'rate']), { Population: { people: 1 }, rate: { people: 1, month: -1 } });
    expect(mismatches).toHaveLength(1);
    expect(mismatches[0].op).toBe('+');
  });

  test('a variable with UNKNOWN units never triggers a mismatch', () => {
    const { unit, mismatches } = inferUnits(ast('Population + rate', ['Population', 'rate']), { Population: { people: 1 }, rate: UNKNOWN });
    expect(mismatches).toEqual([]);
    expect(unit).toEqual({ people: 1 }); // falls back to the known side
  });

  test('MAX/MIN require matching units', () => {
    const { mismatches } = inferUnits(ast('MAX(a, b)', ['a', 'b']), { a: { people: 1 }, b: { month: 1 } });
    expect(mismatches).toHaveLength(1);
  });

  test('MAX(0, rate) — a bare literal clamp bound is never flagged (the ubiquitous "floor at zero" idiom)', () => {
    const { unit, mismatches } = inferUnits(ast('MAX(0, rate)', ['rate']), { rate: { people: 1, week: -1 } });
    expect(mismatches).toEqual([]);
    expect(unit).toEqual({ people: 1, week: -1 }); // takes the real (non-literal) side's unit
  });

  test('MIN(Capacity, 100) — a literal on either side is exempt, not just the first arg', () => {
    const { mismatches } = inferUnits(ast('MIN(Capacity, 100)', ['Capacity']), { Capacity: { units: 1, week: -1 } });
    expect(mismatches).toEqual([]);
  });

  test('two genuinely different non-literal units inside MAX are still flagged', () => {
    const { mismatches } = inferUnits(ast('MAX(a, b)', ['a', 'b']), { a: { people: 1 }, b: { people: 1, month: -1 } });
    expect(mismatches).toHaveLength(1);
  });

  test('ABS passes through the operand unit unchanged', () => {
    const { unit } = inferUnits(ast('ABS(a)', ['a']), { a: { people: 1 } });
    expect(unit).toEqual({ people: 1 });
  });

  test('DELAY1 passes through the input unit, ignoring the time-constant arg\'s (dimensionless) unit', () => {
    const { unit, mismatches } = inferUnits(ast('DELAY1(rate, 5)', ['rate']), { rate: { people: 1, month: -1 } });
    expect(unit).toEqual({ people: 1, month: -1 });
    expect(mismatches).toEqual([]);
  });

  test('a constant exponent scales the unit map', () => {
    const { unit } = inferUnits(ast('area ^ 2', ['area']), { area: { km: 1 } });
    expect(unit).toEqual({ km: 2 });
  });

  test('TIME has no unit — never flagged, never guessed', () => {
    const { unit, mismatches } = inferUnits(ast('TIME * rate', ['rate']), { rate: { people: 1 } });
    expect(unit).toBe(UNKNOWN);
    expect(mismatches).toEqual([]);
  });

  test('RAMP is not unit-checked — returns UNKNOWN rather than guessing', () => {
    const { unit } = inferUnits(ast('RAMP(a, b)', ['a', 'b']), { a: { people: 1 }, b: {} });
    expect(unit).toBe(UNKNOWN);
  });
});
