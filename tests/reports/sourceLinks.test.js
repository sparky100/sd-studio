import { describe, test, expect } from 'vitest';
import { safeExternalUrl, splitSourceText, extractSourceUrls, sourceLinkLabel } from '../../src/shared/sourceLinks.js';

describe('safeExternalUrl', () => {
  test('accepts http and https', () => {
    expect(safeExternalUrl('https://www.ofgem.gov.uk/x')).toBe('https://www.ofgem.gov.uk/x');
    expect(safeExternalUrl(' http://example.org ')).toBe('http://example.org/');
  });
  test('rejects other schemes and junk', () => {
    for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,<b>x</b>', 'file:///etc/passwd', 'mailto:a@b.c', 'ftp://x.org', 'not a url', '', null, undefined, 42]) {
      expect(safeExternalUrl(bad)).toBeNull();
    }
  });
});

describe('splitSourceText', () => {
  test('finds a URL at the end of a citation and drops trailing punctuation', () => {
    const src = 'Ofgem, "Price cap" (accessed 17 October 2026), https://www.ofgem.gov.uk/cap.';
    const parts = splitSourceText(src);
    expect(parts.map(p => p.text).join('')).toBe(src);
    expect(parts.filter(p => p.url).map(p => p.url)).toEqual(['https://www.ofgem.gov.uk/cap']);
  });
  test('keeps balanced brackets inside a URL but not a closing bracket around it', () => {
    expect(extractSourceUrls('see https://en.wikipedia.org/wiki/Elasticity_(economics)')).toEqual(['https://en.wikipedia.org/wiki/Elasticity_(economics)']);
    expect(extractSourceUrls('(source: https://example.org/a)')).toEqual(['https://example.org/a']);
  });
  test('leaves a javascript: link as plain text', () => {
    const parts = splitSourceText('click javascript:alert(1) now');
    expect(parts).toEqual([{ text: 'click javascript:alert(1) now' }]);
  });
  test('plain text with no URL is one part; empty gives none', () => {
    expect(splitSourceText('ONS 2021 census')).toEqual([{ text: 'ONS 2021 census' }]);
    expect(splitSourceText('')).toEqual([]);
    expect(splitSourceText(undefined)).toEqual([]);
  });
});

describe('extractSourceUrls', () => {
  test('returns distinct links in order', () => {
    expect(extractSourceUrls('a https://a.org/1; b https://b.org/2 and again https://a.org/1')).toEqual(['https://a.org/1', 'https://b.org/2']);
  });
});

describe('sourceLinkLabel', () => {
  test('host and path, without www, trimmed', () => {
    expect(sourceLinkLabel('https://www.gov.uk/stats')).toBe('gov.uk/stats');
    expect(sourceLinkLabel('https://example.org/')).toBe('example.org');
    expect(sourceLinkLabel(`https://example.org/${'x'.repeat(100)}`, 20)).toHaveLength(20);
  });
});
