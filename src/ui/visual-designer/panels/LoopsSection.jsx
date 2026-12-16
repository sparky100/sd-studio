import { useMemo, useState } from 'react';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { useLoopRankingInfo, shareWords } from '../loopRankingContext.js';
import { filterLoopEntries, loopNamer, loopTypeWords, relatedNamedLoops, relatedLoopsText } from '../../../engine/loopDominanceSummary.js';
import { namedMechanisms, exploreLoopsThrough } from '../../shared/loopBrowser.js';
import LoopRankingNotice from './LoopRankingNotice.jsx';
import { buildLoopCodes, useLoopCodes } from '../../shared/loopCodes.js';
import LoopCodeTag from '../../shared/LoopCodeTag.jsx';

const PAGE = 25;
const IMPORTANT_PAGE = 5;

// Mechanisms and measured importance are the entry points. The catalogue is
// a bounded, opt-in investigation tool, never thousands of mounted rows.
export default function LoopsSection({ allLoops = [], model, onChange, nameOf = id => id, onHoverLoop, onSelectLoop, selectedLoopId }) {
  const { C: d } = useTheme();
  const info = useLoopRankingInfo();
  const ranked = info?.status === 'ready' && !info.tooComplex ? info.byStableId : null;
  const [expanded, setExpanded] = useState(() => new Set());
  const [advanced, setAdvanced] = useState(false);
  const [throughId, setThroughId] = useState('');
  const [exploreLimit, setExploreLimit] = useState(PAGE);
  const [catalogueLimit, setCatalogueLimit] = useState(PAGE);
  const [importantLimit, setImportantLimit] = useState(IMPORTANT_PAGE);
  const [namedLimit, setNamedLimit] = useState(PAGE);
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const rankedLoops = useMemo(() => [...(ranked?.values() || [])].sort((a, b) => a.order - b.order), [ranked]);
  const mechanisms = useMemo(() => namedMechanisms(model, [...allLoops, ...rankedLoops]), [model, allLoops, rankedLoops]);
  // The canvas's code for each loop (R2, B4), shown beside its name. The
  // canvas provides them; on its own the list numbers them the same way.
  const canvasCodes = useLoopCodes();
  const codes = useMemo(() => canvasCodes || buildLoopCodes(allLoops, [...mechanisms, ...rankedLoops]), [canvasCodes, allLoops, mechanisms, rankedLoops]);
  const important = rankedLoops.filter(l => l.matters);
  const exploration = useMemo(() => throughId ? exploreLoopsThrough(model, throughId, exploreLimit + 1) : null, [model, throughId, exploreLimit]);
  const catalogue = useMemo(() => advanced ? filterLoopEntries(allLoops, { query, type: type || null }, l => l.nodeIds.map(nameOf).join(' ')) : [], [advanced, allLoops, query, type, nameOf]);
  // A row's title is the start of its path. Where two shown loops would read
  // the same ("a → b → c → …" can be several different loops) they get the
  // names loopNamer builds instead, which say how they differ.
  const titleOf = useMemo(() => {
    const shown = [...mechanisms.slice(0, namedLimit), ...important.slice(0, importantLimit), ...(exploration?.loops.slice(0, exploreLimit) || []), ...catalogue.slice(0, catalogueLimit)]
      .filter(l => l.nodeIds?.length);
    const pathStart = l => l.nodeIds.slice(0, 3).map(nameOf).join(' → ') + (l.nodeIds.length > 3 ? ' → …' : '');
    const byStart = new Map();
    for (const l of new Map(shown.map(l => [l.stableId, l])).values()) byStart.set(pathStart(l), [...(byStart.get(pathStart(l)) || []), l]);
    const clashing = [...byStart.values()].filter(group => group.length > 1).flat()
      .map(l => ({ id: l.stableId, stableId: l.stableId, nodeNames: l.nodeIds.map(nameOf) }));
    const namer = loopNamer(clashing, model.loopNames);
    const clashIds = new Set(clashing.map(l => l.id));
    return loop => clashIds.has(loop.stableId)
      ? namer({ id: loop.stableId, stableId: loop.stableId, nodeNames: loop.nodeIds.map(nameOf) })
      : pathStart(loop);
  }, [mechanisms, namedLimit, important, importantLimit, exploration, exploreLimit, catalogue, catalogueLimit, model.loopNames, nameOf]);
  const variables = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || [])].slice().sort((a, b) => a.name.localeCompare(b.name));
  const control = { fontSize: t.fontSize.xs, padding: '5px 7px', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, background: d.bg, color: d.text, minWidth: 0 };
  const secondary = { fontSize: t.fontSize.xs, color: d.textMuted, margin: '4px 0 8px' };
  const buttonStyle = { ...control, cursor: 'pointer', background: 'none' };
  function row(loop, prefix) {
    const key = `${prefix}:${loop.stableId}`;
    const name = loop.mechanismName || model.loopNames?.[loop.stableId]?.trim() || (loop.nodeIds?.length ? titleOf(loop) : loop.stableId);
    const code = codes.get(loop.stableId) || null;
    const related = relatedNamedLoops(loop, model.loopNames);
    if (loop.unavailable) return <div key={key} style={secondary}><strong>{name}</strong><div>Path unavailable. Run full analysis again, or review whether its links have changed.</div>
      {onChange && <button type="button" style={buttonStyle} aria-label={`Remove mechanism name ${name}`} onClick={() => {
        const loopNames = { ...(model.loopNames || {}) }; delete loopNames[loop.stableId]; onChange({ ...model, loopNames });
      }}>Remove name</button>}
    </div>;
    const color = loop.type === 'R' ? d.polarityPositive : d.polarityNegative;
    const summary = `${code || loop.label} · ${loop.nodeIds.length} variables`;
    const open = expanded.has(key);
    return <div key={key} data-testid="loop-browser-row"
      onMouseEnter={() => onHoverLoop?.(loop.stableId, loop)} onMouseLeave={() => onHoverLoop?.(null)}
      style={{ padding: '7px 8px', margin: '3px 0', borderRadius: t.radius.sm, border: `1px solid ${selectedLoopId === loop.stableId ? color : d.border}` }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'start' }}>
        <button type="button" disabled={!onSelectLoop} onClick={() => onSelectLoop?.(loop.stableId, loop)} title={summary}
          style={{ flex: 1, minWidth: 0, textAlign: 'left', border: 0, background: 'none', color: d.text, padding: 0, font: 'inherit', fontSize: t.fontSize.xs, overflowWrap: 'anywhere', cursor: onSelectLoop ? 'pointer' : 'default' }}>
          <span>{name}</span>{code && <LoopCodeTag code={code} type={loop.type} />}</button>
        <button type="button" aria-label={`${open ? 'Collapse' : 'Expand'} ${name}'s full path`} aria-expanded={open}
          onClick={() => setExpanded(previous => { const next = new Set(previous); if (next.has(key)) next.delete(key); else next.add(key); return next; })}
          style={{ ...buttonStyle, padding: '0 4px' }}>{open ? '▾' : '▸'}</button>
      </div>
      <div style={{ ...secondary, color, margin: '2px 0' }}>{`${loopTypeWords(loop).replace(/^./, c => c.toUpperCase())} · ${loop.nodeIds.length} variables`}</div>
      {ranked?.get(loop.stableId) && <div data-testid="loop-share" style={secondary}>{shareWords(ranked.get(loop.stableId))}</div>}
      {related.length > 0 && <div data-testid="loop-related" style={secondary}>{relatedLoopsText(related)}</div>}
      {open && <div style={{ ...secondary, overflowWrap: 'anywhere' }}>{loop.nodeIds.map(nameOf).join(' → ')} → {nameOf(loop.nodeIds[0])}</div>}
    </div>;
  }
  return <div>
    <h4 style={{ fontSize: t.fontSize.sm, color: d.text, margin: '4px 0' }}>Named mechanisms</h4>
    {mechanisms.length ? mechanisms.slice(0, namedLimit).map(l => row(l, 'named')) : <p style={secondary}>No mechanisms named yet. Explore through a variable, select a loop, and give it a mechanism name in the inspector.</p>}
    {mechanisms.length > namedLimit && <button type="button" style={buttonStyle} onClick={() => setNamedLimit(n => n + PAGE)}>Show more mechanisms</button>}
    <h4 style={{ fontSize: t.fontSize.sm, color: d.text, margin: '14px 0 4px' }}>Important in this run</h4>
    <LoopRankingNotice />
    {ranked && important.length > IMPORTANT_PAGE && <p style={secondary}>Showing the top {Math.min(importantLimit, important.length)} of {important.length} influential loops.</p>}
    {ranked && (important.length ? important.slice(0, importantLimit).map(l => row(l, 'important')) : <p style={secondary}>No loop stands out in this run.</p>)}
    {!info && <p style={secondary}>Run the model and use Run → Dominance to identify influential loops.</p>}
    {important.length > importantLimit && <button type="button" aria-label="See more influential loops" style={buttonStyle} onClick={() => setImportantLimit(n => n + IMPORTANT_PAGE)}>See more ({important.length - importantLimit} remaining)</button>}
    <h4 style={{ fontSize: t.fontSize.sm, color: d.text, margin: '14px 0 4px' }}>Explore through a variable</h4>
    <select aria-label="Loops through" value={throughId} style={{ ...control, width: '100%' }} onChange={event => { setThroughId(event.target.value); setExploreLimit(PAGE); }}>
      <option value="">Choose a variable…</option>
      {variables.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
    </select>
    {exploration && <>
      <p style={secondary}>Structural paths through {nameOf(throughId)}. These are not ranked by importance.</p>
      {exploration.loops.slice(0, exploreLimit).map(l => row(l, 'explore'))}
      {!exploration.loops.length && <p style={secondary}>No feedback path passes through this variable.</p>}
      {(exploration.loops.length > exploreLimit || exploration.truncated) && <button type="button" style={buttonStyle} onClick={() => setExploreLimit(n => n + PAGE)}>Show more paths through this variable</button>}
    </>}
    <button type="button" aria-expanded={advanced} onClick={() => setAdvanced(v => !v)} style={{ ...buttonStyle, width: '100%', textAlign: 'left', marginTop: 14 }}>
      {advanced ? '▾' : '▸'} Advanced: structural cycles
    </button>
    {advanced && <div style={{ marginTop: 8 }}>
      <p data-testid="loops-count" style={secondary}>{allLoops.length.toLocaleString('en-GB')} structural cycles found. This is a catalogue of paths, not independent mechanisms.</p>
      {info?.structureTruncated && <p data-testid="loops-truncated" style={secondary}>Search limit reached: at least {allLoops.length.toLocaleString('en-GB')} structural cycles. The catalogue is incomplete.</p>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
        <input type="search" aria-label="Search structural cycles" placeholder="Variable or loop label" value={query} style={{ ...control, flex: '1 1 140px' }} onChange={event => { setQuery(event.target.value); setCatalogueLimit(PAGE); }} />
        <select aria-label="Structural cycle type" value={type} style={control} onChange={event => { setType(event.target.value); setCatalogueLimit(PAGE); }}><option value="">Both types</option><option value="R">Reinforcing</option><option value="B">Balancing</option></select>
      </div>
      <p style={secondary}>Showing {Math.min(catalogueLimit, catalogue.length)} of {catalogue.length} matching paths.</p>
      {catalogue.slice(0, catalogueLimit).map(l => row(l, 'catalogue'))}
      {!catalogue.length && <p style={secondary}>No structural cycles match.</p>}
      {catalogue.length > catalogueLimit && <button type="button" style={buttonStyle} onClick={() => setCatalogueLimit(n => n + PAGE)}>Show 25 more structural cycles</button>}
    </div>}
  </div>;
}
