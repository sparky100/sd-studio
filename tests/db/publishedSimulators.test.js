// The published simulator's public address and embed snippet
// (src/db/publishedSimulators.js).
import { describe, test, expect } from 'vitest';
import { simulatorUrl, simulatorEmbedSnippet } from '../../src/db/publishedSimulators.js';

describe('simulatorUrl', () => {
  test('is the /s/{id} path on the given origin', () => {
    expect(simulatorUrl('m1', 'https://loop.example.com')).toBe('https://loop.example.com/s/m1');
  });

  test('uses the current origin when none is given', () => {
    expect(simulatorUrl('m1')).toMatch(/\/s\/m1$/);
  });
});

describe('simulatorEmbedSnippet', () => {
  test('is an iframe pointing at the simulator', () => {
    const snippet = simulatorEmbedSnippet('m1', 'https://loop.example.com');
    expect(snippet).toContain('src="https://loop.example.com/s/m1"');
    expect(snippet.startsWith('<iframe')).toBe(true);
    expect(snippet.endsWith('</iframe>')).toBe(true);
  });

  // An iframe, not a script tag: the simulator is a full page with its
  // own styles, and a script embed would have to inject them into the
  // host's DOM — which is how a third-party widget ends up breaking the
  // site it is embedded in. The iframe also means the host page cannot
  // see anything inside it.
  test('is an iframe rather than a script embed', () => {
    expect(simulatorEmbedSnippet('m1', 'https://x.test')).not.toContain('<script');
  });

  test('takes a size, and lazy-loads', () => {
    const snippet = simulatorEmbedSnippet('m1', 'https://x.test', { width: '640px', height: 480 });
    expect(snippet).toContain('width="640px"');
    expect(snippet).toContain('height="480"');
    expect(snippet).toContain('loading="lazy"');
  });
});
