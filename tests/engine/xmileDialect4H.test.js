import { describe, test, expect } from 'vitest';
import { translateXmileEquation, translateEquationWithTables } from '../../src/engine/xmileDialect.js';

// 4H (FN-20): the two "deferral pickups" — RANDOM UNIFORM/NORMAL remapping
// and WITH LOOKUP table synthesis — that xmileDialect.js's own header
// previously called out as explicitly not attempted.

describe('RANDOM UNIFORM/NORMAL remapping', () => {
  test('RANDOM UNIFORM(min, max, seed) becomes UNIFORM(min, max), seed dropped with a warning', () => {
    const warnings = [];
    expect(translateXmileEquation('RANDOM UNIFORM(0, 10, 42)', warnings, 'Vensim')).toBe('UNIFORM(0, 10)');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/seed/i);
  });

  test('RANDOM NORMAL(min, max, mean, stdev, seed) becomes NORMAL(mean, stdev), clamp and seed both dropped with a warning', () => {
    const warnings = [];
    expect(translateXmileEquation('RANDOM NORMAL(0, 100, 50, 5, 42)', warnings, 'Vensim')).toBe('NORMAL(50, 5)');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/clamp/i);
  });

  test('works nested inside a larger arithmetic expression', () => {
    const warnings = [];
    expect(translateXmileEquation('a + RANDOM UNIFORM(1, 2, 3) * 2', warnings, 'Vensim')).toBe('(a + (UNIFORM(1, 2) * 2))');
  });

  test('an unsupported RANDOM family (e.g. POISSON) is left unchanged with a warning, never guessed', () => {
    const warnings = [];
    const original = 'RANDOM POISSON(5, 42)';
    expect(translateXmileEquation(original, warnings, 'Vensim')).toBe(original);
    expect(warnings).toHaveLength(1);
  });

  test('a wrong argument count for RANDOM UNIFORM is left unchanged with a warning, not mis-mapped', () => {
    const warnings = [];
    const original = 'RANDOM UNIFORM(0, 10)'; // missing the seed arg
    expect(translateXmileEquation(original, warnings, 'Vensim')).toBe(original);
    expect(warnings).toHaveLength(1);
  });

  test('a bare variable literally named RANDOM (not followed by UNIFORM/NORMAL) is untouched', () => {
    const warnings = [];
    expect(translateXmileEquation('RANDOM + 1', warnings, 'Vensim')).toBe('RANDOM + 1');
    expect(warnings).toHaveLength(0);
  });
});

describe('translateEquationWithTables — WITH LOOKUP synthesis', () => {
  function names() {
    let n = 0;
    return () => `LookupTable${++n}`;
  }

  test('synthesizes a table and rewrites the equation to LOOKUP(tableName, input)', () => {
    const warnings = [];
    const { text, tables } = translateEquationWithTables('WITH LOOKUP(Input, ((0,0),(1,5),(2,8)))', warnings, 'Vensim', names());
    expect(text).toBe('LOOKUP(LookupTable1, Input)');
    expect(tables).toEqual([{ name: 'LookupTable1', xyData: [{ x: 0, y: 0 }, { x: 1, y: 5 }, { x: 2, y: 8 }] }]);
    expect(warnings).toEqual([]);
  });

  test('handles negative x/y values in the pair list', () => {
    const warnings = [];
    const { tables } = translateEquationWithTables('WITH LOOKUP(x, ((-1,-2),(0,0),(1,2)))', warnings, 'Vensim', names());
    expect(tables[0].xyData).toEqual([{ x: -1, y: -2 }, { x: 0, y: 0 }, { x: 1, y: 2 }]);
  });

  test('works nested inside a larger expression, input can itself be an expression', () => {
    const warnings = [];
    const { text, tables } = translateEquationWithTables('a + WITH LOOKUP(x * 2, ((0,0),(1,1))) * 3', warnings, 'Vensim', names());
    expect(text).toBe('(a + (LOOKUP(LookupTable1, (x * 2)) * 3))');
    expect(tables).toHaveLength(1);
  });

  test('two WITH LOOKUP calls in one equation each get their own synthesized table', () => {
    const warnings = [];
    const { tables } = translateEquationWithTables('WITH LOOKUP(a, ((0,0),(1,1))) + WITH LOOKUP(b, ((0,0),(1,2)))', warnings, 'Vensim', names());
    expect(tables).toHaveLength(2);
    expect(tables[0].name).not.toBe(tables[1].name);
  });

  test('an equation with no WITH LOOKUP at all returns an empty tables array', () => {
    const warnings = [];
    const { text, tables } = translateEquationWithTables('a + b', warnings, 'Vensim', names());
    expect(text).toBe('a + b');
    expect(tables).toEqual([]);
  });

  test('other dialect transforms (IF/THEN/ELSE) still apply alongside WITH LOOKUP in the same call', () => {
    const warnings = [];
    const { text, tables } = translateEquationWithTables('IF a > 0 THEN WITH LOOKUP(a, ((0,0),(1,1))) ELSE 0', warnings, 'Vensim', names());
    expect(text).toBe('IF_THEN_ELSE((a > 0), LOOKUP(LookupTable1, a), 0)');
    expect(tables).toHaveLength(1);
  });

  test('ordinary translateXmileEquation still leaves WITH LOOKUP completely untouched (opt-in only)', () => {
    const warnings = [];
    const original = 'WITH LOOKUP(Input, ((0,0),(1,5)))';
    expect(translateXmileEquation(original, warnings, 'Vensim')).toBe(original);
    expect(warnings).toHaveLength(1);
  });

  test('a malformed pair list is left unchanged with a warning, not a crash', () => {
    const warnings = [];
    const original = 'WITH LOOKUP(x, (0,0))'; // missing the inner pair parens
    const { text, tables } = translateEquationWithTables(original, warnings, 'Vensim', names());
    expect(text).toBe(original);
    expect(tables).toEqual([]);
    expect(warnings).toHaveLength(1);
  });
});
