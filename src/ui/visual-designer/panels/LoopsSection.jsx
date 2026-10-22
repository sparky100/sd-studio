import { useState } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { useLoopRankingInfo, shareWords } from '../loopRankingContext.js';
import { filterLoopEntries } from '../../../engine/loopDominanceSummary.js';
import LoopRankingNotice from './LoopRankingNotice.jsx';

// A loop counts as "first-order stock" when it's just a stock and ONE flow
// directly wired to that same stock (its own inflow or outflow) — the
// trivial 2-node loops the stock→flow pipe connections themselves imply
// (see engine/loops.js's "Outflow balancing feedback" section), present in
// almost every model with a stock and a flow, and structurally
// uninteresting next to a real cross-variable feedback loop. Exported for
// direct unit testing.
export function isFirstOrderStockLoop(loop, model) {
  if (loop.nodeIds.length !== 2) return false;
  const stockIds = new Set((model.stocks || []).map(s => s.id));
  const flowById = new Map((model.flows || []).map(f => [f.id, f]));
  const [a, b] = loop.nodeIds;
  const stockId = stockIds.has(a) ? a : stockIds.has(b) ? b : null;
  const flowId = flowById.has(a) ? a : flowById.has(b) ? b : null;
  if (!stockId || !flowId || stockId === flowId) return false;
  const flow = flowById.get(flowId);
  return flow.sourceStockId === stockId || flow.destStockId === stockId;
}

// One row per loop, collapsed to an "R1 · 4 variables" summary — the full
// node-by-node path (previously shown inline, always) is now behind a
// per-row expand toggle so a model with many/long loops doesn't turn into
// a wall of arrows. Hovering a row still highlights it on canvas
// (onHoverLoop) and clicking its summary still selects it
// (onSelectLoop) — both unchanged from before. First-order stock loops
// (see isFirstOrderStockLoop above) are pulled out of the main list into
// one collapsed "N first-order stock loops" row at the end, so the loops
// that actually say something about the model's feedback structure aren't
// buried under every stock's own trivial inflow/outflow loop.
//
// Content-only, no CollapsibleSection/card chrome — same sharing pattern
// as LinksSection.jsx (ModelTab.jsx and the readOnly LoopsPanel.jsx each
// wrap this in their own header).
export default function LoopsSection({ allLoops, model, nameOf, onHoverLoop, onSelectLoop, selectedLoopId }) {
  const { C: d } = useTheme();
  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const [groupExpanded, setGroupExpanded] = useState(false);
  const [minorExpanded, setMinorExpanded] = useState(false);
  // Same controls as Run → Dominance: text, a variable the loop must pass
  // through, and type. They narrow every group below.
  const [query, setQuery] = useState('');
  const [throughId, setThroughId] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const filtering = !!(query.trim() || throughId || typeFilter);
  const loopText = loop => [loop.label, ...(loop.nodeIds || []).map(id => (nameOf ? nameOf(id) : id))].join(' ');
  const visibleLoops = filterLoopEntries(allLoops, { query, variableId: throughId || null, type: typeFilter || null }, loopText);
  const throughOptions = [...new Set(allLoops.flatMap(l => l.nodeIds))]
    .map(id => ({ id, name: nameOf ? nameOf(id) : id }))
    .sort((a, b) => a.name.localeCompare(b.name));

  // On the Design canvas, once the latest run has ranked the loops, the list
  // follows that ranking: the loops that matter first (with their share),
  // the minor ones behind one row, and any loop the run didn't score (e.g.
  // added since) after them as before.
  const info = useLoopRankingInfo();
  const ranked = info?.status === 'ready' && !info.tooComplex ? info.byStableId : null;
  const entryOf = loop => ranked?.get(loop.stableId) || null;
  const byRank = (a, b) => entryOf(a).order - entryOf(b).order;
  const matters = ranked ? visibleLoops.filter(l => entryOf(l)?.matters).sort(byRank) : [];
  const minor = ranked ? visibleLoops.filter(l => entryOf(l) && !entryOf(l).matters).sort(byRank) : [];
  const unranked = ranked ? visibleLoops.filter(l => !entryOf(l)) : visibleLoops;
  const allMatterCount = ranked ? allLoops.filter(l => entryOf(l)?.matters).length : 0;

  const firstOrder = unranked.filter(l => isFirstOrderStockLoop(l, model));
  const others = unranked.filter(l => !isFirstOrderStockLoop(l, model));

  function toggleExpanded(id) {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function renderLoopRow(loop) {
    const path = nameOf ? loop.nodeIds.map(nameOf).join(' → ') : loop.nodeIds.join(' → ');
    const summary = `${loop.label} · ${loop.nodeIds.length} variable${loop.nodeIds.length === 1 ? '' : 's'}`;
    const expanded = expandedIds.has(loop.id);
    const share = ranked ? shareWords(entryOf(loop)) : null;
    const color = loop.type === 'R' ? d.polarityPositive : d.polarityNegative;
    return (
      <div
        key={loop.id}
        onMouseEnter={() => onHoverLoop && onHoverLoop(loop.id)}
        onMouseLeave={() => onHoverLoop && onHoverLoop(null)}
        style={{
          // UX-24: loop type (R/B) is model semantics, not status —
          // reinforcing isn't "success" and balancing isn't "warning".
          padding: '3px 4px 3px 8px', borderRadius: t.radius.sm, marginBottom: '2px',
          background: color + '22',
          border: `1px solid ${color}${selectedLoopId === loop.stableId ? 'ff' : '44'}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {/* A real <button> when selectable (Step 5's keyboard-access
              audit) -- a <span onClick> is a dead end for a keyboard-only
              user. Unstyled to read as plain inline text, same idiom
              LinksSection.jsx's own NameSpan uses. */}
          {onSelectLoop ? (
            <button
              onClick={() => onSelectLoop(loop.stableId)}
              title={summary}
              style={{
                flex: 1, minWidth: 0, cursor: 'pointer', textAlign: 'left',
                background: 'none', border: 'none', padding: 0, margin: 0, font: 'inherit',
                color, fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.xs,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}
            >{summary}</button>
          ) : (
            <span
              title={summary}
              style={{
                flex: 1, minWidth: 0, color, fontWeight: t.fontWeight.semibold, fontSize: t.fontSize.xs,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}
            >{summary}</span>
          )}
          <button
            onClick={() => toggleExpanded(loop.id)}
            aria-label={`${expanded ? 'Collapse' : 'Expand'} ${loop.label}'s full path`}
            aria-expanded={expanded}
            style={{ flexShrink: 0, background: 'none', border: 'none', cursor: 'pointer', color, fontSize: '10px', padding: '2px', lineHeight: 1 }}
          >{expanded ? '▾' : '▸'}</button>
        </div>
        {share && (
          <div data-testid="loop-share" style={{ fontSize: '10px', color: d.textMuted }}>{share}</div>
        )}
        {expanded && (
          <div style={{ marginTop: '2px', fontSize: '10px', color, opacity: 0.85, wordBreak: 'break-word' }}>{path}</div>
        )}
      </div>
    );
  }

  if (allLoops.length === 0) {
    return <div style={{ fontSize: t.fontSize.sm, color: d.textMuted, padding: `${t.space.xs} 0` }}>No feedback loops detected yet.</div>;
  }

  const groupRow = (label, open, toggle, testId) => (
    <div
      data-testid={testId}
      onClick={toggle}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer',
        padding: '3px 8px', borderRadius: t.radius.sm, marginBottom: '2px',
        border: `1px dashed ${d.border}`, fontSize: t.fontSize.xs, color: d.textMuted,
      }}
    >
      <span>{label}</span>
      <span style={{ fontSize: '10px' }}>{open ? '▾' : '▸'}</span>
    </div>
  );

  const control = { fontSize: t.fontSize.xs, padding: '3px 6px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.bg, color: d.text, minWidth: 0 };

  return (
    <div style={{ maxHeight: '30vh', overflowY: 'auto' }}>
      <LoopRankingNotice />
      {allLoops.length > 1 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '4px' }}>
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search loops" aria-label="Search loops" style={{ ...control, flex: '1 1 100%' }} />
          <select value={throughId} onChange={e => setThroughId(e.target.value)} aria-label="Loops through" style={{ ...control, flex: '1 1 120px' }}>
            <option value="">Through any variable</option>
            {throughOptions.map(v => <option key={v.id} value={v.id}>{`Through ${v.name}`}</option>)}
          </select>
          <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} aria-label="Loop type" style={{ ...control, flex: '0 1 100px' }}>
            <option value="">Both types</option>
            <option value="R">Reinforcing</option>
            <option value="B">Balancing</option>
          </select>
        </div>
      )}
      {info?.structureTruncated && (
        <div data-testid="loops-truncated" style={{ fontSize: '10px', color: d.textMuted, marginBottom: '4px' }}>
          {`These are the first ${allLoops.length.toLocaleString('en-GB')} loops found; this model has more.`}
        </div>
      )}
      <div data-testid="loops-count" style={{ fontSize: '10px', color: d.textMuted, marginBottom: '4px' }}>
        {filtering
          ? `Showing ${visibleLoops.length} of ${allLoops.length} loops`
          : ranked
            ? `${allMatterCount} of ${allLoops.length} loops matter`
            : `${allLoops.length} loop${allLoops.length === 1 ? '' : 's'}`}
      </div>
      {filtering && visibleLoops.length === 0 && (
        <div style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>No loops match.</div>
      )}
      {matters.map(renderLoopRow)}
      {minor.length > 0 && groupRow(
        `${minor.length} minor loop${minor.length === 1 ? '' : 's'}`,
        minorExpanded, () => setMinorExpanded(o => !o), 'loops-minor-group',
      )}
      {minorExpanded && minor.map(renderLoopRow)}
      {ranked && unranked.length > 0 && (
        <div style={{ fontSize: '10px', color: d.textMuted, margin: '4px 0 2px' }}>Not scored in that run</div>
      )}
      {others.map(renderLoopRow)}
      {firstOrder.length > 0 && (
        <>
          <div
            onClick={() => setGroupExpanded(o => !o)}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer',
              padding: '3px 8px', borderRadius: t.radius.sm, marginBottom: '2px',
              border: `1px dashed ${d.border}`, fontSize: t.fontSize.xs, color: d.textMuted,
            }}
          >
            <span>{firstOrder.length} first-order stock loop{firstOrder.length === 1 ? '' : 's'}</span>
            <span style={{ fontSize: '10px' }}>{groupExpanded ? '▾' : '▸'}</span>
          </div>
          {groupExpanded && firstOrder.map(renderLoopRow)}
        </>
      )}
    </div>
  );
}
