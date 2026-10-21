// A small, pure Markdown → HTML renderer.
//
// The Overview page renders a model's notes with a React component
// (`src/ui/shared/Markdown.jsx`). This is the same syntax for the places
// that need an HTML *string* — the printed model documentation, for
// instance, which is opened in a print window rather than mounted in the
// app.
//
// Supported: #/##/### headers, paragraphs, -/* bullets, 1. numbered
// lists, GFM pipe tables, **bold**, *italic*, `code`, and [links](url).
// Deliberately not a full CommonMark implementation.
//
// Everything is escaped before the markup is applied, so a note can
// contain angle brackets, ampersands or a stray asterisk without
// breaking the document — and a link's URL is checked, so a note cannot
// smuggle a `javascript:` URL into the printed file.
//
// Pure: no DOM, no React, no Supabase.

function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Only these schemes and relative forms are allowed in a link. A note
// is the author's own text, but it ends up in a file that gets passed
// around, and a `javascript:` URL in a printed document is a trap.
function safeHref(url) {
  const u = String(url || '').trim();
  if (/^(https?:|mailto:)/i.test(u)) return u;
  if (u.startsWith('/') || u.startsWith('#') || u.startsWith('./') || u.startsWith('../')) return u;
  return null;
}

// The inline rules, applied to already-escaped text. The order matters:
// code spans first, so a `**` inside a code span is left alone.
function inline(text) {
  let out = esc(text);
  out = out.replace(/`([^`]+)`/g, (_, code) => `<code>${code}</code>`);
  out = out.replace(/\*\*([^*]+)\*\*/g, (_, bold) => `<strong>${bold}</strong>`);
  out = out.replace(/\*([^*]+)\*/g, (_, italic) => `<em>${italic}</em>`);
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, label, url) => {
    const href = safeHref(url);
    return href ? `<a href="${href}">${label}</a>` : whole;
  });
  return out;
}

// GFM pipe-table separator row — a header row is only treated as a table
// when the very next line is one of these, exactly as GitHub's own
// renderer disambiguates a table from a line that merely contains a "|".
const tableSeparatorRe = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

function splitTableRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  return s.split('|').map(cell => cell.trim());
}

function cellAlign(sepCell) {
  if (sepCell.startsWith(':') && sepCell.endsWith(':')) return 'center';
  if (sepCell.endsWith(':')) return 'right';
  if (sepCell.startsWith(':')) return 'left';
  return null;
}

/**
 * Renders Markdown as an HTML fragment.
 *
 * Returns a string of HTML — block-level elements only, so it can be
 * dropped inside a <div>.
 */
export function markdownToHtml(text) {
  if (text === null || text === undefined) return '';
  const lines = String(text).split('\n');
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    const header = line.match(/^(#{1,6})\s+(.*)$/);
    if (header) {
      const level = Math.min(header[1].length, 6);
      out.push(`<h${level}>${inline(header[2])}</h${level}>`);
      i++;
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && tableSeparatorRe.test(lines[i + 1])) {
      const headerCells = splitTableRow(line);
      const aligns = splitTableRow(lines[i + 1]).map(cellAlign);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      const head = headerCells
        .map((cell, n) => `<th${aligns[n] ? ` style="text-align:${aligns[n]}"` : ''}>${inline(cell)}</th>`)
        .join('');
      const body = rows
        .map(row => `<tr>${headerCells
          .map((_, n) => `<td${aligns[n] ? ` style="text-align:${aligns[n]}"` : ''}>${inline(row[n] ?? '')}</td>`)
          .join('')}</tr>`)
        .join('');
      out.push(`<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`);
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i++;
      }
      out.push(`<ul>${items.map(item => `<li>${inline(item)}</li>`).join('')}</ul>`);
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      out.push(`<ol>${items.map(item => `<li>${inline(item)}</li>`).join('')}</ol>`);
      continue;
    }

    const para = [];
    while (
      i < lines.length && lines[i].trim()
      && !/^(#{1,6})\s+/.test(lines[i])
      && !/^\s*[-*]\s+/.test(lines[i])
      && !/^\s*\d+\.\s+/.test(lines[i])
      && !(lines[i].includes('|') && i + 1 < lines.length && tableSeparatorRe.test(lines[i + 1]))
    ) {
      para.push(lines[i].trim());
      i++;
    }
    if (para.length) out.push(`<p>${inline(para.join(' '))}</p>`);
  }

  return out.join('\n');
}

export default markdownToHtml;
