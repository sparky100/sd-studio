import { describe, test, expect } from 'vitest';
import {
  evidenceSourceUrl,
  evidenceSourceParts,
  hasEvidenceSourceLink,
} from '../../src/shared/evidenceSource.js';

describe('evidenceSource — finding a web address in a record’s source', () => {
  test('a bare URL is found and normalised', () => {
    expect(evidenceSourceUrl('https://example.com/report')).toBe('https://example.com/report');
  });

  test('a URL after a citation is found', () => {
    expect(evidenceSourceUrl('ONS 2025; https://example.com/report')).toBe('https://example.com/report');
  });

  test('sentence punctuation is not part of the link', () => {
    const parts = evidenceSourceParts('See https://example.com/data.');
    expect(parts).toEqual([
      { type: 'text', text: 'See ' },
      { type: 'link', text: 'https://example.com/data', href: 'https://example.com/data' },
      { type: 'text', text: '.' },
    ]);
  });

  test('a bracket that the URL opened is kept, an unmatched one is not', () => {
    expect(evidenceSourceUrl('https://en.wikipedia.org/wiki/Foo_(bar)')).toBe('https://en.wikipedia.org/wiki/Foo_(bar)');
    expect(evidenceSourceParts('(see https://example.com/data)').map(p => p.text).join('')).toBe('(see https://example.com/data)');
    expect(evidenceSourceUrl('(see https://example.com/data)')).toBe('https://example.com/data');
  });

  test('plain text has no link', () => {
    expect(evidenceSourceUrl('National Grid')).toBeNull();
    expect(hasEvidenceSourceLink('National Grid')).toBe(false);
    expect(evidenceSourceParts('National Grid')).toEqual([{ type: 'text', text: 'National Grid' }]);
  });

  test('only http and https become links', () => {
    for (const source of ['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'mailto:someone@example.com']) {
      expect(evidenceSourceUrl(source)).toBeNull();
      expect(hasEvidenceSourceLink(source)).toBe(false);
      expect(evidenceSourceParts(source).some(part => part.type === 'link')).toBe(false);
    }
  });

  test('empty and missing sources are harmless', () => {
    expect(evidenceSourceParts('')).toEqual([]);
    expect(evidenceSourceParts(null)).toEqual([]);
    expect(evidenceSourceUrl(undefined)).toBeNull();
  });

  test('every address in a source is returned, in order', () => {
    const parts = evidenceSourceParts('https://a.example/1 and https://b.example/2');
    expect(parts.filter(part => part.type === 'link').map(part => part.href)).toEqual([
      'https://a.example/1',
      'https://b.example/2',
    ]);
  });
});
