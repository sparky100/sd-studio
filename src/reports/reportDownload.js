// Browser-side triggers for the report and documentation exports.
//
// The text/HTML building side of these lives in src/reports/ (pure); this
// is only the browser plumbing.
//
// PDF: there is no PDF library in the app, and adding one (docx was
// dropped in Sprint S6 over a Vite bundling incompatibility) is a
// dependency this does not need. The route taken instead is the one the
// sprint log already describes — "HTML + browser print-to-PDF" — but
// *finished*: the report opens in its own print-ready window and the
// browser's print dialog is opened straight away, so "Save as PDF" is
// the next click rather than a hunt through the app's menus. The browser
// is already a PDF engine, and this way the output is exactly what the
// user sees on screen.

/**
 * Reads a Blob as text.
 *
 * Node's global Blob has .text(); jsdom's minimal Blob polyfill does not,
 * but it does have FileReader — so fall back to that, which makes the
 * same code work under `npm test` (node) and `npm run test:ui` (jsdom).
 * (The same fallback is needed in the app itself: the report is built as
 * a Blob and then read back as HTML to open it in a print window.)
 */
export function blobToText(blob) {
  if (typeof blob.text === 'function') return blob.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

/**
 * Downloads a Blob under a filename.
 */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Opens an HTML document in a new window, ready to print.
 *
 * Returns false when the browser blocked the window (a popup blocker, or
 * a sandboxed iframe) — the caller then falls back to downloading the
 * HTML, which the user can open and print themselves.
 */
export function openPrintableHtml(html, title) {
  const win = window.open('', '_blank');
  if (!win) return false;
  try {
    win.document.open();
    win.document.write(html);
    win.document.close();
  } catch (_) {
    return false;
  }
  if (title) {
    try { win.document.title = title; } catch (_) { /* ignore */ }
  }
  return true;
}

/**
 * Opens an HTML document in a new window and starts the browser's print
 * dialog (where "Save as PDF" is one of the destinations).
 *
 * The print call has to be made *on the new window*, not on the opener,
 * so the window reference is kept here rather than being opened twice.
 * The call is deferred by a tick so the new document has laid out before
 * the dialog opens — calling print() before that can silently do nothing
 * in some browsers.
 *
 * Returns false when the browser blocked the window (a popup blocker, or
 * a sandboxed iframe) — the caller then falls back to downloading the
 * HTML, which the user can open and print themselves.
 */
export function openAndPrintHtml(html, title) {
  const win = window.open('', '_blank');
  if (!win) return false;
  try {
    win.document.open();
    win.document.write(html);
    win.document.close();
  } catch (_) {
    return false;
  }
  if (title) {
    try { win.document.title = title; } catch (_) { /* ignore */ }
  }
  setTimeout(() => {
    try { win.focus(); win.print(); } catch (_) { /* ignore */ }
  }, 300);
  return true;
}

/**
 * Turns a model name into a safe filename stem.
 */
export function safeFileStem(name) {
  return String(name || 'model')
    .replace(/[^\w\-. ]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60) || 'model';
}
