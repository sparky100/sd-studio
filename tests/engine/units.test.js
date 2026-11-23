import { describe, test, expect } from 'vitest';
import { parseUnitString, unitsEqual, formatUnit, inferUnits, UNKNOWN, canonicalTimeSymbol } from '../../src/engine/units.js';
import { parseEquation } from '../../src/engine/equations.js';

test('period sampling returns the input units rather than the calendar key units', () => {
  const ast = parseEquation('SAMPLE_ON_CHANGE(period, price, 100)', new Set(['period', 'price'])).ast;
  const inferred = inferUnits(ast, { period: {}, price: parseUnitString('GBP/MWh') });
  expect(inferred.unit).toEqual(parseUnitString('GBP/MWh'));
});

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

  test('SMOOTH3 passes through the input unit, same as DELAY3/SMOOTH', () => {
    const { unit } = inferUnits(ast('SMOOTH3(rate, 5)', ['rate']), { rate: { people: 1, month: -1 } });
    expect(unit).toEqual({ people: 1, month: -1 });
  });

  test('ROUND/INTEGER pass through the operand unit unchanged', () => {
    expect(inferUnits(ast('ROUND(a)', ['a']), { a: { people: 1 } }).unit).toEqual({ people: 1 });
    expect(inferUnits(ast('INTEGER(a)', ['a']), { a: { people: 1 } }).unit).toEqual({ people: 1 });
  });

  test('INITIAL passes through the operand unit unchanged', () => {
    const { unit } = inferUnits(ast('INITIAL(Population)', ['Population']), { Population: { people: 1 } });
    expect(unit).toEqual({ people: 1 });
  });

  test('PULSE_TRAIN takes its height arg\'s unit, like STEP/PULSE', () => {
    const { unit } = inferUnits(ast('PULSE_TRAIN(height, 5, 1, 10)', ['height']), { height: { widgets: 1 } });
    expect(unit).toEqual({ widgets: 1 });
  });

  test('XIDZ/ZIDZ carry the same numerator/denominator unit math as a bare \'/\' — not UNKNOWN just because they\'re function calls', () => {
    const scope = { Orders: { orders: 1 }, Capacity: { orders: 1, month: -1 } };
    const bare = inferUnits(ast('Orders / Capacity', ['Orders', 'Capacity']), scope).unit;
    const xidz = inferUnits(ast('XIDZ(Orders, Capacity, 0)', ['Orders', 'Capacity']), scope).unit;
    const zidz = inferUnits(ast('ZIDZ(Orders, Capacity)', ['Orders', 'Capacity']), scope).unit;
    expect(xidz).toEqual(bare);
    expect(zidz).toEqual(bare);
  });

  // Regression: the equation editor's Insert Function menu inserts
  // "IF_THEN_ELSE()" with the caret inside the parens, and every matching-arg
  // function passes through a half-typed state. Reading a missing argument
  // used to call unitsEqual(undefined, …) -> Object.keys(undefined), throwing
  // out of validateModel and unmounting the app. A malformed call is the
  // parser's business; unit inference must return UNKNOWN and carry on.
  test('a call with a missing argument returns UNKNOWN instead of throwing', () => {
    const scope = { a: { people: 1 }, b: { month: 1 } };
    for (const expr of [
      'IF_THEN_ELSE()', 'IF_THEN_ELSE(a)', 'IF_THEN_ELSE(a, b)',
      'MAX()', 'MAX(a)', 'MIN(a)', 'NORMAL(a)', 'UNIFORM(a)',
      'XIDZ(a)', 'ZIDZ(a)',
    ]) {
      const { unit, mismatches } = inferUnits(ast(expr, ['a', 'b']), scope);
      expect(unit, expr).toBe(UNKNOWN);
      expect(mismatches, expr).toEqual([]);
    }
  });

  test('SQRT/EXP/LN/LOG/SIN/COS/TAN/MODULO are UNKNOWN — too complex to derive safely, matching RAMP', () => {
    for (const fn of ['SQRT', 'EXP', 'LN', 'LOG', 'SIN', 'COS', 'TAN']) {
      expect(inferUnits(ast(`${fn}(a)`, ['a']), { a: { people: 1 } }).unit).toBe(UNKNOWN);
    }
    expect(inferUnits(ast('MODULO(a, b)', ['a', 'b']), { a: { people: 1 }, b: { people: 1 } }).unit).toBe(UNKNOWN);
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

// 3H (FN-10): synonym canonicalisation + the flow-vs-stock/time invariant.
describe('unit synonyms & canonicalisation (3H)', () => {
  test('case and plural spellings compare equal', () => {
    expect(unitsEqual(parseUnitString('People/Weeks'), parseUnitString('people/week'))).toBe(true);
    expect(unitsEqual(parseUnitString('person'), parseUnitString('people'))).toBe(true);
    expect(unitsEqual(parseUnitString('Years'), parseUnitString('year'))).toBe(true);
  });

  test('dimensionless conventions all mean "no unit"', () => {
    expect(parseUnitString('dmnl')).toEqual({});
    expect(parseUnitString('dimensionless')).toEqual({});
    expect(parseUnitString('unitless')).toEqual({});
    expect(parseUnitString('1')).toEqual({});
    expect(unitsEqual(parseUnitString('dmnl'), parseUnitString('1'))).toBe(true);
  });

  test('synonyms canonicalise inside compound units', () => {
    expect(unitsEqual(parseUnitString('Persons/Months'), parseUnitString('people/month'))).toBe(true);
  });

  test('genuinely different units still differ', () => {
    expect(unitsEqual(parseUnitString('people/week'), parseUnitString('people/month'))).toBe(false);
  });

  test('canonicalTimeSymbol maps the run-settings spellings and rejects unitless', () => {
    expect(canonicalTimeSymbol('weeks')).toBe('week');
    expect(canonicalTimeSymbol('months')).toBe('month');
    expect(canonicalTimeSymbol('unitless')).toBeNull();
    expect(canonicalTimeSymbol('')).toBeNull();
    expect(canonicalTimeSymbol(undefined)).toBeNull();
  });
});
