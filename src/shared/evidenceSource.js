// Evidence records carry a free-text `source` (a dataset, publication or
// expert judgment). People routinely paste a URL into it — sometimes on its
// own, sometimes after the citation ("ONS 2025; https://…"). This module
// finds those links so every surface can show the source as something a
// reader can actually open, without ever turning a `javascript:` string into
// a clickable anchor.
//
// Pure: no DOM, no React, no Supabase. Shared by the editors (Inspector and
// Define), the printed model documentation and the published simulator's
// documentation.

const URL_IN_TEXT = /https?:\/\/[^\s<>"'`]+/gi;

// A URL that ends a sentence normally arrives with its punctuation attached
// ("https://example.com/data."). Strip the punctuation that cannot belong to
// the address, but keep a closing bracket when the URL opened one — Wikipedia
// links legitimately end in ")".
function trimTrailing(url) {
  let out = String(url || '');
  while (/[.,;:!?]$/.test(out)) out = out.slice(0, -1);
  for (const [open, close] of [['(', ')'], ['[', ']'], ['{', '}']]) {
    while (out.endsWith(close)) {
      const opens = (out.match(new RegExp(`\\${open}`, 'g')) || []).length;
      const closes = (out.match(new RegExp(`\\${close}`, 'g')) || []).length;
      if (closes <= opens) break;
      out = out.slice(0, -1);
    }
  }
  return out;
}

function safeHref(candidate) {
  try {
    const url = new URL(candidate);
    // Only the web. `javascript:`, `data:` and `vbscript:` never get this far
    // because the matcher only accepts http(s), but keep the guard explicit:
    // this function is the one place a source becomes an anchor.
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * The first safe web address inside a source string, normalised, or null.
 * Used by an editor to decide whether to offer an "open" link.
 */
export function evidenceSourceUrl(value) {
  const text = String(value || '');
  URL_IN_TEXT.lastIndex = 0;
  let match;
  while ((match = URL_IN_TEXT.exec(text))) {
    const href = safeHref(trimTrailing(match[0]));
    if (href) return href;
  }
  return null;
}

/**
 * Split a source string into plain text and safe link parts, in order.
 *
 * Returns `[{ type: 'text', text }]` or `[{ type: 'link', text, href }]`
 * entries, so a React surface can render anchors and a string renderer can
 * emit HTML or Markdown from the same decision.
 */
export function evidenceSourceParts(value) {
  const text = String(value || '');
  if (!text) return [];
  const parts = [];
  let last = 0;
  URL_IN_TEXT.lastIndex = 0;
  let match;
  while ((match = URL_IN_TEXT.exec(text))) {
    const candidate = trimTrailing(match[0]);
    const href = safeHref(candidate);
    if (!href) continue;
    if (match.index > last) parts.push({ type: 'text', text: text.slice(last, match.index) });
    parts.push({ type: 'link', text: candidate, href });
    last = match.index + candidate.length;
    URL_IN_TEXT.lastIndex = last;
  }
  if (last < text.length) parts.push({ type: 'text', text: text.slice(last) });
  return parts;
}

/** Whether a source string contains an openable web address. */
export function hasEvidenceSourceLink(value) {
  return evidenceSourceUrl(value) !== null;
}
