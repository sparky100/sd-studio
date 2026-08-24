import { describe, test, expect } from 'vitest';
import { colorForId, stableSeriesColor } from '../../src/ui/shared/charts/seriesColor.js';

const palette = ['#a', '#b', '#c', '#d'];

describe('colorForId', () => {
  test('is deterministic for the same id', () => {
    expect(colorForId('s1', palette)).toBe(colorForId('s1', palette));
  });
  test('stays within the given palette', () => {
    for (const id of ['s1', 'flow_2', 'aux-x', '']) {
      expect(palette).toContain(colorForId(id, palette));
    }
  });
});

// UX-39: colour assignment by fixed position in a series list, not a hash —
// the whole point is that it stays put regardless of what's currently
// hidden, so two lines never collide just because a hash happened to
// collide, and hiding one series never shifts every later one's colour.
describe('stableSeriesColor', () => {
  const seriesList = [{ key: 's1' }, { key: 's2' }, { key: 's3' }, { key: 's4' }, { key: 's5' }];

  test('assigns sequential palette slots by position in the full list', () => {
    expect(stableSeriesColor('s1', seriesList, palette)).toBe('#a');
    expect(stableSeriesColor('s2', seriesList, palette)).toBe('#b');
    expect(stableSeriesColor('s3', seriesList, palette)).toBe('#c');
    expect(stableSeriesColor('s4', seriesList, palette)).toBe('#d');
  });

  test('wraps around the palette once positions exceed its length', () => {
    expect(stableSeriesColor('s5', seriesList, palette)).toBe('#a'); // index 4 % 4 === 0
  });

  test('stays stable across hide/show toggles: color depends on the full list, not a filtered view', () => {
    const colorBefore = stableSeriesColor('s4', seriesList, palette);
    // Simulate s1/s2 being hidden — a naive "index within the visible
    // subset" scheme would renumber s3/s4/s5 here; the full seriesList
    // reference is what's passed in, so nothing shifts.
    const filtered = seriesList.filter(s => s.key !== 's1' && s.key !== 's2');
    const colorAfterHidingOthers = stableSeriesColor('s4', seriesList, palette); // still the full list
    expect(colorAfterHidingOthers).toBe(colorBefore);
    // Sanity: had the caller (incorrectly) indexed against the filtered
    // list instead, s4 would land on a different slot (position 1, not 3).
    expect(stableSeriesColor('s4', filtered, palette)).not.toBe(colorBefore);
  });

  test('two adjacent series never collide, unlike a hash could', () => {
    const colors = seriesList.map(s => stableSeriesColor(s.key, seriesList, palette));
    expect(new Set(colors).size).toBe(Math.min(seriesList.length, palette.length));
  });

  test('a key not present in the list falls back to the first palette slot rather than throwing', () => {
    expect(stableSeriesColor('unknown', seriesList, palette)).toBe('#a');
  });
});
