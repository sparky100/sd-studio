// shared/sourceLinks.js — turn an evidence record's free-text `source` into
// links a reader can follow (ADR-051).
//
// Sources are written as citations, often with the URL at the end:
//   'Ofgem, "Energy price cap" (accessed 17 October 2026), https://www.ofgem.gov.uk/…'
// so the field stays plain text and the links are found inside it. Only
// http and https URLs become links: anything else (javascript:, data:,
// file:, mailto:) stays as text, so an imported model cannot plant a
// script link on an evidence card or in the published documentation.

// A URL runs from http(s):// to the next whitespace, quote or angle bracket.
const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;
// Sentence punctuation that follows a URL in prose is not part of it.
const TRAILING = /[.,;:!?)\]}]+$/;

/** Returns the URL if it is a well-formed http(s) URL, otherwise null. */
export function safeExternalUrl(raw) {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;
  let url;
  try { url = new URL(text); } catch { return null; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (!url.hostname) return null;
  return url.href;
}

// Strip trailing punctuation, but keep a closing bracket that pairs with an
// opening one inside the URL (Wikipedia-style "…_(economics)").
function trimUrl(candidate) {
  let url = candidate;
  for (;;) {
    const m = url.match(TRAILING);
    if (!m) return url;
    const last = url[url.length - 1];
    const open = { ')': '(', ']': '[', '}': '{' }[last];
    if (open && url.split(open).length > url.split(last).length - 1) return url;
    url = url.slice(0, -1);
  }
}

/**
 * Splits source text into ordered parts: { text } for plain runs and
 * { text, url } for each safe link. Joining every part's text gives the
 * original string back, so renderers can show the citation unchanged.
 */
export function splitSourceText(source) {
  const text = typeof source === 'string' ? source : '';
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    const candidate = trimUrl(match[0]);
    const url = safeExternalUrl(candidate);
    if (!url) continue;
    if (match.index > last) parts.push({ text: text.slice(last, match.index) });
    parts.push({ text: candidate, url });
    last = match.index + candidate.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

/** The distinct safe links in a source, in the order they appear. */
export function extractSourceUrls(source) {
  const seen = new Set();
  const urls = [];
  for (const p of splitSourceText(source)) {
    if (p.url && !seen.has(p.url)) { seen.add(p.url); urls.push(p.url); }
  }
  return urls;
}

/** Short label for a link: host plus a trimmed path. */
export function sourceLinkLabel(url, max = 48) {
  try {
    const u = new URL(url);
    const label = `${u.hostname.replace(/^www\./, '')}${u.pathname === '/' ? '' : u.pathname}`;
    return label.length > max ? `${label.slice(0, max - 1)}…` : label;
  } catch {
    return url;
  }
}
