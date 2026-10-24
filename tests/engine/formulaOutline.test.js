import { describe, test, expect } from 'vitest';
import {
  buildFormulaOutline,
  formulaSize,
  findRepeatedParts,
  outlineForFormula,
  outlineToText,
  overBudget,
  sizeWords,
  allVariableNames,
  displayName,
  FORMULA_BUDGET,
} from '../../src/engine/formulaOutline.js';
import { parseEquation } from '../../src/engine/equations.js';

// The segment mix from the supplier model, which appears twice in one
// formula: once as the multiplier, once as the denominator of the shape
// ratio. It is the thing a reader can least easily check by eye.
const SEGMENT_SUM = 'share_standard * kwh_standard + share_e7 * kwh_e7 + share_ev * kwh_ev';

const LONG_FORMULA = `((${SEGMENT_SUM}) * (capped_flag * (cap_unit + uplift / 10) * seg_cap_factor + (1 - capped_flag) * (cap_unit + fwd * retail_losses * (${SEGMENT_SUM}) / 10 - our_offer_discount)) / 100 + days_per_year / 100 * standing * seg_cap_factor) * (1 + dd_buffer)`;

const NAMES = new Set([
  'share_standard', 'kwh_standard', 'share_e7', 'kwh_e7', 'share_ev', 'kwh_ev',
  'capped_flag', 'cap_unit', 'uplift', 'seg_cap_factor', 'fwd', 'retail_losses',
  'our_offer_discount', 'days_per_year', 'standing', 'dd_buffer',
]);

function parse(text, names = NAMES) {
  return outlineForFormula(text, names);
}

function astOf(text, names) {
  const parsed = parseEquation(text, new Set(names));
  if (!parsed.ok) throw new Error(`test formula did not parse: ${parsed.error}`);
  return parsed.ast;
}

function walk(node, fn) {
  fn(node);
  for (const child of node.children || []) walk(child, fn);
}

function collect(node, predicate) {
  const out = [];
  walk(node, n => { if (predicate(n)) out.push(n); });
  return out;
}

describe('formulaSize', () => {
  test('counts references, distinct names, operators and depth', () => {
    const size = formulaSize(astOf('a * b + c * d', ['a', 'b', 'c', 'd']));
    expect(size.references).toBe(4);
    expect(size.distinctReferences).toBe(4);
    expect(size.operators).toBe(3);
    expect(size.depth).toBe(3);
  });

  test('counts a repeated name once as distinct but twice as a reference', () => {
    const size = formulaSize(astOf('a * a', ['a']));
    expect(size.references).toBe(2);
    expect(size.distinctReferences).toBe(1);
  });

  test('counts a function call and its arguments', () => {
    const size = formulaSize(astOf('SMOOTH(a, 5)', ['a']));
    expect(size.functions).toBe(1);
    expect(size.references).toBe(1);
  });
});

describe('overBudget and sizeWords', () => {
  test('a short formula is inside the budget', () => {
    expect(overBudget({ references: 3, depth: 2 }).over).toBe(false);
  });

  test('a long formula is over, with the reasons named', () => {
    const verdict = overBudget({ references: 20, depth: 6 });
    expect(verdict.over).toBe(true);
    expect(verdict.reasons).toEqual(['20 variables', '6 levels deep']);
  });

  test('the budget is 8 references and 3 levels deep', () => {
    expect(FORMULA_BUDGET).toEqual({ references: 8, depth: 3 });
  });

  test('sizeWords reads as a sentence', () => {
    expect(sizeWords({ references: 12, operators: 9, functions: 0, depth: 4 }))
      .toBe('12 variables · 9 operators · 4 levels deep');
    expect(sizeWords({ references: 1, operators: 1, functions: 1, depth: 2 }))
      .toBe('1 variable · 1 operator · 1 function call · 2 levels deep');
  });
});

describe('buildFormulaOutline', () => {
  test('a sum is read as its signed terms', () => {
    const { outline } = parse('a - b - c', new Set(['a', 'b', 'c']));
    expect(outline.kind).toBe('sum');
    expect(outline.label).toBe('sum of 3 terms');
    expect(outline.children.map(c => [c.text, c.sign])).toEqual([['a', '+'], ['b', '-'], ['c', '-']]);
  });

  test('a product is read as its factors, with division marked', () => {
    const { outline } = parse('a * b / c', new Set(['a', 'b', 'c']));
    expect(outline.kind).toBe('product');
    expect(outline.children.map(c => [c.text, c.op])).toEqual([['a', '×'], ['b', '×'], ['c', '÷']]);
  });

  // `a / (b / c)` is NOT `a ÷ b ÷ c` — the outline must not distribute a
  // division that cannot be distributed.
  test('a division by a division stays one factor', () => {
    const { outline } = parse('a / (b / c)', new Set(['a', 'b', 'c']));
    expect(outline.children).toHaveLength(2);
    expect(outline.children[1].op).toBe('÷');
    expect(outline.children[1].kind).toBe('product');
  });

  test('a division by a product does distribute, as two divided factors', () => {
    const { outline } = parse('a / (b * c)', new Set(['a', 'b', 'c']));
    expect(outline.children.map(c => c.op)).toEqual(['×', '÷', '÷']);
  });

  test('precedence is kept: only the multiplication nests', () => {
    const { outline } = parse('a + b * c', new Set(['a', 'b', 'c']));
    expect(outline.kind).toBe('sum');
    expect(outline.children[1].kind).toBe('product');
  });

  test('a parenthesised sum reads as flattened signed terms', () => {
    const { outline } = parse('a - (b + c)', new Set(['a', 'b', 'c']));
    expect(outline.children.map(c => [c.text, c.sign])).toEqual([['a', '+'], ['b', '-'], ['c', '-']]);
  });

  test('an indexed reference keeps its element', () => {
    const { outline } = parse('demand[East] * 2', new Set(['demand']));
    const leaf = outline.children[0];
    expect(leaf.kind).toBe('variable');
    expect(leaf.name).toBe('demand');
    expect(leaf.element).toBe('East');
    expect(leaf.text).toBe('demand[East]');
  });

  test('a quoted name keeps its quotes', () => {
    const { outline } = parse('"Base rate" * 2', new Set(['Base rate']));
    expect(outline.children[0].text).toBe('"Base rate"');
  });

  test('a function call is a block with its arguments', () => {
    const { outline } = parse('SMOOTH(a, 5)', new Set(['a']));
    expect(outline.kind).toBe('call');
    expect(outline.label).toBe('SMOOTH');
    expect(outline.children).toHaveLength(2);
  });

  test('IF_THEN_ELSE reads as if / then / else', () => {
    const { outline } = parse('IF_THEN_ELSE(a > 1, b, c)', new Set(['a', 'b', 'c']));
    expect(outline.kind).toBe('if');
    expect(outline.children.map(c => c.op)).toEqual(['if', 'then', 'else']);
  });

  test('a constant is a leaf', () => {
    const { outline } = parse('a * 10', new Set(['a']));
    expect(outline.children[1].kind).toBe('constant');
    expect(outline.children[1].text).toBe('10');
  });

  test('a unary minus is its own block', () => {
    const { outline } = parse('-a * b', new Set(['a', 'b']));
    expect(outline.kind).toBe('product');
    expect(outline.children[0].kind).toBe('unary');
  });

  // The one-line rendering must mean what the formula means: a sum inside a
  // product is parenthesised, or the text reads as a different formula.
  test('a one-line rendering keeps its parentheses where they change the meaning', () => {
    expect(parse('(a + b) * c', new Set(['a', 'b', 'c'])).outline.text).toBe('(a + b) * c');
    expect(parse('a - (b - c)', new Set(['a', 'b', 'c'])).outline.text).toBe('a - (b - c)');
    expect(parse('a / (b / c)', new Set(['a', 'b', 'c'])).outline.text).toBe('a / (b / c)');
    expect(parse('a + b * c', new Set(['a', 'b', 'c'])).outline.text).toBe('a + b * c');
    expect(parse('a * (b + c) * d', new Set(['a', 'b', 'c', 'd'])).outline.text).toBe('a * (b + c) * d');
  });

  test('the supplier formula reads as a product of two factors', () => {
    const { outline, ok } = parse(LONG_FORMULA);
    expect(ok).toBe(true);
    expect(outline.kind).toBe('product');
    expect(outline.children).toHaveLength(2);
    expect(outline.children[1].text).toBe('1 + dd_buffer');
  });

  test('the capped / uncapped branch is named', () => {
    const { outline } = parse(LONG_FORMULA);
    const branches = collect(outline, n => n.kind === 'eitherOr');
    expect(branches).toHaveLength(1);
    expect(branches[0].label).toBe('either/or on capped_flag');
    expect(branches[0].children.map(c => c.branch)).toEqual(['if capped_flag', 'otherwise']);
  });

  test('the depth cap truncates rather than expanding forever', () => {
    const tiny = { type: 'BinOp', op: '*', left: { type: 'Var', name: 'a' }, right: { type: 'Var', name: 'b' } };
    expect(buildFormulaOutline(tiny, { maxDepth: 0 }).truncated).toBe(true);
    expect(buildFormulaOutline(tiny, { maxDepth: 4 }).truncated).toBe(false);
  });
});

describe('findRepeatedParts', () => {
  test('the repeated segment mix is found, twice, with a letter', () => {
    const { repeats } = parse(LONG_FORMULA);
    expect(repeats.length).toBeGreaterThan(0);
    expect(repeats[0].letter).toBe('A');
    expect(repeats[0].count).toBe(2);
  });

  test('both copies carry the same badge', () => {
    const { outline } = parse(LONG_FORMULA);
    const marked = collect(outline, n => !!n.mark);
    expect(marked.length).toBeGreaterThanOrEqual(2);
    for (const node of marked) expect(node.mark.letter).toBe('A');
  });

  test('a trivial repeat is not marked', () => {
    const { repeats } = parse('x * y + x * y', new Set(['x', 'y']));
    expect(repeats).toEqual([]);
  });

  test('repeats are marked for at most three parts', () => {
    const sum = 'a + b + c + d + e + f';
    const text = `(${sum}) * (${sum}) * (${sum}) * (${sum})`;
    const { repeats } = parse(text, new Set(['a', 'b', 'c', 'd', 'e', 'f']));
    expect(repeats.length).toBeLessThanOrEqual(3);
  });

  test('repeats can be switched off for a caller that only wants the shape', () => {
    const result = outlineForFormula(LONG_FORMULA, NAMES, { repeats: false });
    expect(result.repeats).toEqual([]);
    expect(collect(result.outline, n => !!n.mark)).toEqual([]);
  });
});

describe('outlineForFormula', () => {
  test('a formula that does not parse returns the reason, not an empty tree', () => {
    const result = parse('a +', new Set(['a']));
    expect(result.ok).toBe(false);
    expect(result.outline).toBeNull();
    expect(typeof result.error).toBe('string');
    expect(result.error.length).toBeGreaterThan(0);
  });

  test('a name that is not in the model is the parser error it always was', () => {
    expect(parse('missing_name * 2', new Set(['a'])).ok).toBe(false);
  });

  test('the budget verdict comes with the outline', () => {
    expect(parse('a * 2', new Set(['a'])).budget.over).toBe(false);
    expect(parse(LONG_FORMULA).budget.over).toBe(true);
  });
});

describe('outlineToText', () => {
  test('a two-factor formula reads as two indented leaves', () => {
    const { outline } = parse('a * b', new Set(['a', 'b']));
    expect(outlineToText(outline).split('\n')).toEqual(['product of 2 factors — a * b', '  × a', '  × b']);
  });

  test('the same tree keeps its names and its repeat badge', () => {
    const { outline } = parse(LONG_FORMULA);
    const text = outlineToText(outline);
    expect(text).toContain('either/or on capped_flag');
    expect(text).toContain('capped_flag');
    expect(text).toContain('[A]');
    expect(text.split('\n').length).toBeGreaterThan(5);
  });
});

describe('allVariableNames and displayName', () => {
  test('caches one set per model object and includes TIME', () => {
    const model = { stocks: [{ name: 'Capacity' }], constants: [{ name: 'Base rate' }], experimentDefaults: {} };
    const first = allVariableNames(model);
    expect(first.has('Capacity')).toBe(true);
    expect(first.has('Base rate')).toBe(true);
    expect(first.has('TIME')).toBe(true);
    expect(first.has('DATE')).toBe(false);
    expect(allVariableNames(model)).toBe(first);
  });

  test('DATE is offered only when the model has a start date', () => {
    expect(allVariableNames({ experimentDefaults: { startDate: '2020-01-01' } }).has('DATE')).toBe(true);
  });

  test('a name that is not a bare identifier is quoted', () => {
    expect(displayName('Base rate')).toBe('"Base rate"');
    expect(displayName('Base_rate')).toBe('Base_rate');
  });
});
