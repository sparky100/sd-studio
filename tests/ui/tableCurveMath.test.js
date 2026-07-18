import { describe, test, expect } from 'vitest';
import { computeBounds, dataToScreen, screenToData, roundData } from '../../src/ui/editors/tableCurveMath.js';

describe('computeBounds', () => {
  test('adds 10% padding around the data range', () => {
    const b = computeBounds([{ x: 0, y: 0 }, { x: 10, y: 20 }]);
    expect(b.xMin).toBeCloseTo(-1);
    expect(b.xMax).toBeCloseTo(11);
    expect(b.yMin).toBeCloseTo(-2);
    expect(b.yMax).toBeCloseTo(22);
  });

  test('a single-value axis gets a +/-1 span instead of dividing by zero', () => {
    const b = computeBounds([{ x: 5, y: 5 }, { x: 5, y: 5 }]);
    expect(b.xMax).toBeGreaterThan(b.xMin);
    expect(b.yMax).toBeGreaterThan(b.yMin);
  });

  test('empty data returns a default unit box', () => {
    expect(computeBounds([])).toEqual({ xMin: 0, xMax: 1, yMin: 0, yMax: 1 });
  });
});

describe('dataToScreen / screenToData round-trip', () => {
  const bounds = { xMin: 0, xMax: 10, yMin: 0, yMax: 100 };

  test('a point maps forward and back to (approximately) itself', () => {
    const { px, py } = dataToScreen(5, 50, bounds, 400, 200);
    const { x, y } = screenToData(px, py, bounds, 400, 200);
    expect(x).toBeCloseTo(5);
    expect(y).toBeCloseTo(50);
  });

  test('the y axis is inverted — higher data y means lower screen py', () => {
    const low = dataToScreen(0, 0, bounds, 400, 200);
    const high = dataToScreen(0, 100, bounds, 400, 200);
    expect(high.py).toBeLessThan(low.py);
  });

  test('the minimum data point maps to the screen origin corner', () => {
    const { px, py } = dataToScreen(0, 0, bounds, 400, 200);
    expect(px).toBeCloseTo(0);
    expect(py).toBeCloseTo(200);
  });
});

describe('roundData', () => {
  test('rounds to 3 decimal places', () => {
    expect(roundData(1.23456789)).toBe(1.235);
  });

  test('does not introduce floating-point noise for already-clean values', () => {
    expect(roundData(10)).toBe(10);
  });
});
