import { describe, test, expect } from 'vitest';
import { PALETTES } from '../../src/ui/shared/ThemeContext.jsx';

const THEME_NAMES = ['dark', 'light', 'highContrastDark'];

// Regression guard for exactly the kind of gap PR 2D's own D1 decision
// depends on: a token added to one theme's palette (usually 'dark', the
// one every component was originally written/tested against) and
// forgotten in the other two, which then silently falls back to
// `undefined` in that theme rather than erroring anywhere visible.
describe('PALETTES — every theme carries the same token set', () => {
  const keySets = Object.fromEntries(THEME_NAMES.map(name => [name, new Set(Object.keys(PALETTES[name]))]));

  test('dark, light, and highContrastDark all define the exact same keys', () => {
    const [first, ...rest] = THEME_NAMES;
    for (const name of rest) {
      const missingFromThis = [...keySets[first]].filter(k => !keySets[name].has(k));
      const extraInThis = [...keySets[name]].filter(k => !keySets[first].has(k));
      expect({ theme: name, missingFromThis, extraInThis }).toEqual({ theme: name, missingFromThis: [], extraInThis: [] });
    }
  });

  test.each(THEME_NAMES)('%s: every token value is a non-empty string (sd* node colors are {border,fill,text} objects of strings)', name => {
    for (const [key, value] of Object.entries(PALETTES[name])) {
      if (key.startsWith('sd') && typeof value === 'object') {
        for (const [subKey, subValue] of Object.entries(value)) {
          expect(typeof subValue, `${name}.${key}.${subKey}`).toBe('string');
          expect(subValue.length, `${name}.${key}.${subKey}`).toBeGreaterThan(0);
        }
        continue;
      }
      expect(typeof value, `${name}.${key}`).toBe('string');
      expect(value.length, `${name}.${key}`).toBeGreaterThan(0);
    }
  });
});

// UX-24 (PR 2D): polarity (+/-) and loop type (R/B) are model semantics,
// not status — a negative causal link or a balancing loop is not an
// error/warning/success. These regression-guard that separation: the new
// polarity tokens exist in every theme, are visually distinct from each
// other, and don't just alias the status tokens they replaced.
describe('polarityPositive/polarityNegative (UX-24)', () => {
  test.each(THEME_NAMES)('%s: both tokens are defined and distinct from each other', name => {
    const C = PALETTES[name];
    expect(C.polarityPositive).toBeTruthy();
    expect(C.polarityNegative).toBeTruthy();
    expect(C.polarityPositive).not.toBe(C.polarityNegative);
  });

  test.each(THEME_NAMES)('%s: neither polarity token aliases danger/warning/success', name => {
    const C = PALETTES[name];
    const statusTokens = [C.danger, C.warning, C.success];
    expect(statusTokens).not.toContain(C.polarityPositive);
    expect(statusTokens).not.toContain(C.polarityNegative);
  });
});

// UX-31/CR-41 (PR 2D): the StockNode replay heat ramp used to be a
// hard-coded, unthemed #ff4444..#44bb44 red/green pair. `heatHigh` (lerped
// against `accent`) replaces it — just needs to exist per theme and read
// as a real color distinct from accent (otherwise the ramp is a no-op).
describe('heatHigh (UX-31/CR-41)', () => {
  test.each(THEME_NAMES)('%s: heatHigh is defined and distinct from accent', name => {
    const C = PALETTES[name];
    expect(C.heatHigh).toBeTruthy();
    expect(C.heatHigh).not.toBe(C.accent);
  });
});
