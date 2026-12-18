import { describe, test, expect } from 'vitest';
import { tornadoParameters, buildTornadoRuns, tornadoRows, MAX_TORNADO_PARAMS } from '../../src/ui/execute/tornado.js';

const model = {
  name: 'M', stocks: [{ id: 's', name: 'S', units: 'u', initialEquation: '1' }], flows: [], auxiliaries: [],
  constants: [{ id: 'a', name: 'a', value: 2 }, { id: 'b', name: 'b', value: 10 }, { id: 'z', name: 'z', value: 0 }],
  causalLinks: [], goals: [],
};
const ps = [{ id: 'a', name: 'a', value: 2 }, { id: 'b', name: 'b', value: 10 }];
const run = final => ({ result: { timeSeries: { s: [0, final] } } });

describe('tornadoParameters', () => {
  test('leaves out zeros and caps the list', () => {
    const r = tornadoParameters([{ id: 'x', value: 0 }, { id: 'y', value: 3 }]);
    expect(r.used.map(p => p.id)).toEqual(['y']);
    expect(r.zero).toBe(1);
    const many = Array.from({ length: MAX_TORNADO_PARAMS + 5 }, (_, i) => ({ id: `p${i}`, value: 1 }));
    const c = tornadoParameters(many);
    expect(c.used.length).toBe(MAX_TORNADO_PARAMS);
    expect(c.skipped).toBe(5);
  });
});

describe('buildTornadoRuns', () => {
  test('a base run then a low and a high run per parameter', () => {
    const runs = buildTornadoRuns(ps, model, {}, 10);
    expect(runs.map(r => r.label)).toEqual(['Base', 'a −10%', 'a +10%', 'b −10%', 'b +10%']);
    const val = (r, id) => r.modelJson.constants.find(c => c.id === id).value;
    expect(val(runs[1], 'a')).toBeCloseTo(1.8);
    expect(val(runs[2], 'a')).toBeCloseTo(2.2);
    expect(val(runs[2], 'b')).toBe(10);
    expect(val(runs[0], 'a')).toBe(2);
  });
});

describe('tornadoRows', () => {
  test('ranks by the larger move, with failed parameters last', () => {
    const results = [run(100), run(98), run(103), run(70), run(140), { error: 'boom' }, run(100)];
    const { base, rows } = tornadoRows(results, [...ps, { id: 'c', name: 'c', value: 1 }], 's');
    expect(base).toBe(100);
    expect(rows.map(r => r.id)).toEqual(['b', 'a', 'c']);
    expect(rows[0].lowDelta).toBe(-30);
    expect(rows[0].highDelta).toBe(40);
    expect(rows[2].ok).toBe(false);
  });
  test('no base means no comparison', () => {
    const { base, rows } = tornadoRows([{ error: 'x' }, run(1), run(2)], [ps[0]], 's');
    expect(base).toBeNull();
    expect(rows[0].ok).toBe(false);
  });
});
