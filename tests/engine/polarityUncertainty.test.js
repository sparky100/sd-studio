import { describe, test, expect } from 'vitest';
import { detectLoops, clearLoopCache } from '../../src/engine/loops.js';
import { validateModel } from '../../src/engine/validator.js';
import { warningDimension } from '../../src/engine/warningDimensions.js';
import { summarisePolarityUncertainty, polarityUncertaintyWarning } from '../../src/engine/polarityUncertainty.js';

// Eight loops, all through one step function: Hub → gate is unsigned, every
// other link is provable. The warning should name that link, not 8 loops.
const hubModel = (n = 8, extra = {}) => {
  const stocks = [{ id: 'hub', name: 'Hub', initialEquation: '1', nonNegative: true }];
  const flows = [{ id: 'drain', name: 'drain', equation: Array.from({ length: n }, (_, i) => `S${i}`).join(' + '), destStockId: 'hub' }];
  for (let i = 0; i < n; i++) {
    stocks.push({ id: `s${i}`, name: `S${i}`, initialEquation: '0', nonNegative: true });
    flows.push({ id: `f${i}`, name: `fill${i}`, equation: `gate * ${i + 1}`, destStockId: `s${i}` });
  }
  return { stocks, flows, auxiliaries: [{ id: 'gate', name: 'gate', equation: 'IF_THEN_ELSE(Hub > 0, 1, 0)' }], constants: [], causalLinks: [], ...extra };
};

describe('loop polarity uncertainty is reported by link', () => {
  test('loops carry the ends of their unsigned links', () => {
    clearLoopCache();
    const loops = [...detectLoops(hubModel()).reinforcing, ...detectLoops(hubModel()).balancing];
    expect(loops).toHaveLength(8);
    for (const loop of loops) expect(loop.unsignedLinks).toEqual([{ id: '__eq__hub__gate', fromId: 'hub', toId: 'gate' }]);
  });

  test('many uncertain loops give a count and the shared link, not every label', () => {
    const v = validateModel(hubModel());
    const warning = v.warnings.find(w => w.startsWith('Loop polarity uncertain:'));
    expect(warning).toContain('Loop polarity uncertain: all 8 loops, so');
    expect(warning).toContain("one link whose sign can't be read from its equation: 'Hub' → 'gate' (8 loops)");
    expect(warning).not.toMatch(/R1\?/);
    expect(warningDimension(warning)).toBe('structure');
    expect(v.polarityUncertainty).toMatchObject({ loopCount: 8, uncertainCount: 8, links: [{ id: '__eq__hub__gate', loops: 8, causalLinkId: null }] });
  });

  test('a few uncertain loops are still named', () => {
    const warning = validateModel(hubModel(2)).warnings.find(w => w.startsWith('Loop polarity uncertain:'));
    expect(warning).toMatch(/^Loop polarity uncertain: [RB]1\?, [RB]\d\?, so R\/B labels are provisional\./);
  });

  test('links are ranked by the loops they unsettle and the rest summarised', () => {
    const summary = {
      loopCount: 300, uncertainCount: 290, truncated: true, uncertainLabels: [],
      links: [5, 40, 200, 12, 7].map((loops, i) => ({ id: `l${i}`, fromName: `a${i}`, toName: `b${i}`, loops })).sort((a, b) => b.loops - a.loops),
    };
    expect(polarityUncertaintyWarning(summary)).toBe("Loop polarity uncertain: 290 of the first 300 loops found, so R/B labels are provisional. 5 links have a sign that can't be read from their equations; the most widespread are 'a2' → 'b2' (200 loops), 'a1' → 'b1' (40 loops), 'a3' → 'b3' (12 loops), and 2 more. Confirm each link's sign to settle them. More loops may be present.");
  });

  test('a confirmed drawn sign settles the loops', () => {
    const drawn = { id: 'cl', fromId: 'hub', toId: 'gate', polarity: '+' };
    const unconfirmed = validateModel(hubModel(8, { causalLinks: [drawn] }));
    expect(unconfirmed.polarityUncertainty.links[0]).toMatchObject({ causalLinkId: 'cl', polarity: '+', fromName: 'Hub', toName: 'gate' });
    const confirmed = validateModel(hubModel(8, { causalLinks: [{ ...drawn, polaritySource: 'manual' }] }));
    expect(confirmed.polarityUncertainty).toBeUndefined();
    expect(confirmed.warnings.some(w => w.startsWith('Loop polarity uncertain:'))).toBe(false);
  });

  test('no summary when every loop is signed', () => {
    expect(summarisePolarityUncertainty({}, { reinforcing: [{ polarityUncertain: false }], balancing: [] })).toBeNull();
  });
});
