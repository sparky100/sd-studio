import { describe, it, expect } from 'vitest';
import { loadHtml2canvas, isStaleAppError, StaleAppError } from '../../src/ui/shared/loadHtml2canvas.js';

describe('loadHtml2canvas', () => {
  it('returns the default export', async () => {
    const fn = () => {};
    expect(await loadHtml2canvas(async () => ({ default: fn }))).toBe(fn);
  });

  it('turns a failed chunk load (old build after a deploy) into a StaleAppError', async () => {
    const cause = new TypeError('Failed to fetch dynamically imported module: /assets/html2canvas-abc.js');
    const err = await loadHtml2canvas(async () => { throw cause; }).catch(e => e);
    expect(isStaleAppError(err)).toBe(true);
    expect(err).toBeInstanceOf(StaleAppError);
    expect(err.cause).toBe(cause);
    expect(err.message).toMatch(/Reload the page/);
  });

  it('does not mistake other errors for a stale app', () => {
    expect(isStaleAppError(new Error('unsupported color'))).toBe(false);
    expect(isStaleAppError(null)).toBe(false);
  });
});
