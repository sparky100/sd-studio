import { evidenceSourceParts } from '../../shared/evidenceSource.js';
import { useTheme } from './ThemeContext.jsx';

// Renders an evidence record's free-text `source`, turning any web address in
// it into a link that opens in a new tab. One component for every surface
// that shows a record's source, so the safety rules (http/https only,
// noopener/noreferrer) cannot drift apart.
//
// `linksOnly` is for editor previews: the source text is already in the input
// beside it, so only the clickable URL is wanted there.
export default function EvidenceSource({ source, linksOnly = false, style, linkStyle }) {
  const { C: d } = useTheme();
  const parts = evidenceSourceParts(source);
  const shown = linksOnly ? parts.filter(part => part.type === 'link') : parts;
  if (shown.length === 0) return null;
  return (
    <span style={style}>
      {shown.map((part, index) => part.type === 'link'
        ? (
          <a
            key={index}
            href={part.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            title={part.href}
            style={{ color: d.accent, textDecoration: 'underline', wordBreak: 'break-all', ...linkStyle }}
          >{part.text}</a>
        )
        : <span key={index}>{part.text}</span>)}
    </span>
  );
}
