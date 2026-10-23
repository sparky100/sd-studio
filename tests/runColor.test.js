import { describe, it, expect } from 'vitest';
import { runColor } from '../src/ui/shared/charts/seriesColor.js';
import t from '../src/ui/shared/tokens.js';

describe('runColor', () => {
  it('gives the viewed run and each comparison run a different colour', () => {
    const colours = [-1, 0, 1, 2, 3, 4, 5].map(i => runColor(i, t.chartColors));
    expect(new Set(colours).size).toBe(colours.length);
  });
  it('starts at the first palette hue for the viewed run', () => {
    expect(runColor(-1, t.chartColors)).toBe(t.chartColors[0]);
  });
});
