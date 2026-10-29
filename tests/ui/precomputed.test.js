import { describe, it, expect } from 'vitest';
import { stableStringify, fingerprintOf, resultPath, gzipJson, gunzipJson } from '../../src/ui/published/precomputed.js';

describe('stableStringify', () => {
  it('gives the same text whatever order the keys were added in', () => {
    expect(stableStringify({ b: 1, a: { d: 2, c: [3] } })).toBe(stableStringify({ a: { c: [3], d: 2 }, b: 1 }));
  });
});

describe('fingerprintOf', () => {
  it('is the same for the same inputs and different when any input changes', async () => {
    const base = { model: { x: 1 }, config: { dt: 0.25 }, cases: [{ id: 'c1' }] };
    const a = await fingerprintOf(base);
    expect(await fingerprintOf({ ...base })).toBe(a);
    expect(await fingerprintOf({ ...base, config: { dt: 0.125 } })).not.toBe(a);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('resultPath', () => {
  it('puts each run under its model and fingerprint', () => {
    expect(resultPath('m1', 'abc', 'baseline')).toBe('m1/abc/baseline.json.gz');
  });
});

describe('gzip round trip', () => {
  it('gives back the same value', async () => {
    const value = { timeAxis: [0, 0.25, 0.5], timeSeries: { cash: [1, 2.5, null] } };
    const blob = await gzipJson(value);
    expect(await gunzipJson(blob)).toEqual(value);
  });
});
