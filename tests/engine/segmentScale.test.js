import { describe, test, expect } from 'vitest';
import { analyseSegmentScale, segmentScaleLine, MANY_ELEMENTS, MANY_LOOPS, MANY_IN_ONE_ARRAY } from '../../src/engine/segmentScale.js';

function rangeOf(n) {
  return Array.from({ length: n }, (_, i) => `E${i + 1}`);
}

function segmentModel(n, { arrays = 1 } = {}) {
  const elements = rangeOf(n);
  const value = Object.fromEntries(elements.map(e => [e, 1]));
  const constants = [{ id: 'c1', name: 'rate', units: '1/year', value, subscripts: ['region'] }];
  const auxiliaries = Array.from({ length: arrays }, (_, i) => ({
    id: `a${i + 1}`, name: `effect_${i + 1}`, units: 'u', equation: 'rate', subscripts: ['region'],
  }));
  return {
    name: 'Segments',
    subscriptRanges: [{ id: 'region', name: 'Region', elements }],
    stocks: [], flows: [], constants, auxiliaries, tableFunctions: [],
    causalLinks: [], goals: [], graph: { nodes: {}, edges: [] },
  };
}

describe('analyseSegmentScale', () => {
  test('a scalar model has no segment cost', () => {
    const scale = analyseSegmentScale({ stocks: [{ id: 's', name: 'S', initialEquation: '1' }], flows: [], auxiliaries: [], constants: [] });
    expect(scale).toMatchObject({ subscripted: false, variables: 0, elementCount: 0, loops: null, warning: null });
    expect(segmentScaleLine(scale)).toBeNull();
  });

  test('two segments count the elements of every subscripted variable', () => {
    const scale = analyseSegmentScale(segmentModel(2));
    expect(scale.subscripted).toBe(true);
    expect(scale.variables).toBe(2); // rate and effect
    expect(scale.elementCount).toBe(4);
    expect(scale.largestArray).toBe(2);
    expect(scale.largestName).toBe('effect_1');
    expect(scale.ranges).toBe(1);
    expect(scale.warning).toBeNull();
    expect(segmentScaleLine(scale)).toBe('2 subscripted variables · 4 elements');
  });

  test('a larger range is reported by name, and warns once it is hard to scan', () => {
    const scale = analyseSegmentScale(segmentModel(MANY_IN_ONE_ARRAY + 1));
    expect(scale.largestArray).toBe(MANY_IN_ONE_ARRAY + 1);
    expect(scale.warnings.some(w => w.includes(`has ${MANY_IN_ONE_ARRAY + 1} elements`))).toBe(true);
    expect(scale.warnings.some(w => w.includes('is a lot to show one by one'))).toBe(false);
  });

  test('many element variables across arrays trip the element warning', () => {
    const n = 20;
    const arrays = Math.floor(MANY_ELEMENTS / n) + 1;
    const scale = analyseSegmentScale(segmentModel(n, { arrays }));
    expect(scale.elementCount).toBeGreaterThan(MANY_ELEMENTS);
    expect(scale.elementCount).toBe(n * (arrays + 1)); // rate + every auxiliary
    expect(scale.warnings.some(w => w.includes('element variables is a lot'))).toBe(true);
  });

  test('an already-computed dominance supplies the loop count and its ceiling', () => {
    const dominance = {
      totalLoops: MANY_LOOPS + 1,
      loops: [], intervals: [],
      tooComplex: { reason: 'too-many-loops', loopsFound: MANY_LOOPS + 1, truncated: true, unscored: 0 },
      enumerationTruncated: true,
    };
    const scale = analyseSegmentScale(segmentModel(2), { dominance });
    expect(scale.loops).toBe(MANY_LOOPS + 1);
    expect(scale.quickLimit.reason).toBe('too-many-loops');
    expect(scale.warnings[0]).toContain('The quick loop analysis stopped');
    expect(scale.warnings.some(w => w.includes('feedback loops are counted element by element'))).toBe(true);
    expect(segmentScaleLine(scale)).toContain(`${MANY_LOOPS + 1} loops counted element by element`);
  });

  test('a mostly-unscored dominance explains which loops cannot be ranked', () => {
    const dominance = {
      totalLoops: 10,
      tooComplex: { reason: 'mostly-unscored', loopsFound: 10, truncated: false, unscored: 7 },
    };
    const scale = analyseSegmentScale(segmentModel(2), { dominance });
    expect(scale.warnings[0]).toContain('7 of 10 loops pass through a delay');
  });
});
