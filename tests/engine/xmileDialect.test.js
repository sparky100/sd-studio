import { describe, test, expect } from 'vitest';
import { translateXmileEquation } from '../../src/engine/xmileDialect.js';
import { parseEquation } from '../../src/engine/equations.js';

// Every "successfully translated" assertion below also re-parses the result
// through Loop's OWN real parser (not just checks the string) — the whole
// point of this translator is to produce equation text Loop's actual
// grammar accepts, not merely plausible-looking text.
function expectValidLoopSyntax(text, names = new Set()) {
  const r = parseEquation(text, names);
  expect(r.ok, r.ok ? '' : `expected valid Loop syntax, got: ${r.error}`).toBe(true);
  return r;
}

describe('translateXmileEquation — no-op guarantee', () => {
  test('plain arithmetic with no dialect markers returns the exact original text', () => {
    const warnings = [];
    const src = 'Population * rate / 100';
    expect(translateXmileEquation(src, warnings)).toBe(src);
    expect(warnings).toEqual([]);
  });

  test('already-canonical Loop syntax (a Loop-exported-then-reimported equation) is a byte-identical no-op', () => {
    const warnings = [];
    const src = 'IF_THEN_ELSE(Population > 100, MAX(0, rate), 0)';
    expect(translateXmileEquation(src, warnings)).toBe(src);
    expect(warnings).toEqual([]);
  });

  test('a quoted multi-word name with no other dialect markers is unchanged', () => {
    const warnings = [];
    const src = '"Growth Rate" * 2';
    expect(translateXmileEquation(src, warnings)).toBe(src);
    expect(warnings).toEqual([]);
  });

  test('empty/blank equation text passes through unchanged, not an error', () => {
    const warnings = [];
    expect(translateXmileEquation('', warnings)).toBe('');
    expect(translateXmileEquation('   ', warnings)).toBe('   ');
    expect(warnings).toEqual([]);
  });
});

describe('translateXmileEquation — IF...THEN...ELSE infix', () => {
  test('a simple IF/THEN/ELSE becomes IF_THEN_ELSE(...)', () => {
    const warnings = [];
    const out = translateXmileEquation('IF Time > 10 THEN 5 ELSE 0', warnings);
    expectValidLoopSyntax(out, new Set());
    expect(out).toContain('IF_THEN_ELSE');
    expect(warnings).toEqual([]);
  });

  test('is case-insensitive on the IF/THEN/ELSE keywords themselves', () => {
    const warnings = [];
    const out = translateXmileEquation('if Time > 10 then 5 else 0', warnings);
    expectValidLoopSyntax(out);
    expect(out).toContain('IF_THEN_ELSE');
  });

  test('nested IF/THEN/ELSE (a THEN or ELSE branch is itself an IF/THEN/ELSE) translates correctly, preserving nesting', () => {
    const warnings = [];
    const out = translateXmileEquation('IF Time > 20 THEN 10 ELSE IF Time > 10 THEN 5 ELSE 0', warnings);
    const r = expectValidLoopSyntax(out, new Set(['Time']));
    // Structural check: outer call's 3rd arg is itself an IF_THEN_ELSE call.
    expect(r.ast.type).toBe('Call');
    expect(r.ast.name).toBe('IF_THEN_ELSE');
    expect(r.ast.args[2].type).toBe('Call');
    expect(r.ast.args[2].name).toBe('IF_THEN_ELSE');
  });

  test('the condition can itself contain AND/OR/comparisons', () => {
    const warnings = [];
    const out = translateXmileEquation('IF Time > 5 :AND: Time < 10 THEN 1 ELSE 0', warnings);
    expectValidLoopSyntax(out);
    expect(out).toContain('AND');
  });

  test('IF/THEN/ELSE nested inside arithmetic (as an operand, not the whole equation)', () => {
    const warnings = [];
    const out = translateXmileEquation('(IF Time > 5 THEN 1 ELSE 0) * rate', warnings);
    expectValidLoopSyntax(out, new Set(['rate']));
  });

  test('a variable literally named "If" is NOT treated as the keyword when it is not followed by a THEN', () => {
    const warnings = [];
    const out = translateXmileEquation('If * 2', warnings);
    // No valid THEN follows -- this degrades to a warning + unchanged text,
    // the documented safe failure mode for this rare edge case, rather than
    // guessing at what the user meant.
    expect(out).toBe('If * 2');
    expect(warnings.length).toBe(1);
  });
});

describe('translateXmileEquation — :AND:/:OR:/:NOT: rewriting', () => {
  test('rewrites all three to Loop\'s bare keyword operators', () => {
    const warnings = [];
    const out = translateXmileEquation('A :AND: B :OR: :NOT: C', warnings);
    expectValidLoopSyntax(out, new Set(['A', 'B', 'C']));
    expect(out).not.toContain(':');
    expect(out).toMatch(/\bAND\b/);
    expect(out).toMatch(/\bOR\b/);
    expect(out).toMatch(/\bNOT\b/);
  });

  test('an unrecognised colon-wrapped token warns and leaves the equation unchanged', () => {
    const warnings = [];
    const src = 'A :XOR: B';
    const out = translateXmileEquation(src, warnings);
    expect(out).toBe(src);
    expect(warnings.length).toBe(1);
    expect(warnings[0]).toMatch(/Could not translate/);
  });
});

describe('translateXmileEquation — function-name case normalization', () => {
  test('a lowercase built-in function name is normalized to Loop\'s canonical uppercase', () => {
    const warnings = [];
    const out = translateXmileEquation('sqrt(Area)', warnings);
    expectValidLoopSyntax(out, new Set(['Area']));
    expect(out).toBe('SQRT(Area)');
  });

  test('mixed-case DELAY1/SMOOTH3 normalize correctly', () => {
    const warnings = [];
    expect(translateXmileEquation('Delay1(Orders, 4)', [])).toBe('DELAY1(Orders, 4)');
    expect(translateXmileEquation('Smooth3(Demand, 3)', [])).toBe('SMOOTH3(Demand, 3)');
  });

  test('an ordinary VARIABLE name is never case-folded, only known built-ins', () => {
    const warnings = [];
    const out = translateXmileEquation('mixedCaseVar * 2', warnings);
    expect(out).toBe('mixedCaseVar * 2'); // unchanged -- not a known function
    expect(warnings).toEqual([]);
  });

  test('lowercase "time"/"date" normalize to Loop\'s uppercase TIME/DATE', () => {
    const warnings = [];
    const out = translateXmileEquation('time * 2', warnings);
    // Re-serializing (triggered by the case-fold) deliberately over-
    // parenthesizes — see xmileDialect.js's serializer doc comment — so
    // this checks the normalization happened and the result is still valid
    // Loop syntax, not exact string equality against a minimally-
    // parenthesized form.
    expect(out).toContain('TIME');
    expect(out).not.toMatch(/\btime\b/);
    expectValidLoopSyntax(out);
  });
});

describe('translateXmileEquation — PULSE argument remapping', () => {
  test('Vensim 2-argument PULSE(start, duration) is remapped to Loop\'s 3-argument form with implicit height 1, and warns about the assumption', () => {
    const warnings = [];
    const out = translateXmileEquation('PULSE(5, 2)', warnings, 'Ventana Systems (Vensim)');
    expectValidLoopSyntax(out);
    expect(out).toBe('PULSE(1, 5, 2)');
    expect(warnings.length).toBe(1);
    expect(warnings[0]).toMatch(/assumed Vensim/i);
  });

  test('an already-3-argument PULSE is left untouched, no warning, regardless of vendor', () => {
    const warnings = [];
    const out = translateXmileEquation('PULSE(10, 5, 1)', warnings, 'Ventana Systems (Vensim)');
    expect(out).toBe('PULSE(10, 5, 1)');
    expect(warnings).toEqual([]);
  });

  test('a 2-argument PULSE from an unrecognised or absent vendor is left unchanged and warns, rather than guessing', () => {
    const warnings = [];
    const out = translateXmileEquation('PULSE(5, 2)', warnings, 'isee systems (Stella)');
    expect(out).toBe('PULSE(5, 2)');
    expect(warnings.length).toBe(1);
    expect(warnings[0]).toMatch(/isn't one this importer has a confident mapping/);
  });

  test('a 2-argument PULSE with no vendor declared at all also warns and leaves it unchanged', () => {
    const warnings = [];
    const out = translateXmileEquation('PULSE(5, 2)', warnings, undefined);
    expect(out).toBe('PULSE(5, 2)');
    expect(warnings.length).toBe(1);
  });
});

describe('translateXmileEquation — untranslatable constructs warn, never throw', () => {
  test('a genuinely unparseable fragment returns the original text with a warning, not an exception', () => {
    const warnings = [];
    const src = 'IF Time > 5 THEN'; // truncated -- no ELSE
    expect(() => translateXmileEquation(src, warnings)).not.toThrow();
    expect(translateXmileEquation(src, [])).toBe(src);
  });

  test('WITH LOOKUP (explicitly out of scope) is left unchanged with a warning, not silently dropped', () => {
    const warnings = [];
    const src = 'WITH LOOKUP(Price, ((0,0),(10,5)))';
    const out = translateXmileEquation(src, warnings);
    expect(out).toBe(src);
    expect(warnings.length).toBe(1);
  });
});

describe('translateXmileEquation — numeric literal formatting', () => {
  test('an ordinary number is never rewritten just for appearing inside a transformed equation', () => {
    const out = translateXmileEquation('IF Time > 5 THEN 3.14 ELSE 0', []);
    expect(out).toContain('3.14');
  });

  test('a value that would stringify in scientific notation is expanded to plain decimal (Loop\'s tokenizer has no "e" exponent support)', () => {
    const out = translateXmileEquation('IF Time > 0.0000001 THEN 1 ELSE 0', []);
    expect(out).not.toMatch(/[0-9]e[-+]?[0-9]/i);
    expectValidLoopSyntax(out);
  });

  // Regression: a bare source literal ALREADY WRITTEN in exponent notation
  // (e.g. an XMILE file exported with "1e-7") must be expanded even when
  // NOTHING else in the equation needs translating — this tokenizer reads
  // 'e' notation (so it can parse such a source value at all), but the
  // source text itself is not valid Loop syntax as given, regardless of
  // whether re-serializing it happens to print back identically. Without
  // this, the "nothing transformed -> return the original text unchanged"
  // fast path would return the untranslatable "1e-7" verbatim, which Loop's
  // OWN tokenizer (no exponent support) would then silently mis-tokenize.
  test('a bare literal already written in exponent notation in the SOURCE is still expanded, even with nothing else to translate', () => {
    const out = translateXmileEquation('1e-7', []);
    expect(out).not.toMatch(/e/i);
    expectValidLoopSyntax(out);
    expect(Number(out)).toBeCloseTo(1e-7, 12);
  });

  test('a very large exponent-notation source literal expands to a full integer, not scientific notation', () => {
    const out = translateXmileEquation('1e21 * Population', [], undefined);
    expect(out).not.toMatch(/e/i);
    expectValidLoopSyntax(out, new Set(['Population']));
  });
});

describe('translateXmileEquation — bracket/indexed references pass through structurally', () => {
  test('Var[Element] syntax (shared between Loop and the dialect) round-trips through a forced translation', () => {
    // Force a transform via an unrelated IF so the serializer path actually runs.
    const out = translateXmileEquation('IF Stock[East] > 0 THEN 1 ELSE 0', []);
    expectValidLoopSyntax(out, new Set(['Stock']));
    expect(out).toContain('Stock[East]');
  });
});
