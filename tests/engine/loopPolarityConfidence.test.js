import { describe, test, expect } from 'vitest';
import { parseEquation } from '../../src/engine/equations.js';
import { inferPolarity, modelPolarityContext } from '../../src/engine/polarityInference.js';
import { detectLoops } from '../../src/engine/loops.js';
import { validateModel } from '../../src/engine/validator.js';
import { warningDimension } from '../../src/engine/warningDimensions.js';
import { syncCausalLinksForEquation, refreshArrowPolarities } from '../../src/ui/shared/equationCausalLinks.js';
import { loopPolarityDiagnostics } from '../../src/engine/loopPolarityDiagnostics.js';

const model = (equation = 'MAX(0, (goal - Inventory) / adjustment)') => ({
  stocks: [{ id: 's', name: 'Inventory', initialEquation: '10', nonNegative: true }],
  flows: [{ id: 'f', name: 'orders', equation, destStockId: 's' }],
  auxiliaries: [], constants: [{ id: 'c', name: 'goal', value: 20 }, { id: 'k', name: 'adjustment', value: 2 }], causalLinks: [],
});
const sign = (equation, name = 'Inventory', m = model()) => {
  const parsed = parseEquation(equation, new Set(['Inventory', 'goal', 'adjustment', 'total', 'other']));
  expect(parsed.ok).toBe(true);
  return inferPolarity(parsed.ast, name, modelPolarityContext(m));
};
describe('loop polarity confidence', () => {
  test('clamps and delays carry input direction, mixed branches and time dependencies stay unknown', () => {
    expect(sign('MAX(0, goal - Inventory)')).toBe('-');
    expect(sign('MIN(Inventory, 5)')).toBe('+');
    expect(sign('MAX(Inventory, -Inventory)')).toBe('unknown');
    expect(sign('SMOOTH(Inventory, adjustment)')).toBe('+');
    expect(sign('SMOOTH(goal, Inventory)')).toBe('unknown');
    expect(sign('IF_THEN_ELSE(Inventory > 0, Inventory, -Inventory)')).toBe('unknown');
  });
  test('nonnegative domain proofs propagate, never infer domains from initial values', () => {
    const m = { ...model(), auxiliaries: [{ id: 'a', name: 'total', equation: 'Inventory + goal' }] };
    expect(sign('Inventory * total', 'Inventory', m)).toBe('+');
    expect(sign('Inventory * other', 'Inventory', m)).toBe('unknown');
    expect(sign('goal * Inventory', 'goal', { ...model(), stocks: [{ id: 's', name: 'Inventory', initialEquation: '10' }] })).toBe('unknown');
  });
  test('MAX goal seeking is balancing without arrows; unknown signs keep IDs but qualify labels', () => {
    expect(detectLoops(model()).balancing[0]).toMatchObject({ label: 'B1', polarityUncertain: false });
    const loop = detectLoops(model('IF_THEN_ELSE(Inventory > 0, 1, 0)')).reinforcing[0];
    expect(loop).toMatchObject({ id: 'R1', label: 'R1?', polarityUncertain: true });
    expect(loop.unsignedLinkIds).toHaveLength(1);
    const warnings = validateModel(model('IF_THEN_ELSE(Inventory > 0, 1, 0)')).warnings;
    const warning = warnings.find(w => w.startsWith('Loop polarity uncertain:'));
    expect(warning).toContain('R1?');
    expect(warningDimension(warning)).toBe('structure');
  });
  test('unknown sync stays unknown and legacy guessed arrows remain uncertain', () => {
    const m = model('IF_THEN_ELSE(Inventory > 0, 1, 0)');
    expect(syncCausalLinksForEquation(m, 'f', m.flows[0].equation)[0]).toMatchObject({ polarity: 'unknown', polaritySource: 'equation' });
    m.causalLinks = [{ id: 'l', fromId: 's', toId: 'f', polarity: '+' }];
    expect(detectLoops(m).reinforcing[0].polarityUncertain).toBe(true);
  });
  test('bulk refresh corrects legacy signs, preserves explicit user edits and link metadata', () => {
    const m = model();
    m.causalLinks = [{ id: 'l', fromId: 's', toId: 'f', polarity: '+', delay: 'short' }];
    expect(refreshArrowPolarities(m)[0]).toMatchObject({ id: 'l', polarity: '-', delay: 'short', polaritySource: 'equation' });
    m.causalLinks[0].polaritySource = 'manual';
    expect(refreshArrowPolarities(m)[0]).toBe(m.causalLinks[0]);
  });
  test('equation-only dependencies get readable W12 coverage and can be backed', () => {
    const m = model('first + second');
    m.auxiliaries = [{ id: 'a', name: 'first', equation: 'Inventory' }, { id: 'b', name: 'second', equation: 'first' }];
    const warning = validateModel(m).warnings.find(w => w.includes("Causal link 'Inventory' → 'first': participates"));
    expect(warning).toContain('2 feedback loops');
    expect(warningDimension(warning)).toBe('evidence');
    m.evidence = [{ id: 'e', title: 'Source', type: 'other' }];
    m.backingLinks = [{ id: 'bl', recordType: 'evidence', recordId: 'e', targetType: 'causal_link', targetId: '__eq__s__a' }];
    expect(validateModel(m).warnings.some(w => w.includes("Causal link 'Inventory' → 'first': participates") || w.includes('does not match any causal_link'))).toBe(false);
  });
  test('behaviour diagnostics ignore missing/near-zero scores and identify contiguous disagreement intervals', () => {
    const intervals = [-0.5, -0.2, null, 1e-12, 0.5, -0.3].map((signedShare, i) => ({ time: i, timeEnd: i + 1, shares: [{ loopId: 'R1', signedShare }] }));
    expect(loopPolarityDiagnostics({ id: 'R1', type: 'R' }, intervals)).toEqual([{ start: 0, end: 2 }, { start: 5, end: 6 }]);
  });
});
