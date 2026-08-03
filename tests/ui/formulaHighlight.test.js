import { describe, test, expect } from 'vitest';
import { tokenizeFormula, classifyFormulaSpans, formulaSpanColor } from '../../src/ui/shared/formulaHighlight.js';
import { PALETTES } from '../../src/ui/shared/ThemeContext.jsx';

const DARK = PALETTES.dark;

describe('tokenizeFormula', () => {
  test('splits a formula into numbers, identifiers, operators and punctuation', () => {
    const toks = tokenizeFormula('rate * 2.5 + MAX(a, b)');
    expect(toks.map(t => t.text)).toEqual(['rate', ' ', '*', ' ', '2.5', ' ', '+', ' ', 'MAX', '(', 'a', ',', ' ', 'b', ')']);
    expect(toks.map(t => t.type)).toEqual(['ident', 'space', 'operator', 'space', 'number', 'space', 'operator', 'space', 'ident', 'punct', 'ident', 'punct', 'space', 'ident', 'punct']);
  });

  test('scientific notation is one number token', () => {
    const toks = tokenizeFormula('1e-3 + 2E5');
    expect(toks.filter(t => t.type === 'number').map(t => t.text)).toEqual(['1e-3', '2E5']);
  });

  test('quoted identifiers are captured including their quotes', () => {
    const toks = tokenizeFormula('"carrying capacity"');
    expect(toks.map(t => t.type)).toEqual(['quoted']);
    expect(toks[0].text).toBe('"carrying capacity"');
  });

  test('unknown characters become unknown tokens instead of throwing', () => {
    const toks = tokenizeFormula('a # b');
    expect(toks.some(t => t.type === 'unknown' && t.text === '#')).toBe(true);
  });
});

describe('classifyFormulaSpans', () => {
  test('known variables read as var, functions as fn, anything else as unknown', () => {
    const spans = classifyFormulaSpans('Population + DELAY1(nope)', new Set(['Population']));
    expect(spans.find(s => s.text === 'Population').type).toBe('var');
    expect(spans.find(s => s.text === 'DELAY1').type).toBe('fn');
    expect(spans.find(s => s.text === 'nope').type).toBe('unknown');
  });

  test('quoted identifiers classify by the same variable set', () => {
    const spans = classifyFormulaSpans('"carrying capacity" + "not defined"', new Set(['carrying capacity']));
    expect(spans.find(s => s.text === '"carrying capacity"').type).toBe('var');
    expect(spans.find(s => s.text === '"not defined"').type).toBe('unknown');
  });
});

describe('formulaSpanColor', () => {
  test('unknown is danger, numbers are accent, operators/punct are muted', () => {
    expect(formulaSpanColor(DARK, 'unknown')).toBe(DARK.danger);
    expect(formulaSpanColor(DARK, 'number')).toBe(DARK.accent);
    expect(formulaSpanColor(DARK, 'operator')).toBe(DARK.textMuted);
    expect(formulaSpanColor(DARK, 'punct')).toBe(DARK.textMuted);
  });

  test('variables use the stock blue and functions the table purple from the theme', () => {
    expect(formulaSpanColor(DARK, 'var')).toBe(DARK.sdStock?.text || DARK.text);
    expect(formulaSpanColor(DARK, 'fn')).toBe(DARK.sdTable?.text || DARK.text);
  });
});
