// Blob + synthetic-anchor download trigger — shared by every plain-text
// (CSV, etc.) export in the app. Extracted out of ResultsTable.jsx once a
// second call site (TableTab.jsx's "Download CSV") came along; the pure
// text-building side of an export stays in src/reports/ (see csvExport.js's
// own header comment), this is just the browser-only trigger.
export function downloadText(text, filename, mimeType) {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
