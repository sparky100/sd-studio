// The comparison line styles (src/ui/execute/resultsSeries.js).
//
// A comparison run is drawn as a line on every chart, and the runs are
// told apart by their dash pattern and opacity. With too few tiers, two
// runs are drawn identically — the reader cannot tell them apart, and
// nothing says so. That is what happened to a published simulator with
// four cases: the third and the fourth were the same line.
import { describe, test, expect } from 'vitest';
import {
  comparisonLineStyle, comparisonRunBadge, MAX_DISTINGUISHABLE_COMPARISONS,
} from '../../src/ui/execute/resultsSeries.js';

describe('comparisonLineStyle', () => {
  test('every tier is visually distinct from every other', () => {
    const styles = [];
    for (let i = 0; i < MAX_DISTINGUISHABLE_COMPARISONS; i++) styles.push(comparisonLineStyle(i));
    const keys = styles.map(s => `${s.strokeDasharray}|${s.opacity}`);
    expect(new Set(keys).size).toBe(styles.length);
  });

  test('the first tier keeps the long-standing single-comparison look', () => {
    // Solid, at 0.55 — the look the app has had since the comparison
    // views were introduced.
    expect(comparisonLineStyle(0).strokeDasharray).toBeUndefined();
    expect(comparisonLineStyle(0).opacity).toBe(0.55);
  });

  test('there are enough tiers for a published comparison to be readable', () => {
    // The published simulator's case comparison draws one line per case.
    // Six is the practical ceiling before a chart turns to soup.
    expect(MAX_DISTINGUISHABLE_COMPARISONS).toBeGreaterThanOrEqual(6);
  });
});

describe('comparisonRunBadge', () => {
  test('names each run in order', () => {
    expect(comparisonRunBadge(0)).toBe('R1');
    expect(comparisonRunBadge(3)).toBe('R4');
  });
});
