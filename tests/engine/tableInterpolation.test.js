import { describe, test, expect } from 'vitest';
import { interpolateTable } from '../../src/engine/tableInterpolation.js';

// 3A: this unit-test file did not exist before (a coverage gap CR-37 named
// explicitly), created alongside the CR-08 hardening — duplicate-x guard
// and the discrete-mode boundary fix.

function tf(xyData, interpolation = 'linear') {
  return { name: 'T', xyData, interpolation };
}

describe('interpolateTable — clamping and linear interpolation', () => {
  const table = tf([{ x: 0, y: 10 }, { x: 10, y: 20 }, { x: 20, y: 40 }]);

  test('clamps below the first x to the first y', () => {
    expect(interpolateTable(table, -5)).toBe(10);
  });

  test('clamps above the last x to the last y', () => {
    expect(interpolateTable(table, 25)).toBe(40);
  });

  test('interpolates linearly inside a segment', () => {
    expect(interpolateTable(table, 5)).toBeCloseTo(15, 10);
    expect(interpolateTable(table, 15)).toBeCloseTo(30, 10);
  });

  test('exact breakpoint returns that breakpoint\'s y', () => {
    expect(interpolateTable(table, 10)).toBe(20);
  });

  test('empty or missing xyData interpolates to 0 (documented fallback)', () => {
    expect(interpolateTable(tf([]), 5)).toBe(0);
    expect(interpolateTable({ name: 'T' }, 5)).toBe(0);
  });
});

describe('interpolateTable — discrete mode (CR-08 boundary fix)', () => {
  const table = tf([{ x: 0, y: 1 }, { x: 10, y: 2 }, { x: 20, y: 3 }], 'discrete');

  test('holds the previous value strictly inside a segment', () => {
    expect(interpolateTable(table, 5)).toBe(1);
    expect(interpolateTable(table, 9.999)).toBe(1);
  });

  test('exactly AT an interior breakpoint returns the NEW value, not the previous step\'s', () => {
    // Regression (CR-08): inputVal === xy[i+1].x used to match segment i
    // first and return xy[i].y — a step function's value at its own step
    // time is the stepped-to value.
    expect(interpolateTable(table, 10)).toBe(2);
  });

  test('endpoints still clamp', () => {
    expect(interpolateTable(table, -1)).toBe(1);
    expect(interpolateTable(table, 99)).toBe(3);
  });
});

describe('interpolateTable — duplicate-x defensive guard (CR-08)', () => {
  test('duplicate x values never produce NaN, at the duplicate or around it', () => {
    // The validator rejects duplicates at model build now, but runtime
    // configs can bypass validation, so the function itself must not NaN
    // (the old code divided by (x[i+1] - x[i]) with no zero guard).
    const table = tf([{ x: 0, y: 1 }, { x: 5, y: 2 }, { x: 5, y: 7 }, { x: 10, y: 3 }]);
    for (const input of [-1, 0, 2.5, 5, 7.5, 10, 12]) {
      expect(Number.isFinite(interpolateTable(table, input))).toBe(true);
    }
    // Above the duplicate, interpolation continues from the duplicate's
    // later point (the [5,10] segment runs 7 → 3).
    expect(interpolateTable(table, 7.5)).toBeCloseTo(5, 10);
  });
});
