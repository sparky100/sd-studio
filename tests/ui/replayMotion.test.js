import { describe, test, expect, afterEach, vi } from 'vitest';
import { computeFlowPeaks, computeFlowRates, computeStockTrends, flowIdOfPipe, pipeDotSpeed } from '../../src/ui/visual-designer/replayMotion.js';
import { registerPipeDots, _activePipeCount } from '../../src/ui/visual-designer/edges/pipeDotAnimator.js';
import { formatNodeValue } from '../../src/ui/shared/charts/formatValue.js';

const model = { stocks: [{ id: 's' }], flows: [{ id: 'in' }, { id: 'net' }, { id: 'dead' }, { id: 'arr' }] };
const result = {
  timeAxis: [0, 1, 2],
  timeSeries: {
    s: [100, 110, 110], in: [5, 10, 2], net: [4, -8, 2], dead: [0, 0, 0],
    arr: [{ a: 1 }, { a: 2 }, { a: 3 }],
  },
};

describe('replay motion: flow rates', () => {
  test('peaks are each flow\'s own max |value|; all-zero and subscripted flows are left out', () => {
    const peaks = computeFlowPeaks(model, result);
    expect(peaks.get('in')).toBe(10);
    expect(peaks.get('net')).toBe(8);
    expect(peaks.has('dead')).toBe(false);
    expect(peaks.has('arr')).toBe(false);
  });

  test('rates are relative to the flow\'s own peak and keep their sign', () => {
    const rates = computeFlowRates(computeFlowPeaks(model, result), result, 1);
    expect(rates.get('in')).toBe(1);
    expect(rates.get('net')).toBe(-1);
    expect(computeFlowRates(computeFlowPeaks(model, result), result, 2).get('in')).toBe(0.2);
  });

  test('dot speed: zero below the threshold, signed, with a visible floor, capped at the peak', () => {
    expect(pipeDotSpeed(0)).toBe(0);
    expect(pipeDotSpeed(null)).toBe(0);
    expect(pipeDotSpeed(0.001)).toBe(0);
    expect(pipeDotSpeed(0.01)).toBeGreaterThan(18);
    expect(pipeDotSpeed(-0.5)).toBeLessThan(0);
    expect(pipeDotSpeed(1)).toBe(90);
    expect(pipeDotSpeed(1.4)).toBe(90);
  });

  test('a pipe carries whichever end is a flow, ghosts resolved', () => {
    const flows = new Set(['in']);
    expect(flowIdOfPipe({ source: 's', target: 'in' }, flows, id => id)).toBe('in');
    expect(flowIdOfPipe({ source: 'ghost:x', target: 's' }, flows, id => (id === 'ghost:x' ? 'in' : id))).toBe('in');
    expect(flowIdOfPipe({ source: 's', target: 'cloud' }, flows, id => id)).toBeNull();
  });
});

describe('replay motion: stock trends', () => {
  const range = { s: { min: 100, max: 110 } };
  test('rising, then flat; nothing at the first step', () => {
    expect(computeStockTrends(model, result, 0, range).s).toBeUndefined();
    expect(computeStockTrends(model, result, 1, range).s).toBe('up');
    expect(computeStockTrends(model, result, 2, range).s).toBeUndefined();
  });
  test('falling', () => {
    const r = { timeSeries: { s: [10, 4] } };
    expect(computeStockTrends(model, r, 1, { s: { min: 4, max: 10 } }).s).toBe('down');
  });
});

describe('pipe dot animator', () => {
  afterEach(() => vi.restoreAllMocks());
  test('only playing pipes with a nonzero speed are active; disposing removes them', () => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    const h = registerPipeDots(el);
    h.update({ speed: 40, playing: false });
    expect(_activePipeCount()).toBe(0);
    h.update({ speed: 40, playing: true });
    expect(_activePipeCount()).toBe(1);
    h.update({ speed: 0, playing: true });
    expect(_activePipeCount()).toBe(0);
    h.update({ speed: 40, playing: true });
    h.dispose();
    expect(_activePipeCount()).toBe(0);
  });
});

describe('formatNodeValue', () => {
  test('three significant figures with K/M/B suffixes', () => {
    expect(formatNodeValue(9533615167)).toBe('9.53B');
    expect(formatNodeValue(66668571)).toBe('66.7M');
    expect(formatNodeValue(1400)).toBe('1.4K');
    expect(formatNodeValue(107.75)).toBe('108');
    expect(formatNodeValue(42)).toBe('42');
  });
  test('small values do not round away to zero', () => {
    expect(formatNodeValue(0.4)).toBe('0.4');
    expect(formatNodeValue(0)).toBe('0');
    expect(formatNodeValue(0.00002)).toBe('2.00e-5');
  });
  test('non-numbers show a dash', () => {
    expect(formatNodeValue(NaN)).toBe('—');
    expect(formatNodeValue(undefined)).toBe('—');
  });
});
