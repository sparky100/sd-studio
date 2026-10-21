import { describe, test, expect } from 'vitest';
import { takeHandoffTokens } from '../../src/ui/sessionHandoff.js';

// CR-26: handoff tokens in the query string reach server, proxy and CDN
// logs and the Referer header; the fragment reaches none of them.
describe('takeHandoffTokens', () => {
  test('reads the tokens from the fragment, and strips them', () => {
    const r = takeHandoffTokens('https://loop.test/project/m1#access_token=A&refresh_token=R');
    expect(r.tokens).toEqual({ access_token: 'A', refresh_token: 'R' });
    expect(r.source).toBe('fragment');
    expect(r.cleanUrl).toBe('/project/m1');
  });

  test('still reads the legacy query-string form, and strips it', () => {
    const r = takeHandoffTokens('https://loop.test/project/m1?access_token=A&refresh_token=R&tab=run');
    expect(r.tokens).toEqual({ access_token: 'A', refresh_token: 'R' });
    expect(r.source).toBe('query');
    expect(r.cleanUrl).toBe('/project/m1?tab=run');
  });

  test('the query form can be switched off, and is still stripped', () => {
    const r = takeHandoffTokens('https://loop.test/project/m1?access_token=A&refresh_token=R', { allowQuery: false });
    expect(r.tokens).toBeNull();
    expect(r.cleanUrl).toBe('/project/m1');
  });

  test('the fragment wins when both are present', () => {
    const r = takeHandoffTokens('https://loop.test/p?access_token=Q&refresh_token=Q#access_token=F&refresh_token=F');
    expect(r.tokens.access_token).toBe('F');
    expect(r.cleanUrl).toBe('/p');
  });

  test('a lone token is not a session, but is still removed from the address bar', () => {
    const r = takeHandoffTokens('https://loop.test/p#access_token=A');
    expect(r.tokens).toBeNull();
    expect(r.cleanUrl).toBe('/p');
  });

  test('implicit-grant companions in the fragment go with the tokens; other fragment keys stay', () => {
    const r = takeHandoffTokens('https://loop.test/p#access_token=A&refresh_token=R&expires_in=3600&token_type=bearer&view=run');
    expect(r.cleanUrl).toBe('/p#view=run');
  });

  test('a URL with no tokens needs no rewrite', () => {
    const r = takeHandoffTokens('https://loop.test/project/m1?tab=run#x');
    expect(r).toEqual({ tokens: null, cleanUrl: null, source: null });
  });
});
