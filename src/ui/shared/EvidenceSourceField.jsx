// ui/shared/EvidenceSourceField.jsx — an evidence record's Source: the
// citation as an editable line, and every http(s) link in it as a link that
// opens the source in a new tab (ADR-051). Shared by the Draw Inspector's
// evidence card and the Define tab's Evidence card so the two stay alike.
import t from './tokens.js';
import { useTheme } from './ThemeContext.jsx';
import { IconExternalLink } from './Icon.jsx';
import { extractSourceUrls, sourceLinkLabel } from '../../shared/sourceLinks.js';

export default function EvidenceSourceField({ value, onChange, inStyle, style }) {
  const { C: d } = useTheme();
  const urls = extractSourceUrls(value || '');
  return (
    <div style={style}>
      <input
        type="text"
        value={value || ''}
        placeholder="Source: citation or link (https://…)"
        aria-label="Evidence source"
        onChange={e => onChange(e.target.value)}
        style={{ ...inStyle, width: '100%', boxSizing: 'border-box' }}
      />
      {urls.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginTop: '4px' }}>
          {urls.map(url => (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              title={url}
              aria-label={`Open source ${sourceLinkLabel(url)} in a new tab`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: t.fontSize.xs, color: d.accent, textDecoration: 'underline', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}
            >
              <IconExternalLink size={12} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{sourceLinkLabel(url)}</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
