import { useState } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';

// The Health panel's view of the "Loop polarity uncertain" warning.
//
// The validator's one-line message names a few links; this row lets the
// modeller act on all of them: each link opens (the arrow if one is drawn,
// else the variable whose equation reads it), and a drawn sign that nobody
// has confirmed can be confirmed for all listed arrows at once. Data comes
// from validation.polarityUncertainty (src/engine/polarityUncertainty.js).

const SHOWN = 5;
const MAX_LISTED = 60;

const KINDS = [['stocks', 'stock'], ['flows', 'flow'], ['auxiliaries', 'auxiliary'], ['constants', 'constant'], ['tableFunctions', 'tableFunction']];

function loopsMarked(uncertain, total, truncated) {
  const loops = `${total} loop${total === 1 ? '' : 's'}`;
  if (uncertain === total) return total === 1 ? 'The only loop is' : truncated ? `All of the first ${loops} found are` : `All ${loops} are`;
  return `${uncertain} of ${truncated ? `the first ${loops} found` : loops} ${uncertain === 1 ? 'is' : 'are'}`;
}

export function unconfirmedDrawnLinks(model, summary) {
  const drawn = new Map((model.causalLinks || []).map(l => [l.id, l]));
  return (summary?.links || [])
    .map(l => l.causalLinkId && drawn.get(l.causalLinkId))
    .filter(l => l && (l.polarity === '+' || l.polarity === '-') && l.polaritySource !== 'manual');
}

export default function PolarityUncertaintyRow({ summary, model = {}, onSelect, onConfirmSigns, rowStyle }) {
  const { C: d } = useTheme();
  const [showAll, setShowAll] = useState(false);
  const { loopCount, uncertainCount, truncated, links } = summary;

  const kindOf = id => {
    for (const [list, kind] of KINDS) if ((model[list] || []).some(v => v.id === id)) return kind;
    return null;
  };
  const open = link => {
    if (!onSelect) return;
    if (link.causalLinkId) onSelect(link.causalLinkId, 'causalLink');
    else if (link.toId && kindOf(link.toId)) onSelect(link.toId, kindOf(link.toId));
  };
  const unconfirmed = unconfirmedDrawnLinks(model, summary);

  const linkButton = { background: 'none', border: 'none', padding: 0, font: 'inherit', color: 'inherit', textAlign: 'left', textDecoration: 'underline', cursor: onSelect ? 'pointer' : 'default', overflowWrap: 'anywhere' };
  const muted = { color: d.textMuted };
  const visible = showAll ? links.slice(0, MAX_LISTED) : links.slice(0, SHOWN);
  const hidden = links.length - visible.length;

  return (
    <div style={{ ...rowStyle, overflowWrap: 'anywhere' }} data-testid="polarity-uncertainty">
      <div>
        <strong>Loop polarity uncertain:</strong>{' '}
        {loopsMarked(uncertainCount, loopCount, truncated)} marked R?/B?. Each has a link whose sign Loop can&apos;t check from the equation and nobody has confirmed, so its
        reinforcing/balancing label is provisional.
      </div>
      <div style={{ marginTop: t.space.xs, ...muted }}>
        {links.length === 1 ? 'The link behind this:' : `${links.length} links are behind this. Those in the most loops:`}
      </div>
      <ul style={{ margin: `2px 0 0`, paddingLeft: '1.2em' }}>
        {visible.map(link => (
          <li key={link.id} style={{ padding: '1px 0' }}>
            {onSelect
              ? <button type="button" onClick={() => open(link)} style={linkButton}
                  title={link.causalLinkId ? 'Open this arrow to check its sign' : 'No arrow is drawn: opens the variable whose equation reads it'}>
                  {link.fromName} → {link.toName}
                </button>
              : <span>{link.fromName} → {link.toName}</span>}
            <span style={muted}>
              {' · '}{link.loops} loop{link.loops === 1 ? '' : 's'}
              {link.polarity ? ` · drawn ${link.polarity === '-' ? '−' : '+'}` : link.causalLinkId ? '' : ' · equation only'}
            </span>
          </li>
        ))}
      </ul>
      {(hidden > 0 || showAll) && links.length > SHOWN && (
        <button type="button" onClick={() => setShowAll(v => !v)} style={{ ...linkButton, color: d.accent, marginTop: '2px' }}>
          {showAll ? 'Show fewer' : `Show ${Math.min(hidden, MAX_LISTED - SHOWN)} more link${hidden === 1 ? '' : 's'}`}
        </button>
      )}
      {showAll && links.length > MAX_LISTED && <div style={muted}>and {links.length - MAX_LISTED} more</div>}
      <div style={{ marginTop: t.space.xs, ...muted }}>
        Open a link and set or confirm its sign. A loop loses its ? once every such link in it is settled.
      </div>
      {onConfirmSigns && unconfirmed.length > 0 && (
        <button type="button" onClick={() => onConfirmSigns(unconfirmed.map(l => l.id))}
          title="Marks the + / − already drawn on these arrows as checked by you. Undo reverses it."
          style={{ marginTop: t.space.xs, padding: '6px 10px', minHeight: '32px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: 'none', color: d.accent, cursor: 'pointer', fontSize: t.fontSize.xs, maxWidth: '100%', whiteSpace: 'normal', textAlign: 'left' }}>
          Confirm the drawn signs on {unconfirmed.length} arrow{unconfirmed.length === 1 ? '' : 's'}
        </button>
      )}
    </div>
  );
}
