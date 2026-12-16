// Loads html2canvas (the PNG capture library) on demand, and tells a stale
// app apart from a failed capture.
//
// html2canvas is a lazily loaded chunk with a content-hashed file name. When
// a new version is deployed while a tab is still open, the old page asks for
// the old chunk name, which no longer exists. Cloudflare Pages answers an
// unknown path with index.html, so the browser refuses it: "Expected a
// JavaScript-or-Wasm module script but the server responded with a MIME
// type of text/html". Retrying cannot help, because the browser remembers
// the failed import; only reloading the page picks up the new chunk names.
// So callers get a StaleAppError and can offer a reload instead of a vague
// "unavailable".

export class StaleAppError extends Error {
  constructor(cause) {
    super('Loop has been updated since this page was opened. Reload the page to continue.');
    this.name = 'StaleAppError';
    this.cause = cause;
  }
}

export function isStaleAppError(err) {
  return !!err && err.name === 'StaleAppError';
}

export async function loadHtml2canvas(importer = () => import('html2canvas')) {
  try {
    const mod = await importer();
    return mod.default ?? mod;
  } catch (err) {
    // Any failure to fetch or evaluate the chunk itself is a stale build or
    // a dropped connection; both are fixed by reloading the page.
    throw new StaleAppError(err);
  }
}
