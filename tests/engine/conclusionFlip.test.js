import { describe, test, expect } from 'vitest';
import { conclusionFlipCandidates, conclusionFlipFindings } from '../../src/engine/conclusionFlip.js';

function model(overrides = {}) {
  return {
    stocks: [{ id: 's', name: 'customers', units: 'accounts' }],
    flows: [], auxiliaries: [],
    constants: [
      { id: 'c1', name: 'growth', units: '1/year', value: 0.1 },
      { id: 'c2', name: 'churn', units: '1/year', value: 0.05 },
    ],
    backingLinks: [],
    experimentDefaults: { outputVariables: ['s'] },
    ...overrides,
  };
}

const run = values => ({ timeAxis: values.map((_, i) => i), timeSeries: { s: values } });

describe('conclusionFlipCandidates', () => {
  test('moves each unbacked constant both ways, by 10%', () => {
    const runs = conclusionFlipCandidates(model());
    expect(runs).toHaveLength(4);
    expect(runs[0]).toMatchObject({ variableId: 'c1', direction: 'up', relative: 0.1 });
    expect(runs[0].overrides.c1).toBeCloseTo(0.11, 10);
    expect(runs[1].overrides.c1).toBeCloseTo(0.09, 10);
    // Each run carries the model the caller should run.
    expect(runs[0].model.constants[0].value).toBeCloseTo(0.11, 10);
  });

  test('a backed constant is not a candidate', () => {
    const backed = model({
      backingLinks: [{ id: 'b', recordType: 'evidence', recordId: 'e', targetType: 'variable', targetId: 'c1' }],
    });
    expect(conclusionFlipCandidates(backed).every(r => r.variableId !== 'c1')).toBe(true);
  });

  test('a fully backed model has nothing to test', () => {
    const backed = model({
      backingLinks: ['c1', 'c2'].map((id, i) => ({ id: `b${i}`, recordType: 'evidence', recordId: 'e', targetType: 'variable', targetId: id })),
    });
    expect(conclusionFlipCandidates(backed)).toEqual([]);
  });

  test('a subscripted constant is skipped, and the cap is honoured', () => {
    const sub = model({
      constants: [
        { id: 'sub', name: 'rate', units: '1/year', subscripts: ['r'], value: { East: 1 } },
        ...model().constants,
      ],
    });
    expect(conclusionFlipCandidates(sub).every(r => r.variableId !== 'sub')).toBe(true);
    expect(conclusionFlipCandidates(model(), { maxRuns: 2 })).toHaveLength(2);
  });
});

describe('conclusionFlipFindings', () => {
  const variants = (values) => [{ variableId: 'c1', name: 'growth', direction: 'up', relative: 0.1, result: run(values) }];

  test('a direction that reverses is the finding', () => {
    const { findings } = conclusionFlipFindings(model(), run([1, 2, 3]), variants([3, 2, 1]));
    expect(findings).toHaveLength(1);
    expect(findings[0].message).toMatch(/rising in the model as it stands, but falling when growth moves up 10%/);
    expect(findings[0].detail.flipped).toBe(true);
    expect(findings[0].dimension).toBe('substantiated');
  });

  test('a small move in the same direction is not news', () => {
    const { findings } = conclusionFlipFindings(model(), run([1, 2, 3]), variants([1, 2, 3.1]));
    expect(findings).toEqual([]);
  });

  test('a large move without a direction change is still reported', () => {
    const { findings } = conclusionFlipFindings(model(), run([1, 2, 3]), variants([1, 2, 4.5]));
    expect(findings).toHaveLength(1);
    expect(findings[0].message).toMatch(/ends \d+% away/);
    expect(findings[0].detail.flipped).toBe(false);
  });

  test('a flat baseline has no direction to flip', () => {
    const { findings } = conclusionFlipFindings(model(), run([2, 2, 2]), variants([3, 3, 3]));
    expect(findings.every(f => !f.detail.flipped)).toBe(true);
  });

  test('no baseline or no variants means nothing checked', () => {
    expect(conclusionFlipFindings(model(), null, variants([1, 2, 3]))).toEqual({ checked: 0, outputs: [], findings: [] });
    expect(conclusionFlipFindings(model(), run([1, 2, 3]), [])).toEqual({ checked: 0, outputs: [], findings: [] });
  });
});
