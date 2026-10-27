import { useState, useMemo, useRef, useEffect } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { IconTrash } from '../../shared/Icon.jsx';
import { causalLinkBasis } from '../../../engine/causalLinkBasis.js';

// Every individual causal link, flat (not the discovered loops — see
// LoopsSection.jsx) — the direct way to find and delete a specific link
// without needing to tap its exact curve on canvas, which gets unreliable
// once more than a few links cross/overlap (especially on a phone).
// Content-only (no CollapsibleSection/card chrome of its own) — ModelTab.jsx
// wraps this in a CollapsibleSection; the readOnly floating LoopsPanel.jsx
// wraps it in its own simpler header instead. Both share this one
// implementation of the filter/sort/row logic (Step 4, design-panel-
// consolidation sprint) rather than duplicating it.
//
// `variables` is every stock/flow/auxiliary/constant in the model (id+name)
// — the type-ahead's search universe. Deliberately not narrowed to "only
// variables that already have a link": the point of the filter is to
// answer "does X have any links at all", which has to work even when the
// answer is zero.
//
// A row's from/to name is a real <button> when clickable (Step 5's
// keyboard-access audit) — not a <span onClick>, which a keyboard-only
// user can't reach at all. Unstyled to read as plain inline text (same
// "real button, reset to look like text" trick ValidationPanel.jsx's own
// header row comment describes) rather than a `<span role="button">` that
// would need its own onKeyDown for Enter/Space; a real button gets that,
// and tab-order placement, for free. Renders as a bare span when nothing
// would happen on click (no onSelect, or this endpoint's kind couldn't be
// resolved) — no point in a focusable no-op.
function NameSpan({ name, onClick }) {
  if (!onClick) return <span>{name}</span>;
  return (
    <button
      onClick={onClick}
      style={{ background: 'none', border: 'none', padding: 0, margin: 0, font: 'inherit', color: 'inherit', cursor: 'pointer' }}
    >{name}</button>
  );
}

export default function LinksSection({ model = {}, causalLinks, variables, onSelect, onDeleteLink }) {
  const { C: d } = useTheme();
  const [filterText, setFilterText] = useState('');
  const [filterVariableId, setFilterVariableId] = useState(null);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [sortByPolarity, setSortByPolarity] = useState(false);
  const [hoveredLinkId, setHoveredLinkId] = useState(null);
  const [focusedLinkId, setFocusedLinkId] = useState(null);
  const inputRef = useRef(null);
  const basisById = useMemo(() => new Map(causalLinks.map(link => [link.id, causalLinkBasis(model, link)])), [model, causalLinks]);

  const suggestions = useMemo(() => {
    if (!filterText || filterVariableId) return [];
    const q = filterText.toLowerCase();
    return variables.filter(v => v.name.toLowerCase().includes(q)).slice(0, 8);
  }, [filterText, filterVariableId, variables]);

  const filtered = filterVariableId
    ? causalLinks.filter(l => l.fromId === filterVariableId || l.toId === filterVariableId)
    : causalLinks;
  const sorted = sortByPolarity
    ? [...filtered].sort((a, b) => (a.polarity === b.polarity ? 0 : a.polarity === '+' ? -1 : 1))
    : filtered;

  function pickSuggestion(v) {
    setFilterVariableId(v.id);
    setFilterText(v.name);
    setSuggestOpen(false);
  }
  function clearFilter() {
    setFilterVariableId(null);
    setFilterText('');
    inputRef.current?.focus();
  }

  const rowActive = link => hoveredLinkId === link.id || focusedLinkId === link.id;
  const actionBtnStyle = active => ({
    flexShrink: 0, minWidth: '28px', minHeight: '28px', padding: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'none', border: 'none', borderRadius: t.radius.sm,
    color: d.textMuted, cursor: 'pointer', lineHeight: 1,
    opacity: active ? 1 : 0, pointerEvents: active ? 'auto' : 'none',
    transition: 'opacity 120ms ease',
  });

  return (
    <div>
      <div style={{ position: 'relative', marginBottom: t.space.xs }}>
        <input
          ref={inputRef}
          type="text"
          value={filterText}
          placeholder="Filter by variable…"
          aria-label="Filter links by variable"
          onChange={e => {
            setFilterText(e.target.value);
            setFilterVariableId(null);
            setSuggestOpen(true);
          }}
          onFocus={() => setSuggestOpen(true)}
          onBlur={() => setTimeout(() => setSuggestOpen(false), 150)}
          onKeyDown={e => {
            if (e.key === 'Escape') { setSuggestOpen(false); e.currentTarget.blur(); }
            // Minimal keyboard path (not a full arrow-key combobox): Enter
            // while suggestions are showing picks the first one, so a
            // keyboard-only user isn't limited to the mouse-only
            // onMouseDown handlers below.
            else if (e.key === 'Enter' && suggestOpen && suggestions.length > 0) { e.preventDefault(); pickSuggestion(suggestions[0]); }
          }}
          style={{
            width: '100%', boxSizing: 'border-box', padding: '5px 26px 5px 8px',
            background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm,
            fontSize: t.fontSize.xs, color: d.text,
          }}
        />
        {filterVariableId && (
          <button
            onClick={clearFilter} title="Clear filter" aria-label="Clear variable filter"
            style={{ position: 'absolute', right: '4px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: d.textMuted, cursor: 'pointer', fontSize: t.fontSize.sm, lineHeight: 1, padding: '2px' }}
          >×</button>
        )}
        {suggestOpen && suggestions.length > 0 && (
          <div
            role="listbox" aria-label="Variable suggestions"
            style={{
              position: 'absolute', top: 'calc(100% + 2px)', left: 0, right: 0, zIndex: 6,
              background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.sm,
              boxShadow: t.shadow.md, maxHeight: '160px', overflowY: 'auto',
            }}
          >
            {suggestions.map(v => (
              <div
                key={v.id} role="option"
                // onMouseDown (not onClick) fires before the input's onBlur closes the list.
                onMouseDown={e => { e.preventDefault(); pickSuggestion(v); }}
                style={{ padding: '5px 8px', fontSize: t.fontSize.xs, color: d.text, cursor: 'pointer' }}
              >{v.name}</div>
            ))}
          </div>
        )}
      </div>

      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', marginBottom: t.space.xs }}>
        <input type="checkbox" checked={sortByPolarity} onChange={e => setSortByPolarity(e.target.checked)} />
        <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>Sort by polarity</span>
      </label>

      {sorted.length === 0 ? (
        <div style={{ fontSize: t.fontSize.sm, color: d.textMuted, padding: `${t.space.xs} 0` }}>
          {filterVariableId ? 'No links touch this variable.' : 'No causal links yet.'}
        </div>
      ) : (
        <div style={{ maxHeight: '30vh', overflowY: 'auto' }}>
          <table aria-label="Causal links" style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', fontSize: t.fontSize.xs, color: d.text }}>
          <thead><tr><th scope="col" style={{ textAlign: 'left' }}>Relationship</th><th scope="col" style={{ textAlign: 'left' }}>Basis</th>{onDeleteLink && <th scope="col" aria-label="Actions" style={{ width: 28 }} />}</tr></thead>
          <tbody>
          {sorted.map(link => (
            <tr
              key={link.id}
              title={`${link.fromName} → ${link.toName}${link.unbacked ? ' — no evidence or assumption backs this link yet' : ''}`}
              onMouseEnter={() => setHoveredLinkId(link.id)}
              onMouseLeave={() => setHoveredLinkId(h => (h === link.id ? null : h))}
              onFocus={() => setFocusedLinkId(link.id)}
              onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setFocusedLinkId(f => (f === link.id ? null : f)); }}
              style={{
                padding: '3px 4px 3px 8px', borderRadius: t.radius.sm, marginBottom: '2px',
                border: `1px solid ${d.border}`,
              }}
            >
              <td style={{ padding: '6px 4px', overflowWrap: 'anywhere' }}>
              {/* UX-24: polarity is model semantics, not status. The
                  explanatory sentence that used to sit above the whole
                  list (a fixed cost even for viewers who already knew what
                  +/- meant) now lives as a tooltip on the badge itself. */}
              <span
                title="This badge says whether the link increases (+) or decreases (−) the target — click the link's curve on canvas to change it."
                style={{
                  fontSize: '11px', fontWeight: 'bold', marginRight: 6,
                  color: link.polarity === '+' ? d.polarityPositive : d.polarityNegative,
                }}
              >{link.polarity === '+' ? '+' : '−'}</span>
              <span style={{ fontSize: t.fontSize.xs, color: d.text, overflowWrap: 'anywhere' }}>
                <NameSpan name={link.fromName} onClick={onSelect && link.fromKind ? () => onSelect(link.fromId, link.fromKind) : null} />
                {' → '}
                <NameSpan name={link.toName} onClick={onSelect && link.toKind ? () => onSelect(link.toId, link.toKind) : null} />
              </span>
              </td>
              <td title={basisById.get(link.id).explanation} style={{ padding: '6px 4px', overflowWrap: 'anywhere' }}>
                <NameSpan name={basisById.get(link.id).label}
                  onClick={onSelect ? () => onSelect(link.id, 'causalLink') : null} />
              </td>
              {onDeleteLink && (
                <td>
                <button
                  onClick={() => onDeleteLink(link.id)}
                  title={`Delete link: ${link.fromName} → ${link.toName}`}
                  aria-label={`Delete causal link from ${link.fromName} to ${link.toName}`}
                  style={actionBtnStyle(rowActive(link))}
                ><IconTrash size={13} /></button>
                </td>
              )}
            </tr>
          ))}
          </tbody></table>
        </div>
      )}
    </div>
  );
}
