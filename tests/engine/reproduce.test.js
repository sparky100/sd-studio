import { describe, test, expect } from 'vitest';
import {
  runConfigFromRecord,
  compareRunResults,
  engineVersionDiffers,
  summarizeComparison,
  MAX_REPORTED_DIFFERENCES,
} from '../../src/engine/reproduce.js';
import { ENGINE_VERSION } from '../../src/engine/engineVersion.js';

describe('runConfigFromRecord', () => {
  test('rebuilds the engine config from the record\'s experiment_config', () => {
    const cfg = runConfigFromRecord({
      experiment_config: {
        stopTime: 52, dt: 0.25, integrationMethod: 'euler', warmupPeriod: 2,
        stochasticTerms: true, outputVariables: ['s1'], timeUnit: 'weeks', startDate: '2026-01-01',
      },
      base_seed: 99,
    });
    expect(cfg).toEqual({
      stopTime: 52, dt: 0.25, integrationMethod: 'euler', warmupPeriod: 2,
      stochasticTerms: true, outputVariables: ['s1'], timeUnit: 'weeks', startDate: '2026-01-01',
      seed: 99,
    });
  });

  // The seed is the immutable record of what was actually used. Taking it
  // from experiment_config would be wrong — that blob does not carry it.
  test('the seed comes from base_seed', () => {
    const cfg = runConfigFromRecord({ experiment_config: { seed: 12345 }, base_seed: 99 });
    expect(cfg.seed).toBe(99);
  });

  // A run stopped by the model's rule must reproduce as a stopped run: without
  // this the fresh run would carry on to stopTime and differ from the stored one.
  test('a stored stop rule is carried through', () => {
    const stopWhen = { variableId: 's_Failed', operator: '>=', threshold: 0.99 };
    expect(runConfigFromRecord({ experiment_config: { stopWhen } }).stopWhen).toEqual(stopWhen);
    expect(runConfigFromRecord({ experiment_config: {} })).not.toHaveProperty('stopWhen');
  });

  // buildModel merges {...experimentDefaults, ...config}, so a key the
  // record never stored must be left OUT of the config — otherwise the
  // reproduction silently overwrites the snapshot's own value (startTime
  // and savePer are the two that matter) with a default.
  test('does not invent keys the record never stored (startTime, savePer stay with the snapshot)', () => {
    const cfg = runConfigFromRecord({ experiment_config: { stopTime: 10, dt: 0.5 }, base_seed: 1 });
    expect(cfg).not.toHaveProperty('startTime');
    expect(cfg).not.toHaveProperty('savePer');
  });

  test('an empty or missing record produces an empty config rather than throwing', () => {
    expect(runConfigFromRecord(null)).toEqual({});
    expect(runConfigFromRecord({})).toEqual({});
  });

  test('a missing base_seed leaves the seed to the snapshot', () => {
    const cfg = runConfigFromRecord({ experiment_config: { stopTime: 10 } });
    expect(cfg).not.toHaveProperty('seed');
  });
});

describe('compareRunResults', () => {
  const stored = {
    timeAxis: [0, 1, 2],
    timeSeries: { s1: [10, 20, 30], s2: [1, 2, 3] },
  };

  test('an identical re-run reports identical', () => {
    const cmp = compareRunResults(stored, {
      timeAxis: [0, 1, 2],
      timeSeries: { s1: [10, 20, 30], s2: [1, 2, 3] },
    });
    expect(cmp.status).toBe('identical');
    expect(cmp.seriesCompared).toBe(2);
    expect(cmp.seriesDiffering).toBe(0);
    expect(cmp.maxAbsDiff).toBe(0);
    expect(cmp.differences).toEqual([]);
  });

  test('a changed value reports diverged, with the difference measured', () => {
    const cmp = compareRunResults(stored, {
      timeAxis: [0, 1, 2],
      timeSeries: { s1: [10, 20, 33], s2: [1, 2, 3] },
    });
    expect(cmp.status).toBe('diverged');
    expect(cmp.seriesCompared).toBe(2);
    expect(cmp.seriesDiffering).toBe(1);
    expect(cmp.maxAbsDiff).toBe(3);
    // 3 out of the series' own largest magnitude (30) = 10%
    expect(cmp.maxRelDiff).toBeCloseTo(0.1, 10);
    expect(cmp.worst).toMatchObject({ varId: 's1', time: 2, stored: 30, fresh: 33 });
  });

  // The comparison is exact on purpose: a deterministic engine reproduces
  // bit-identically, so even a float wobble far below any meaningful
  // tolerance is a real difference, not noise to be smoothed away.
  // (1e-13 rather than 1e-15: 1e-15 is below the double-precision ULP of
  // 30, so 30 + 1e-15 === 30 and the test would prove nothing.)
  test('a tiny float difference is still a difference', () => {
    const cmp = compareRunResults(stored, {
      timeAxis: [0, 1, 2],
      timeSeries: { s1: [10, 20, 30 + 1e-13], s2: [1, 2, 3] },
    });
    expect(cmp.status).toBe('diverged');
    expect(cmp.maxAbsDiff).toBeGreaterThan(0);
  });

  test('subscripted series are compared per element', () => {
    const storedArr = { timeAxis: [0, 1], timeSeries: { s1: [{ A: 10, B: 20 }, { A: 11, B: 21 }] } };
    const same = compareRunResults(storedArr, { timeAxis: [0, 1], timeSeries: { s1: [{ A: 10, B: 20 }, { A: 11, B: 21 }] } });
    expect(same.status).toBe('identical');

    const changed = compareRunResults(storedArr, { timeAxis: [0, 1], timeSeries: { s1: [{ A: 10, B: 25 }, { A: 11, B: 21 }] } });
    expect(changed.status).toBe('diverged');
    expect(changed.worst).toMatchObject({ varId: 's1', element: 'B', time: 0, stored: 20, fresh: 25 });
  });

  test('an element missing from the re-run counts as a difference', () => {
    const storedArr = { timeAxis: [0], timeSeries: { s1: [{ A: 10, B: 20 }] } };
    const cmp = compareRunResults(storedArr, { timeAxis: [0], timeSeries: { s1: [{ A: 10 }] } });
    expect(cmp.status).toBe('diverged');
    expect(cmp.differences[0].element).toBe('B');
  });

  test('a NaN in one run and a number in the other is a difference, not a crash', () => {
    const cmp = compareRunResults(
      { timeAxis: [0], timeSeries: { s1: [NaN] } },
      { timeAxis: [0], timeSeries: { s1: [1] } },
    );
    expect(cmp.status).toBe('diverged');
  });

  // A stored run comes back from the database as JSON, which has no NaN or
  // Infinity — they are saved as null. A run that produced a NaN must
  // still be able to reproduce exactly.
  test('a stored null against a fresh NaN or Infinity is the same outcome', () => {
    const cmp = compareRunResults(
      { timeAxis: [0, 1], timeSeries: { s1: [null, null] } },
      { timeAxis: [0, 1], timeSeries: { s1: [NaN, Infinity] } },
    );
    expect(cmp.status).toBe('identical');
  });

  test('a stored null against a fresh number is still a difference', () => {
    const cmp = compareRunResults(
      { timeAxis: [0], timeSeries: { s1: [null] } },
      { timeAxis: [0], timeSeries: { s1: [5] } },
    );
    expect(cmp.status).toBe('diverged');
  });

  test('no stored results is incomparable, with a reason', () => {
    const cmp = compareRunResults(null, { timeSeries: { s1: [1] } });
    expect(cmp.status).toBe('incomparable');
    expect(cmp.reason).toMatch(/no stored results/i);
  });

  test('no fresh results is incomparable, with a reason', () => {
    const cmp = compareRunResults(stored, null);
    expect(cmp.status).toBe('incomparable');
    expect(cmp.reason).toMatch(/produced no results/i);
  });

  test('no series in common is incomparable, with a reason', () => {
    const cmp = compareRunResults(stored, { timeSeries: { other: [1, 2, 3] } });
    expect(cmp.status).toBe('incomparable');
    expect(cmp.reason).toMatch(/no variables in common/i);
  });

  test('a differing number of recorded points is flagged', () => {
    const cmp = compareRunResults(stored, { timeAxis: [0, 1], timeSeries: { s1: [10, 20], s2: [1, 2] } });
    expect(cmp.timeAxisMismatch).toBe(true);
  });

  test('differences are reported worst-first and capped', () => {
    const many = {};
    const changed = {};
    for (let i = 0; i < 25; i += 1) {
      many[`v${i}`] = [100];
      changed[`v${i}`] = [100 + (i + 1)];
    }
    const cmp = compareRunResults({ timeAxis: [0], timeSeries: many }, { timeAxis: [0], timeSeries: changed });
    expect(cmp.status).toBe('diverged');
    expect(cmp.seriesDiffering).toBe(25);
    expect(cmp.differences).toHaveLength(MAX_REPORTED_DIFFERENCES);
    // Worst first: the largest relative difference leads.
    expect(cmp.differences[0].relDiff).toBeGreaterThanOrEqual(cmp.differences[1].relDiff);
  });
});

describe('engineVersionDiffers', () => {
  test('a record from the current engine does not differ', () => {
    expect(engineVersionDiffers({ engine_version: ENGINE_VERSION })).toBe(false);
  });

  test('a record from an older engine differs', () => {
    expect(engineVersionDiffers({ engine_version: '0.0.1-old' })).toBe(true);
  });

  test('a record with no engine version does not differ', () => {
    expect(engineVersionDiffers({})).toBe(false);
    expect(engineVersionDiffers(null)).toBe(false);
  });
});

describe('summarizeComparison', () => {
  test('says so plainly when the run reproduced exactly', () => {
    const s = summarizeComparison(compareRunResults(
      { timeAxis: [0], timeSeries: { s1: [1] } },
      { timeAxis: [0], timeSeries: { s1: [1] } },
    ));
    expect(s).toMatch(/reproduced exactly/i);
  });

  test('reports how many series differ when it did not reproduce', () => {
    const s = summarizeComparison(compareRunResults(
      { timeAxis: [0], timeSeries: { s1: [1], s2: [2] } },
      { timeAxis: [0], timeSeries: { s1: [1], s2: [3] } },
    ));
    expect(s).toMatch(/1 of 2 series differ/i);
  });

  test('passes an incomparable reason through', () => {
    const s = summarizeComparison(compareRunResults(null, null));
    expect(s).toMatch(/no stored results/i);
  });
});
