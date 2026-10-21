// Session handoff from a sibling app (Compass): a link that carries a
// Supabase session the other app already established, so the user lands
// in Loop signed in.
//
// The tokens belong in the URL FRAGMENT (`#access_token=…&refresh_token=…`).
// A fragment is never sent to a server, so it does not end up in a proxy,
// CDN or server access log, or in a Referer header. The query string
// (`?access_token=…`) — where Compass has historically put them — is all
// of those things (review finding CR-26). It is still read, so existing
// Compass links keep working until Compass moves to the fragment; once it
// has, LEGACY_QUERY_HANDOFF can be switched off.
//
// Either way the tokens are stripped from the address bar BEFORE anything
// asynchronous happens: the old code only removed them after a successful
// setSession, so a failed handoff left them sitting in the URL and in the
// browser history.
//
// Pure apart from its input: no window, no Supabase.

export const LEGACY_QUERY_HANDOFF = true;

const TOKEN_KEYS = ['access_token', 'refresh_token'];

/**
 * Reads handoff tokens from a URL and returns the URL without them.
 *
 * Returns { tokens, cleanUrl, source }:
 *   tokens   — { access_token, refresh_token } when BOTH are present, else null
 *   cleanUrl — the path + query + fragment with every token key removed
 *              (from both places, whichever carried them), or null when
 *              the URL had none and does not need rewriting
 *   source   — 'fragment' | 'query' | null
 */
export function takeHandoffTokens(href, { allowQuery = LEGACY_QUERY_HANDOFF } = {}) {
  const url = new URL(href);
  const hashParams = new URLSearchParams(url.hash.startsWith('#') ? url.hash.slice(1) : url.hash);
  const queryParams = url.searchParams;

  const fromHash = { access_token: hashParams.get('access_token'), refresh_token: hashParams.get('refresh_token') };
  const fromQuery = { access_token: queryParams.get('access_token'), refresh_token: queryParams.get('refresh_token') };

  let tokens = null;
  let source = null;
  if (fromHash.access_token && fromHash.refresh_token) {
    tokens = fromHash;
    source = 'fragment';
  } else if (allowQuery && fromQuery.access_token && fromQuery.refresh_token) {
    tokens = fromQuery;
    source = 'query';
  }

  // Strip every token key from both places — including a lone or
  // disallowed one, which is still a credential in the address bar.
  const hadAny = TOKEN_KEYS.some(k => hashParams.has(k) || queryParams.has(k));
  if (!hadAny) return { tokens, cleanUrl: null, source };

  for (const k of TOKEN_KEYS) { hashParams.delete(k); queryParams.delete(k); }
  // Implicit-grant companions that only make sense alongside the tokens.
  for (const k of ['expires_in', 'expires_at', 'token_type', 'type', 'provider_token', 'provider_refresh_token']) {
    if (source === 'fragment') hashParams.delete(k);
  }
  const query = queryParams.toString();
  const hash = hashParams.toString();
  const cleanUrl = `${url.pathname}${query ? `?${query}` : ''}${hash ? `#${hash}` : ''}`;
  return { tokens, cleanUrl, source };
}
