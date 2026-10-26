import { describe, test, expect } from 'vitest';
import {
  shapeFindings, thinVariableFindings, descriptionCoverage, readabilityFindings, SHAPE_BUDGET,
} from '../../src/engine/formulaShape.js';
import { referenceModels } from '../../src/data/referenceModels.js';
import { promptExampleModel } from '../../src/data/promptExampleModel.js';

// A model with one auxiliary per entry, and the named constants they reference.
function modelWithEqs(eqs, constantNames = []) {
  return {
    stocks: [],
    flows: [],
    auxiliaries: Object.entries(eqs).map(([name, equation]) => ({
      id: `aux_${name}`, name, units: 'unit', equation,
    })),
    constants: constantNames.map(n => ({
      id: `co_${n}`, name: n, units: 'unit', value: 1, description: 'a constant',
    })),
  };
}

describe('shapeFindings — depth, not length', () => {
  test('a long flat sum is one block and passes', () => {
    const terms = Array.from({ length: 20 }, (_, i) => `t${i}`);
    const model = modelWithEqs({ total: terms.join(' + ') }, terms);
    expect(shapeFindings(model)).toEqual([]);
  });

  test('a long product chain is one block and passes', () => {
    const terms = Array.from({ length: 8 }, (_, i) => `t${i}`);
    const model = modelWithEqs({ revenue: terms.join(' * ') }, terms);
    expect(shapeFindings(model)).toEqual([]);
  });

  test('a sum inside a product inside a sum is a finding, with the block worth naming', () => {
    const model = modelWithEqs({ y: '(a + b) * (c + d * (e + f))' }, ['a', 'b', 'c', 'd', 'e', 'f']);
    const findings = shapeFindings(model);
    expect(findings).toHaveLength(1);
    const [f] = findings;
    expect(f.detail.depth).toBe(4);
    expect(f.detail.budget).toBe(SHAPE_BUDGET);
    // The block whose extraction flattens the formula — not the whole formula,
    // not the innermost `d * (e + f)`… it is the outer sum it sits in.
    expect(f.message).toContain('c + d * (e + f)');
    expect(f.detail.references).toBe(4);
    expect(f.dimension).toBe('readable');
    expect(f.scope.variableId).toBe('aux_y');
  });

  test('exactly at the budget is silent', () => {
    const model = modelWithEqs({ y: '(a + b) * (c + d * e)' }, ['a', 'b', 'c', 'd', 'e']);
    expect(shapeFindings(model)).toEqual([]);
  });

  test('the either/or idiom (flag × A + (1 − flag) × B) is not flagged', () => {
    const model = modelWithEqs({ blended: 'flag * a + (1 - flag) * b' }, ['flag', 'a', 'b']);
    expect(shapeFindings(model)).toEqual([]);
  });

  test('subscripted references are counted and do not crash', () => {
    const model = {
      stocks: [],
      flows: [],
      auxiliaries: [{ id: 'aux_rev', name: 'revenue', units: 'unit', equation: 'SUM(consumption) * price' }],
      constants: [
        { id: 'co_cons', name: 'consumption', units: 'unit', subscripts: ['region'], value: { East: 1, West: 2 } },
        { id: 'co_price', name: 'price', units: 'unit', value: 3 },
      ],
      subscriptRanges: [{ id: 'region', name: 'Region', elements: ['East', 'West'] }],
    };
    expect(shapeFindings(model)).toEqual([]);
  });

  test('an unparseable formula is left to the validator, and does not crash', () => {
    // The validator owns parse errors (E2/E3). Repeating them here, worded
    // differently, would be a second copy of the same problem.
    const model = modelWithEqs({ y: 'a + * b' }, ['a', 'b']);
    expect(shapeFindings(model)).toEqual([]);
  });

  test('flows are checked as well as auxiliaries, and stock initials are not', () => {
    const model = {
      stocks: [{ id: 'st', name: 'stock', units: 'unit', initialEquation: '(a + b) * (c + d * (e + f))' }],
      flows: [{ id: 'fl', name: 'flow', units: 'unit/month', equation: '(a + b) * (c + d * (e + f))' }],
      auxiliaries: [],
      constants: ['a', 'b', 'c', 'd', 'e', 'f'].map(n => ({ id: `co_${n}`, name: n, units: 'unit', value: 1 })),
    };
    expect(shapeFindings(model).map(f => f.scope.variableId)).toEqual(['fl']);
  });

  test('the prompt\'s own example model is silent, so it cannot teach a shape it warns about', () => {
    expect(shapeFindings(promptExampleModel)).toEqual([]);
  });

  test('the reference models and the prompt example are silent', () => {
    // Two reference models carry the canonical clamp — MAX(0, demand + gap/
    // adjustment_time) — which is four outline nodes deep but reads as one
    // line, because a function call wraps a value rather than nesting one
    // (see STRUCTURAL_KINDS). If this fails, the measure has started counting
    // punctuation as complexity.
    const flagged = [];
    for (const entry of [...referenceModels, { name: 'prompt example', model_json: promptExampleModel }]) {
      const model = entry.model_json || entry;
      for (const f of shapeFindings(model)) flagged.push(`${entry.name} › ${f.scope.variableName}`);
    }
    expect(flagged).toEqual([]);
  });

  test('the canonical SD clamp is not a finding, but a nested operator chain inside it is', () => {
    const clamp = modelWithEqs(
      { production: 'MAX(0, demand + (target - stock) / adjustment_time)' },
      ['demand', 'target', 'stock', 'adjustment_time'],
    );
    expect(shapeFindings(clamp)).toEqual([]);

    // Same clamp, one more alternation inside: sum → product → sum → product.
    const deep = modelWithEqs(
      { production: 'MAX(0, demand + (target - stock) / (adjustment_time * (1 + ramp * (a + b))))' },
      ['demand', 'target', 'stock', 'adjustment_time', 'ramp', 'a', 'b'],
    );
    expect(shapeFindings(deep)).toHaveLength(1);
  });
});

describe('thinVariableFindings — aliases that restate', () => {
  const aux = (equation, extra = {}) => ({
    stocks: [],
    flows: [],
    auxiliaries: [{ id: 'aux_effective_price', name: 'effective_price', units: 'unit', equation, ...extra }],
    constants: [
      { id: 'co_price', name: 'price', units: 'unit', value: 1 },
      { id: 'co_cost', name: 'cost', units: 'unit', value: 1 },
    ],
  });

  test('an undescribed pass-through is a finding', () => {
    const findings = thinVariableFindings(aux('price'));
    expect(findings).toHaveLength(1);
    expect(findings[0].message).toContain("effective_price only restates 'price'");
    expect(findings[0].detail.target).toBe('price');
  });

  test('a described alias is a named concept, not noise', () => {
    expect(thinVariableFindings(aux('price', { description: 'The price the customer actually pays, after the cap.' }))).toEqual([]);
  });

  test('a declared input port is a rename by design', () => {
    expect(thinVariableFindings(aux('price', { port: 'in' }))).toEqual([]);
  });

  test('a one-operator calculation is not a rename', () => {
    expect(thinVariableFindings(aux('price - cost'))).toEqual([]);
    expect(thinVariableFindings(aux('price * cost'))).toEqual([]);
  });

  test('stock initials are not aliases', () => {
    const model = {
      stocks: [{ id: 'st', name: 'stock', units: 'unit', initialEquation: 'price' }],
      flows: [], auxiliaries: [],
      constants: [{ id: 'co_price', name: 'price', units: 'unit', value: 1 }],
    };
    expect(thinVariableFindings(model)).toEqual([]);
  });
});

describe('descriptionCoverage', () => {
  test('counts every stock, flow, auxiliary and constant, and names the undescribed', () => {
    const model = {
      stocks: [{ id: 's', name: 'stock', description: 'a stock' }],
      flows: [{ id: 'f', name: 'flow' }],
      auxiliaries: [{ id: 'a', name: 'aux', description: 'an auxiliary' }],
      constants: [{ id: 'c', name: 'constant', description: '   ' }],
    };
    expect(descriptionCoverage(model)).toEqual({
      total: 4, described: 2, undescribed: ['flow', 'constant'],
    });
  });

  test('an empty model is complete rather than undefined', () => {
    expect(descriptionCoverage({})).toEqual({ total: 0, described: 0, undescribed: [] });
  });
});

describe('readabilityFindings', () => {
  test('returns both kinds of finding plus the coverage count', () => {
    const model = {
      stocks: [], flows: [],
      auxiliaries: [
        { id: 'aux_y', name: 'y', units: 'unit', equation: '(a + b) * (c + d * (e + f))' },
        { id: 'aux_alias', name: 'alias', units: 'unit', equation: 'a' },
      ],
      constants: [
        { id: 'co_a', name: 'a', units: 'unit', value: 1 },
        { id: 'co_b', name: 'b', units: 'unit', value: 1 },
        { id: 'co_c', name: 'c', units: 'unit', value: 1 },
        { id: 'co_d', name: 'd', units: 'unit', value: 1 },
        { id: 'co_e', name: 'e', units: 'unit', value: 1 },
        { id: 'co_f', name: 'f', units: 'unit', value: 1 },
      ],
    };
    const report = readabilityFindings(model);
    expect(report.findings.map(f => f.id)).toEqual(['readable:shape:aux_y', 'readable:thin:aux_alias']);
    expect(report.coverage.total).toBe(8);
    expect(report.coverage.described).toBe(0);
  });
});
