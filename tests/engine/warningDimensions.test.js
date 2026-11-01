import { describe, test, expect } from 'vitest';
import { warningDimension } from '../../src/engine/warningDimensions.js';

describe('warningDimension', () => {
  test('a loop link with nothing behind it is an evidence gap, not a structural fault', () => {
    expect(warningDimension("Causal link 'cl1' (infectious → recovery): participates in 3 feedback loops but has no evidence or assumption backing it."))
      .toBe('evidence');
  });

  test('a stock with no flows is still structural', () => {
    expect(warningDimension("Stock 'Backlog': has no flows. Should this be a constant?")).toBe('structure');
  });
});
