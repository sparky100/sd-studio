import t from './tokens.js';

// Minimal markdown renderer for LLM-generated text: headers, bold/italic/code,
// bullet/numbered lists, and GFM-style pipe tables. Intentionally not a full
// CommonMark implementation.
function parseInline(text, keyPrefix) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|_[^_]+_)/g);
  return parts.filter(part => part !== '').map((part, i) => {
    const key = `${keyPrefix}-${i}`;
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={key}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`')) return <code key={key}>{part.slice(1, -1)}</code>;
    if ((part.startsWith('*') && part.endsWith('*')) || (part.startsWith('_') && part.endsWith('_'))) {
      return <em key={key}>{part.slice(1, -1)}</em>;
    }
    return part;
  });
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
              {parseInline(b.text, key)}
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
                        {parseInline(cell, `${key}-h-${ci}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((row, ri) => (
                    <tr key={`${key}-r-${ri}`}>
                      {b.header.map((_, ci) => (
                        <td key={`${key}-r-${ri}-${ci}`} style={cellStyle(b.aligns[ci])}>
                          {row[ci] !== undefined ? parseInline(row[ci], `${key}-r-${ri}-${ci}`) : ''}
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
              {b.items.map((item, j) => <li key={`${key}-${j}`} style={{ marginBottom: '4px' }}>{parseInline(item, `${key}-${j}`)}</li>)}
            </ul>
          );
        }
        if (b.type === 'ol') {
          return (
            <ol key={key} style={{ margin: `0 0 ${t.space.sm}`, paddingLeft: '20px' }}>
              {b.items.map((item, j) => <li key={`${key}-${j}`} style={{ marginBottom: '4px' }}>{parseInline(item, `${key}-${j}`)}</li>)}
            </ol>
          );
        }
        return <p key={key} style={{ margin: `0 0 ${t.space.sm}` }}>{parseInline(b.text, key)}</p>;
      })}
    </div>
  );
}
