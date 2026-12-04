import { Fragment } from 'react';
import t from './tokens.js';

// Minimal markdown renderer for LLM-generated text: headers, bold/italic/code,
// bullet/numbered lists, and GFM-style pipe tables. Intentionally not a full
// CommonMark implementation.
//
// Variable names are snake_case, and the answers that pass through here are
// full of them ("waiting_homes / minimum_delivery_time"). Two rules keep a
// name literal:
// - `_` only opens or closes emphasis at a word boundary, as in CommonMark,
//   so the underscores inside a name are never markup. `*` emphasis needs a
//   non-space next to each marker, so "a * b * c" in a formula stays a product.
// - A bare snake_case identifier is shown in code style, like a backticked
//   one, so a name reads as a name wherever the answer forgot the backticks.
const INLINE_RE = new RegExp([
  '\\*\\*[^*]+\\*\\*',  // **bold**
  '`[^`]+`',  // `code`
  '\\*[^*\\s](?:[^*]*[^*\\s])?\\*',  // *italic*
  '(?<![A-Za-z0-9_])_[^_\\s](?:[^_]*[^_\\s])?_(?![A-Za-z0-9_])',  // _italic_
].join('|'), 'g');

// A letter-led word with at least one inner underscore: waiting_homes,
// jobs_per_team, budget_floor2. Not _private, not trailing_, not snake__.
const IDENTIFIER_RE = /(?<![A-Za-z0-9_])([A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+)(?![A-Za-z0-9_])/g;

function codeStyle(d) {
  return {
    fontFamily: t.fontMono,
    fontSize: '0.92em',
    background: d?.surfaceAlt || 'rgba(127, 127, 127, 0.12)',
    borderRadius: '3px',
    padding: '0 3px',
  };
}

function withIdentifiers(text, keyPrefix, d) {
  const parts = text.split(IDENTIFIER_RE);
  if (parts.length === 1) return text;
  // split with one capture group alternates: plain, name, plain, name, ...
  return parts.map((part, i) => (i % 2 === 1
    ? <code key={`${keyPrefix}-id-${i}`} style={codeStyle(d)}>{part}</code>
    : part)).filter(part => part !== '');
}

export function parseInline(text, keyPrefix, d) {
  const out = [];
  let last = 0;
  let n = 0;
  const plain = (str) => {
    const key = `${keyPrefix}-${n++}`;
    const rendered = withIdentifiers(str, key, d);
    out.push(typeof rendered === 'string' ? rendered : <Fragment key={key}>{rendered}</Fragment>);
  };
  for (const match of text.matchAll(INLINE_RE)) {
    const part = match[0];
    if (match.index > last) plain(text.slice(last, match.index));
    const key = `${keyPrefix}-${n++}`;
    if (part.startsWith('**')) out.push(<strong key={key}>{withIdentifiers(part.slice(2, -2), key, d)}</strong>);
    else if (part.startsWith('`')) out.push(<code key={key} style={codeStyle(d)}>{part.slice(1, -1)}</code>);
    else out.push(<em key={key}>{withIdentifiers(part.slice(1, -1), key, d)}</em>);
    last = match.index + part.length;
  }
  if (last < text.length) plain(text.slice(last));
  return out;
}

// GFM pipe-table separator row — a header row is only treated as a table
// when the very next line is one of these (e.g. "| --- | :---: |"),
// exactly how GitHub's own renderer disambiguates a table from a plain
// line that merely happens to contain a "|". Each segment is dashes with
// optional leading/trailing colons (alignment markers) — nothing else, so
// this can never misfire on a bullet/paragraph line.
const tableSeparatorRe = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

function splitTableRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  return s.split('|').map(cell => cell.trim());
}

function cellAlign(sepCell) {
  const left = sepCell.startsWith(':');
  const right = sepCell.endsWith(':');
  if (left && right) return 'center';
  if (right) return 'right';
  if (left) return 'left';
  return null;
}

function parseBlocks(text) {
  const lines = text.split('\n');
  const blocks = [];
  const headerRe = /^(#{1,6})\s+(.*)$/;
  const ulRe = /^\s*[-*]\s+(.*)$/;
  const olRe = /^\s*\d+\.\s+(.*)$/;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    const header = line.match(headerRe);
    if (header) {
      blocks.push({ type: 'header', level: header[1].length, text: header[2] });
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
      blocks.push({ type: 'table', header: headerCells, aligns, rows });
      continue;
    }

    if (ulRe.test(line)) {
      const items = [];
      while (i < lines.length && ulRe.test(lines[i])) { items.push(lines[i].match(ulRe)[1]); i++; }
      blocks.push({ type: 'ul', items });
      continue;
    }

    if (olRe.test(line)) {
      const items = [];
      while (i < lines.length && olRe.test(lines[i])) { items.push(lines[i].match(olRe)[1]); i++; }
      blocks.push({ type: 'ol', items });
      continue;
    }

    const paraLines = [];
    while (
      i < lines.length && lines[i].trim() && !headerRe.test(lines[i]) && !ulRe.test(lines[i]) && !olRe.test(lines[i])
      // Also stop before a table's own header row (no blank line required
      // between a paragraph and a table that immediately follows it) --
      // otherwise this loop would swallow that row into the paragraph's
      // text before the outer loop ever gets a chance to detect the table.
      && !(lines[i].includes('|') && i + 1 < lines.length && tableSeparatorRe.test(lines[i + 1]))
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push({ type: 'p', text: paraLines.join(' ') });
  }
  return blocks;
}

export default function Markdown({ text, d, style }) {
  if (!text) return null;
  const blocks = parseBlocks(text);
  const headerSize = { 1: t.fontSize.lg, 2: t.fontSize.md, 3: t.fontSize.base };

  return (
    <div style={{ fontSize: t.fontSize.sm, lineHeight: t.lineHeight.loose, color: d.text, ...style }}>
      {blocks.map((b, idx) => {
        const key = `b-${idx}`;
        if (b.type === 'header') {
          return (
            <div
              key={key}
              style={{
                fontSize: headerSize[b.level] || t.fontSize.sm,
                fontWeight: t.fontWeight.semibold,
                color: d.text,
                margin: idx === 0 ? `0 0 ${t.space.sm}` : `${t.space.lg} 0 ${t.space.sm}`,
              }}
            >
              {parseInline(b.text, key, d)}
            </div>
          );
        }
        if (b.type === 'table') {
          const cellStyle = (align) => ({
            textAlign: align || 'left', padding: '4px 10px', borderBottom: `1px solid ${d.border}`,
          });
          return (
            <div key={key} style={{ margin: `0 0 ${t.space.sm}`, overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', fontSize: t.fontSize.sm }}>
                <thead>
                  <tr>
                    {b.header.map((cell, ci) => (
                      <th key={`${key}-h-${ci}`} style={{ ...cellStyle(b.aligns[ci]), fontWeight: t.fontWeight.semibold, color: d.text }}>
                        {parseInline(cell, `${key}-h-${ci}`, d)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((row, ri) => (
                    <tr key={`${key}-r-${ri}`}>
                      {b.header.map((_, ci) => (
                        <td key={`${key}-r-${ri}-${ci}`} style={cellStyle(b.aligns[ci])}>
                          {row[ci] !== undefined ? parseInline(row[ci], `${key}-r-${ri}-${ci}`, d) : ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (b.type === 'ul') {
          return (
            <ul key={key} style={{ margin: `0 0 ${t.space.sm}`, paddingLeft: '20px' }}>
              {b.items.map((item, j) => <li key={`${key}-${j}`} style={{ marginBottom: '4px' }}>{parseInline(item, `${key}-${j}`, d)}</li>)}
            </ul>
          );
        }
        if (b.type === 'ol') {
          return (
            <ol key={key} style={{ margin: `0 0 ${t.space.sm}`, paddingLeft: '20px' }}>
              {b.items.map((item, j) => <li key={`${key}-${j}`} style={{ marginBottom: '4px' }}>{parseInline(item, `${key}-${j}`, d)}</li>)}
            </ol>
          );
        }
        return <p key={key} style={{ margin: `0 0 ${t.space.sm}` }}>{parseInline(b.text, key, d)}</p>;
      })}
    </div>
  );
}
